import test from 'node:test';
import assert from 'node:assert/strict';
import { aceitesAtuais } from '@ilook/shared';
import { admin, cliente, ENDERECO, lojaAberta, subirApi } from './ajuda';
import { entregadorPronto, LOJA_LAT, LOJA_LNG } from './entregador-fixture';
import { verificarSlaLojas } from '../src/servicos/operacao-piloto';

test('Painel do fundador (seção 19.2): contas de R$ 65,90, custo variável, subsídio da loja, estorno e controle de acesso', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const { tokenLoja, lojaId } = await lojaAberta(api, tokenAdmin);
    await api.banco.query('update lojas set lat=$2, lng=$3 where id=$1', [lojaId, LOJA_LAT, LOJA_LNG]);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(101));
    assert.equal(cli.status, 201);
    const tokenCli = cli.json.token as string;

    // Produto de R$ 59,90 (5990 centavos)
    const prod = await api.chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Vestido Divinópolis', precoCentavos: 5990 });
    assert.equal(prod.status, 201);

    // Controle de acesso: cliente e lojista NÃO podem acessar rotas exclusivas do fundador/emergência
    assert.equal((await api.chamar('GET', '/admin/fundador', tokenCli)).status, 403);
    assert.equal((await api.chamar('GET', '/admin/fundador', tokenLoja)).status, 403);
    assert.equal((await api.chamar('GET', '/admin/emergencias', tokenLoja)).status, 403);
    assert.equal((await api.chamar('POST', '/admin/despesas', tokenLoja, { categoria: 'TARIFA_PROVEDOR', tipo: 'VARIAVEL', valorCentavos: 80 })).status, 403);

    // Antes de qualquer venda real (já houve pedido teste de ativação!), vendas reais = 0, mensalidade = R$ 79,90
    const antes = await api.chamar('GET', '/admin/fundador', tokenAdmin);
    assert.equal(antes.status, 200);
    assert.equal(antes.json.vendas.totalPagoClientesCentavos, 0);
    assert.equal(antes.json.receitaPropria.comissoesConfirmadasCentavos, 0);
    assert.equal(antes.json.receitaPropria.mensalidadesCentavos, 7990);
    assert.equal(antes.json.conversaoEFidelidade.observacao, 'sem base');

    // Pedido de R$ 59,90 + R$ 6,00 frete = R$ 65,90 (Plano Essencial 5%, taxa online 0)
    const p = await api.chamar('POST', '/pedidos', tokenCli, {
      lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(p.status, 201, JSON.stringify(p.json));
    assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, tokenCli)).status, 200);
    // Evento duplicado não pode duplicar venda/comissão
    assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, tokenCli)).status, 200);

    for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
      assert.equal((await api.chamar('POST', `/minha-loja/pedidos/${p.json.id}/status`, tokenLoja, { para })).status, 200);
    }
    const atualizado = await api.chamar('GET', `/pedidos/${p.json.id}`, tokenCli);
    for (let passo = 0; passo < 5; passo++) {
      const av = await api.chamar('POST', `/dev/entregador/${p.json.id}`, tokenLoja, { codigo: atualizado.json.codigoEntrega });
      assert.equal(av.status, 200, JSON.stringify(av.json));
      if (av.json.status === 'ENTREGUE') break;
    }

    // Registra custo variável fictício de R$ 0,80 exclusivamente da plataforma
    const desp = await api.chamar('POST', '/admin/despesas', tokenAdmin, {
      pedidoId: p.json.id,
      categoria: 'TARIFA_PROVEDOR',
      tipo: 'VARIAVEL',
      valorCentavos: 80,
      descricao: 'Tarifa simulada seção 19.2',
    });
    assert.equal(desp.status, 201);

    const painel = await api.chamar('GET', '/admin/fundador', tokenAdmin);
    assert.equal(painel.status, 200);
    assert.equal(painel.json.vendas.mercadoriaLiquidaCentavos, 5990);
    assert.equal(painel.json.vendas.freteClientesCentavos, 600);
    assert.equal(painel.json.vendas.totalPagoClientesCentavos, 6590);
    assert.equal(painel.json.destinacao.lojasCentavos, 5690);
    assert.equal(painel.json.destinacao.entregadoresCentavos, 600);
    assert.equal(painel.json.receitaPropria.comissoesConfirmadasCentavos, 300);
    assert.equal(painel.json.despesas.variaveisCentavos, 80);
    assert.equal(painel.json.resultado.contribuicaoPedidosCentavos, 220);

    // Simula subsídio de entrega de R$ 4,00 financiado PELA LOJA: não altera custo nem receita da plataforma
    await api.banco.query('update pedidos set acrescimo_entregador_centavos = 400 where id = $1', [p.json.id]);
    const painelComSubsidio = await api.chamar('GET', '/admin/fundador', tokenAdmin);
    assert.equal(painelComSubsidio.json.destinacao.lojasCentavos, 5290);
    assert.equal(painelComSubsidio.json.destinacao.entregadoresCentavos, 1000);
    assert.equal(painelComSubsidio.json.receitaPropria.comissoesConfirmadasCentavos, 300);
    assert.equal(painelComSubsidio.json.resultado.contribuicaoPedidosCentavos, 220);
  } finally {
    await api.fechar();
  }
});

test('C15 e Sistema 01/02: loja sem resposta dispara aviso, escalonamento, cancelamento único e trava concorrência entre operadores', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin1 = await admin(api);
    const adm2 = await api.chamar('POST', '/contas/cliente', undefined, cliente(901));
    await api.banco.query('update usuarios set admin = true where id = $1', [adm2.json.usuario.id]);
    const tokenAdmin2 = adm2.json.token as string;

    const { tokenLoja, lojaId } = await lojaAberta(api, tokenAdmin1);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(102));
    const tokenCli = cli.json.token as string;

    const prod = await api.chamar('POST', '/minha-loja/produtos', tokenLoja, {
      nome: 'Camisa Linho',
      precoCentavos: 8990,
      estoqueControlado: true,
      estoque: 1,
    });
    assert.equal(prod.status, 201);

    // Configura SLA curto para simulação controlada
    const cfg = await api.chamar('PUT', '/admin/sla-lojas', tokenAdmin1, {
      avisoMinutos: 1,
      limiteMinutos: 2,
      autoCancelarVencido: true,
    });
    assert.equal(cfg.status, 200);

    const p = await api.chamar('POST', '/pedidos', tokenCli, {
      lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(p.status, 201);
    assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, tokenCli)).status, 200);

    // Relógio +90s: envia aviso à loja, ainda não cancela
    const t1 = new Date(Date.now() + 90_000);
    const r1 = await verificarSlaLojas({ banco: api.banco, mp: api.mp, push: api.push, config: api.config, log: api.app.log }, t1);
    assert.deepEqual(r1.avisados, [p.json.id]);
    assert.equal(r1.escalados.length, 0);
    assert.equal(r1.cancelados.length, 0);

    // Relógio +150s: escala à Central de Emergência e cancela com desfecho único + devolução de estoque
    const t2 = new Date(Date.now() + 150_000);
    const r2 = await verificarSlaLojas({ banco: api.banco, mp: api.mp, push: api.push, config: api.config, log: api.app.log }, t2);
    assert.deepEqual(r2.escalados, [p.json.id]);
    assert.deepEqual(r2.cancelados, [p.json.id]);

    // Aceite tardio da loja após vencimento deve ser recusado
    const aceiteTardio = await api.chamar('POST', `/minha-loja/pedidos/${p.json.id}/status`, tokenLoja, { para: 'ACEITO' });
    assert.equal(aceiteTardio.status, 409);

    // Estoque devolvido exatamente uma vez (voltou a 1)
    const [prodDb] = await api.banco.query('select estoque, disponivel from produtos where id=$1', [prod.json.id]);
    assert.equal(Number(prodDb.estoque), 1);
    assert.equal(prodDb.disponivel, true);

    // Central de emergência: dois operadores disputam o mesmo alerta
    const lista = await api.chamar('GET', '/admin/emergencias', tokenAdmin1);
    assert.equal(lista.status, 200);
    const alerta = lista.json.find((a: any) => a.pedido_id === p.json.id);
    assert.ok(alerta, 'Alerta PEDIDO_SEM_RESPOSTA deveria existir');

    const [op1, op2] = await Promise.all([
      api.chamar('POST', `/admin/emergencias/${alerta.id}/assumir`, tokenAdmin1, { versao: alerta.versao }),
      api.chamar('POST', `/admin/emergencias/${alerta.id}/assumir`, tokenAdmin2, { versao: alerta.versao }),
    ]);
    assert.deepEqual([op1.status, op2.status].sort(), [200, 409]);

    // Operador que assumiu resolve com justificativa válida
    const vencedorToken = op1.status === 200 ? tokenAdmin1 : tokenAdmin2;
    const versaoAtual = op1.status === 200 ? op1.json.versao : op2.json.versao;
    const res = await api.chamar('POST', `/admin/emergencias/${alerta.id}/resolver`, vencedorToken, {
      motivo: 'Loja contatada, pedido recusado e estorno verificado no sistema.',
      versao: versaoAtual,
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'RESOLVIDO');
  } finally {
    await api.fechar();
  }
});

test('C16 (Sistema 03): venda no balcão disputa última unidade com compra no app sem saldo negativo', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const { tokenLoja, lojaId } = await lojaAberta(api, tokenAdmin);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(103));
    const tokenCli = cli.json.token as string;

    const prod = await api.chamar('POST', '/minha-loja/produtos', tokenLoja, {
      nome: 'Jaqueta Jeans',
      precoCentavos: 14990,
      estoqueControlado: true,
      variacoes: ['M', 'G'],
      estoqueVariacoes: { M: 1, G: 1 },
    });
    assert.equal(prod.status, 201);

    // Caso A: balcão vende a última M → compra online de M deve falhar
    const balcaoM = await api.chamar('POST', `/minha-loja/produtos/${prod.json.id}/baixa-balcao`, tokenLoja, {
      variacao: 'M',
      quantidade: 1,
    });
    assert.equal(balcaoM.status, 200);
    assert.equal(balcaoM.json.saldoRestante, 0);

    const compraM = await api.chamar('POST', '/pedidos', tokenCli, {
      lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, variacao: 'M', quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.ok([400, 409].includes(compraM.status), `esperava recusa por falta de estoque, recebeu ${compraM.status}`);

    // Caso B: app compra a última G → baixa no balcão de G deve falhar (sem saldo negativo)
    const compraG = await api.chamar('POST', '/pedidos', tokenCli, {
      lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, variacao: 'G', quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(compraG.status, 201);

    const balcaoG = await api.chamar('POST', `/minha-loja/produtos/${prod.json.id}/baixa-balcao`, tokenLoja, {
      variacao: 'G',
      quantidade: 1,
    });
    assert.equal(balcaoG.status, 409);
  } finally {
    await api.fechar();
  }
});

test('C22: dois pedidos disputam o último entregador disponível — apenas uma corrida atribuída e segundo pedido preservado', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const { tokenLoja, lojaId, produtoId } = await lojaAberta(api, tokenAdmin);
    await api.banco.query('update lojas set lat=$2, lng=$3 where id=$1', [lojaId, LOJA_LAT, LOJA_LNG]);

    const cli1 = await api.chamar('POST', '/contas/cliente', undefined, cliente(104));
    const cli2 = await api.chamar('POST', '/contas/cliente', undefined, cliente(105));

    // Cadastra, envia documentos sintéticos, aprova e coloca online 1 entregador em Divinópolis
    const tokenEnt = await entregadorPronto(api, tokenAdmin, 1);

    // Dois pedidos pagos e prontos buscando entregador
    const criarEChamar = async (tokenC: string) => {
      const p = await api.chamar('POST', '/pedidos', tokenC, {
        lojaId,
        pagamento: 'PIX',
        itens: [{ produtoId, quantidade: 1 }],
        endereco: ENDERECO,
      });
      assert.equal(p.status, 201);
      assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, tokenC)).status, 200);
      for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
        assert.equal((await api.chamar('POST', `/minha-loja/pedidos/${p.json.id}/status`, tokenLoja, { para })).status, 200);
      }
      return p.json.id as string;
    };
    const p1 = await criarEChamar(cli1.json.token);
    const p2 = await criarEChamar(cli2.json.token);

    // Entregador tenta aceitar os dois pedidos simultaneamente
    const [a1, a2] = await Promise.all([
      api.chamar('POST', `/entregador/ofertas/${p1}/aceitar`, tokenEnt, {}),
      api.chamar('POST', `/entregador/ofertas/${p2}/aceitar`, tokenEnt, {}),
    ]);
    assert.deepEqual([a1.status, a2.status].sort(), [200, 409]);

    const perdido = a1.status === 200 ? p2 : p1;
    const [pPerdido] = await api.banco.query('select status, entregador_id from pedidos where id=$1', [perdido]);
    assert.equal(pPerdido.status, 'BUSCANDO_ENTREGADOR');
    assert.equal(pPerdido.entregador_id, null);
  } finally {
    await api.fechar();
  }
});
