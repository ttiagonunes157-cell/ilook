import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { aceitesAtuais } from '@ilook/shared';
import { conectarBanco } from '../src/banco';
import { migrar } from '../src/banco/migrar';
import { lerConfig } from '../src/config';
import { prepararCofre } from '../src/cofre';
import { ClienteMercadoPagoFicticio } from '../src/mercadopago/cliente';
import { EnviadorPushDeTeste } from '../src/avisos/push';
import { construirApp } from '../src/app';
import { LOJISTA } from './ajuda';
import { dadosEntregador } from './entregador-fixture';
import {
  AdaptadorAsaasPixSaida,
  AdaptadorEfiPixSaida,
  AdaptadorInterPixSaida,
  ProvedorPixSaidaSimulado,
} from '../src/pagamentos/provedor-pix-saida';
import { alocarTarifaEntreOrigens, SELO_SIMULACAO } from '../src/servicos/tesouraria-v7';

const ENDERECO = {
  cep: '35500-001',
  logradouro: 'Rua Minas Gerais',
  numero: '150',
  complemento: '',
  bairro: 'Centro',
  cidade: 'Divinópolis',
  uf: 'MG',
};

const SENHA_FUNDADOR = 'Fundador#2026!';

async function prepararAmbiente() {
  const config = lerConfig({
    NODE_ENV: 'test',
    DATABASE_URL: '',
    PASTA_DADOS_LOCAIS: 'memory://',
    CHAVE_DADOS: randomBytes(32).toString('base64'),
    TAXA_PAGAMENTO_ONLINE_BPS: '0',
    PRAZO_REPASSE_DIAS: '0',
  });
  prepararCofre(config);
  const banco = await conectarBanco(config);
  await migrar(banco);
  const mp = new ClienteMercadoPagoFicticio();
  const push = new EnviadorPushDeTeste();
  const simulador = new ProvedorPixSaidaSimulado();
  const app = await construirApp({ banco, mp, push, config, simuladorPix: simulador });

  const chamar = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, token?: string, payload?: unknown) => {
    const res = await app.inject({
      method,
      url,
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      payload: payload as any,
    });
    return { status: res.statusCode, json: res.body ? (res.headers['content-type']?.includes('json') ? res.json() : res.body) : null };
  };

  // Criar fundador financeiro, admin genérico, cliente, lojista, funcionário e entregador
  const criarConta = async (nome: string, email: string, cpf: string, senha = SENHA_FUNDADOR) => {
    const r = await chamar('POST', '/contas/cliente', undefined, {
      nome,
      email,
      senha,
      confirmacao: senha,
      cpf,
      celular: '(37) 99999-1111',
      nascimento: '01/01/1990',
      aceites: aceitesAtuais('CLIENTE'),
    });
    assert.equal(r.status, 201, `falha criar ${email}: ${JSON.stringify(r.json)}`);
    return r.json as { token: string; usuario: { id: string; email: string } };
  };

  const fundador = await criarConta('Tiago Fundador', 'fundador@ilook.dev', '11144477735');
  await banco.query('update usuarios set admin=true, fundador_financeiro=true where id=$1', [fundador.usuario.id]);

  const adminComum = await criarConta('Operador Admin', 'admin@ilook.dev', '52998224725');
  await banco.query('update usuarios set admin=true, fundador_financeiro=false where id=$1', [adminComum.usuario.id]);

  const cliente = await criarConta('Cliente Teste', 'cliente@ilook.dev', '12345678909');
  const funcionario = await criarConta('Funcionario Loja', 'func@ilook.dev', '71428793860');

  // Cadastrar e aprovar loja via rota oficial /contas/lojista (plano ESSENCIAL: 5% comissão)
  const lojaRes = await chamar('POST', '/contas/lojista', undefined, {
    ...LOJISTA,
    respCpf: '390.533.447-05',
    respEmail: 'loja@ilook.dev',
    documento: '11.222.333/0001-81',
    chavePix: '11222333000181',
    nomeFantasia: 'Boutique Divinópolis',
    razaoSocial: 'Boutique Divinópolis Ltda',
    senha: SENHA_FUNDADOR,
    confirmacao: SENHA_FUNDADOR,
  });
  assert.equal(lojaRes.status, 201, JSON.stringify(lojaRes.json));
  const donoLoja = { token: lojaRes.json.token as string, usuario: lojaRes.json.usuario };
  const lojaId = lojaRes.json.usuario.loja.id as string;
  assert.equal((await chamar('POST', `/admin/lojas/${lojaId}/decisao`, fundador.token, { aprovar: true })).status, 200);
  await banco.query("update lojas set assinatura_status='ATIVA', aberta=true, ativada_em=now(), pix_validado_em=now(), taxa_entrega_centavos=600 where id=$1", [lojaId]);

  // Adicionar funcionário comum na loja (não pode consultar dados bancários nem sacar!)
  assert.equal(
    (await chamar('POST', '/minha-loja/equipe', donoLoja.token, { email: 'func@ilook.dev', permissao: 'PEDIDOS_E_PRODUTOS' })).status,
    201,
  );

  // Cadastrar produto de R$ 59,90
  const prodRes = await chamar('POST', '/minha-loja/produtos', donoLoja.token, {
    nome: 'Vestido Divinópolis',
    precoCentavos: 5990,
    variacoes: ['M'],
  });
  assert.equal(prodRes.status, 201, JSON.stringify(prodRes.json));
  const produtoId = prodRes.json.id as string;

  // Cadastrar e aprovar entregador via rota oficial /contas/entregador
  const entRes = await chamar('POST', '/contas/entregador', undefined, dadosEntregador(1));
  assert.equal(entRes.status, 201, JSON.stringify(entRes.json));
  const entregadorConta = { token: entRes.json.token as string, usuario: entRes.json.usuario };
  const [entRow] = await banco.query<{ id: string }>('select id from entregadores where usuario_id=$1', [entregadorConta.usuario.id]);
  await banco.query(
    `update entregadores
        set situacao='APROVADO', identidade_verificada_em=now(), chave_pix_validada_em=now(), disponivel=true
      where id=$1`,
    [entRow.id],
  );

  // Configurar e verificar conta de destino do próprio iLook
  assert.equal(
    (await chamar('PUT', '/admin/fundador/conta-destino', fundador.token, {
      titularNome: 'iLook Tecnologia Ltda',
      tipoDocumento: 'CNPJ',
      documento: '11.222.333/0001-81',
      chavePix: '11222333000181',
      instituicao: 'Banco Teste Oficial',
    })).status,
    200,
  );
  assert.equal((await chamar('POST', '/admin/fundador/conta-destino/verificar', fundador.token)).status, 200);

  // Helper para criar e entregar um pedido de R$ 59,90 + R$ 6,00 = R$ 65,90
  const criarEEntregarPedido = async (taxaOnlineBps = 0) => {
    const ped = await chamar('POST', '/pedidos', cliente.token, {
      lojaId,
      pagamento: 'PIX',
      endereco: ENDERECO,
      itens: [{ produtoId, quantidade: 1, variacao: 'M' }],
    });
    assert.equal(ped.status, 201, JSON.stringify(ped.json));
    const pedidoId = ped.json.id as string;
    if (taxaOnlineBps > 0) {
      await banco.query('update pedidos set taxa_pagamento_online_bps=$2 where id=$1', [pedidoId, taxaOnlineBps]);
    }
    assert.equal((await chamar('POST', `/dev/pagar/${pedidoId}`, cliente.token)).status, 200);
    assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedidoId}/status`, donoLoja.token, { para: 'ACEITO' })).status, 200);
    assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedidoId}/status`, donoLoja.token, { para: 'EM_PREPARO' })).status, 200);
    assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedidoId}/status`, donoLoja.token, { para: 'PRONTO' })).status, 200);

    // Atribui o entregador e conclui a entrega com o PIN do cliente (obtido pelo comprador via GET /pedidos/:id)
    await banco.query("update pedidos set entregador_id=$2, status='ENTREGADOR_NO_DESTINO' where id=$1", [pedidoId, entRow.id]);
    const pedCli = await chamar('GET', `/pedidos/${pedidoId}`, cliente.token);
    const fin = await chamar('POST', `/entregador/corrida/${pedidoId}/finalizar`, entregadorConta.token, { codigo: pedCli.json.codigoEntrega });
    assert.equal(fin.status, 200, JSON.stringify(fin.json));
    return pedidoId;
  };

  return {
    app, banco, mp, push, config, simulador, chamar,
    fundador, adminComum, cliente, donoLoja, funcionario, entregadorConta,
    lojaId, produtoId, entId: entRow.id, criarEEntregarPedido,
  };
}

// ============================================================================
// SEÇÃO 7 — TESTE OBRIGATÓRIO DO MESMO PEDIDO (R$ 65,90) NOS TRÊS PERFIS
// ============================================================================
test('Seção 7 (a, b, c, d, e): Pedido de R$ 65,90 (R$ 56,90 loja, R$ 6,00 entregador, R$ 3,00 iLook) + proteções e concorrência', async () => {
  const env = await prepararAmbiente();
  try {
    const { chamar, banco, simulador, fundador, adminComum, donoLoja, funcionario, entregadorConta, criarEEntregarPedido } = env;

    // 1. Admin genérico e funcionário comum NÃO podem acessar tesouraria do fundador nem saques da loja
    assert.equal((await chamar('GET', '/admin/fundador/receitas', adminComum.token)).status, 403);
    assert.equal((await chamar('GET', '/minha-loja/financeiro-v7', funcionario.token)).status, 403);
    assert.equal((await chamar('POST', '/minha-loja/saques', funcionario.token, { valorCentavos: 100, simulado: true })).status, 403);

    // 2. Executa venda de R$ 59,90 + R$ 6,00 = R$ 65,90
    const pedidoId = await criarEEntregarPedido(0);

    // Antes da liberação/conciliação, saque do fundador deve ficar indisponível (R$ 0,00 disponível, R$ 3,00 a liberar)
    const antes = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(antes.status, 200);
    assert.equal(antes.json.disponivelParaSacarAgoraCentavos, 0);
    assert.equal(antes.json.cartoes.comissoes.liquidoALiberarCentavos, 300);
    assert.equal(antes.json.cartoes.comissoes.disponivelCentavos, 0);

    // Libera comissão e concilia caixa na conta de origem com os R$ 65,90 (sendo R$ 62,90 de terceiros!)
    assert.equal(
      (await chamar('POST', `/admin/fundador/comissoes/${pedidoId}/liberar`, fundador.token, { situacao: 'LIBERADA', simulado: true })).status,
      200,
    );
    assert.equal(
      (await chamar('POST', '/admin/fundador/conciliacao-origem', fundador.token, {
        saldoTotalCentavos: 6590,
        saldoDisponivelProvedorCentavos: 6590,
        terceirosJaExcluidos: false,
        fonteConciliacao: 'SIMULACAO',
      })).status,
      200,
    );

    const aposLib = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(aposLib.json.obrigacoesTerceirosProtegidasCentavos, 6290);
    assert.equal(aposLib.json.recursosPropriosLivresCentavos, 300);
    assert.equal(aposLib.json.disponivelParaSacarAgoraCentavos, 300);
    assert.equal(aposLib.json.cartoes.comissoes.disponivelCentavos, 300);

    // 7a) Tentar sacar R$ 3,01 como fundador -> API deve RECUSAR (409)!
    const recusa301 = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'COMISSAO',
      valorComissoesCentavos: 301,
      simulado: true,
    });
    assert.equal(recusa301.status, 409);

    // 7a) Sacar R$ 1,00 e depois "Sacar tudo" (R$ 2,00 restantes)
    const prev1 = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'COMISSAO',
      valorComissoesCentavos: 100,
      simulado: true,
    });
    assert.equal(prev1.status, 200, JSON.stringify(prev1.json));
    assert.equal(prev1.json.saldoRestanteComissoesCentavos, 200);
    const conf1 = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: prev1.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fundador-7a-100',
      simulado: true,
    });
    assert.equal(conf1.status, 201, JSON.stringify(conf1.json));
    assert.equal(conf1.json.status, 'PAGO');
    assert.equal(conf1.json.seloSimulacao, SELO_SIMULACAO);

    // Repetição idempotente devolve o mesmo saque sem debitar novamente!
    const rep1 = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: prev1.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fundador-7a-100',
      simulado: true,
    });
    assert.equal(rep1.status, 201);
    assert.equal(rep1.json.id, conf1.json.id);

    // Atualiza saldo conciliado do provedor após saída de R$ 1,00 (ficam R$ 64,90: R$ 62,90 terceiros + R$ 2,00 próprio)
    await chamar('POST', '/admin/fundador/conciliacao-origem', fundador.token, {
      saldoTotalCentavos: 6490,
      saldoDisponivelProvedorCentavos: 6490,
      terceirosJaExcluidos: false,
      fonteConciliacao: 'SIMULACAO',
    });

    const prevTudo = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'COMISSAO',
      sacarTudo: true,
      simulado: true,
    });
    assert.equal(prevTudo.status, 200);
    assert.equal(prevTudo.json.valorComissoesCentavos, 200);
    assert.equal(prevTudo.json.saldoRestanteComissoesCentavos, 0);
    const confTudo = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: prevTudo.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fundador-7a-200',
      simulado: true,
    });
    assert.equal(confTudo.status, 201);
    assert.equal(confTudo.json.valorSolicitadoCentavos, 200);

    // Atualiza saldo conciliado após saída de R$ 2,00: restam EXATAMENTE os R$ 62,90 de terceiros!
    await chamar('POST', '/admin/fundador/conciliacao-origem', fundador.token, {
      saldoTotalCentavos: 6290,
      saldoDisponivelProvedorCentavos: 6290,
      terceirosJaExcluidos: false,
      fonteConciliacao: 'SIMULACAO',
    });
    const posFundador = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(posFundador.json.disponivelParaSacarAgoraCentavos, 0);
    assert.equal(posFundador.json.obrigacoesTerceirosProtegidasCentavos, 6290);

    // 7b) Loja saca R$ 30,00 e depois R$ 26,90 (total R$ 56,90)
    const finLojaAntes = await chamar('GET', '/minha-loja/financeiro-v7', donoLoja.token);
    assert.equal(finLojaAntes.status, 200);
    assert.equal(finLojaAntes.json.disponivelCentavos, 5690);

    const saqLoja1 = await chamar('POST', '/minha-loja/saques', donoLoja.token, {
      valorCentavos: 3000,
      idempotencia: 'loja-7b-3000',
      simulado: true,
    });
    assert.equal(saqLoja1.status, 201, JSON.stringify(saqLoja1.json));
    assert.equal(saqLoja1.json.status, 'PAGO');
    assert.equal(saqLoja1.json.seloSimulacao, SELO_SIMULACAO);

    // Concorrência / proteção: baixa manual de repasse parcialmente sacado DEVE ser recusada!
    const repId = finLojaAntes.json.repasses[0].id as string;
    const baixaDuplicada = await chamar('POST', `/admin/repasses/${repId}/pago`, fundador.token, { comprovante: 'PIX-MANUAL-999' });
    assert.equal(baixaDuplicada.status, 409);

    const saqLoja2 = await chamar('POST', '/minha-loja/saques', donoLoja.token, {
      valorCentavos: 2690,
      idempotencia: 'loja-7b-2690',
      simulado: true,
    });
    assert.equal(saqLoja2.status, 201);
    const finLojaDepois = await chamar('GET', '/minha-loja/financeiro-v7', donoLoja.token);
    assert.equal(finLojaDepois.json.disponivelCentavos, 0);
    assert.equal(finLojaDepois.json.recebidoCentavos, 5690);

    // 7b) Entregador: mínimo R$ 1,00 recusado para 99c, depois saca R$ 6,00
    assert.equal((await chamar('POST', '/entregador/saques/simular', entregadorConta.token, { valorCentavos: 99 })).status, 400);
    const saqEnt = await chamar('POST', '/entregador/saques/simular', entregadorConta.token, {
      valorCentavos: 600,
      idempotencia: 'ent-7b-600',
    });
    assert.equal(saqEnt.status, 201, JSON.stringify(saqEnt.json));
    assert.equal(saqEnt.json.status, 'PAGO');
    assert.equal(saqEnt.json.seloSimulacao, SELO_SIMULACAO);

    const cartEnt = await chamar('GET', '/entregador/carteira', entregadorConta.token);
    assert.equal(cartEnt.json.disponivelCentavos, 0);
    assert.equal(cartEnt.json.sacadoCentavos, 600);

    // Todos os 5 saques concluídos e os 3 saldos zerados!
    const resumoZerado = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(resumoZerado.json.historicoSaques.length, 2);
    assert.equal(resumoZerado.json.obrigacoesTerceirosProtegidasCentavos, 0);

    // 7c/7d) Segundo pedido com tarifa online de 2,5% (250 bps), reserva de risco e limite de caixa livre R$ 1,50
    const pedido2 = await criarEEntregarPedido(250);
    await chamar('POST', `/admin/fundador/comissoes/${pedido2}/liberar`, fundador.token, {
      situacao: 'LIBERADA',
      custoMeioPagamentoCentavos: 60,
      simulado: true,
    });
    // Saldo livre próprio de apenas R$ 1,50 (terceiros já excluídos pelo provedor, despesas R$ 0,50, reserva risco R$ 1,00 -> 300 - 100 - 50 = 150)
    await chamar('POST', '/admin/fundador/conciliacao-origem', fundador.token, {
      saldoTotalCentavos: 300,
      saldoDisponivelProvedorCentavos: 300,
      terceirosJaExcluidos: true,
      reservaRiscoCentavos: 100,
      despesasPendentesCentavos: 50,
      fonteConciliacao: 'SIMULACAO',
    });
    const res7d = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    // Tarifa online (2,5% de 59,90 = 150c) NÃO vira comissão! Comissão elegível = 300c, mas limite de caixa livre = 150c.
    assert.equal(res7d.json.separadoForaDoSaque.tarifaOnlineCentavos, 150);
    assert.equal(res7d.json.cartoes.comissoes.elegivelRemanescenteCentavos, 300);
    assert.equal(res7d.json.recursosPropriosLivresCentavos, 150);
    assert.equal(res7d.json.disponivelParaSacarAgoraCentavos, 150);
    assert.equal(
      (await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
        modalidade: 'COMISSAO',
        valorComissoesCentavos: 151,
        simulado: true,
      })).status,
      409,
    );

    // 7e) Perda de rede (resposta incerta -> EM_CONCILIACAO mantém reserva!), troca de chave invalida prévia,
    // e duas solicitações simultâneas não gastam o mesmo saldo!
    const prevTroca = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'COMISSAO',
      valorComissoesCentavos: 150,
      simulado: true,
    });
    assert.equal(prevTroca.status, 200);
    // Troca a chave Pix -> invalida verificação e bloqueia confirmação pendente!
    await chamar('PUT', '/admin/fundador/conta-destino', fundador.token, {
      titularNome: 'iLook Tecnologia Ltda',
      tipoDocumento: 'CNPJ',
      documento: '11.222.333/0001-81',
      chavePix: '11222333000181',
      instituicao: 'Outro Banco',
    });
    assert.equal(
      (await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
        confirmacaoId: prevTroca.json.confirmacaoId,
        senha: SENHA_FUNDADOR,
        simulado: true,
      })).status,
      409,
    );
    // Re-verifica conta destino -> ainda exige nova prévia (versão mudou!)
    await chamar('POST', '/admin/fundador/conta-destino/verificar', fundador.token);
    assert.equal(
      (await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
        confirmacaoId: prevTroca.json.confirmacaoId,
        senha: SENHA_FUNDADOR,
        simulado: true,
      })).status,
      409,
    );

    // Simula perda de rede após envio -> EM_CONCILIACAO (reserva mantida!), depois concilia como FALHOU -> reserva devolvida uma vez!
    const prevRede = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'COMISSAO',
      valorComissoesCentavos: 150,
      simulado: true,
    });
    simulador.proximoComportamento = 'ERRO_REDE';
    const confRede = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: prevRede.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fundador-7e-rede',
      simulado: true,
    });
    assert.equal(confRede.status, 201);
    assert.equal(confRede.json.status, 'EM_CONCILIACAO');
    // Durante EM_CONCILIACAO, saldo disponível = 0 (reservado!) e baixa manual externa é bloqueada!
    const duranteConc = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(duranteConc.json.cartoes.comissoes.disponivelCentavos, 0);
    assert.equal(duranteConc.json.cartoes.comissoes.reservadoEmAndamentoCentavos, 150);
    assert.equal(
      (await chamar('POST', '/admin/fundador/baixa-manual', fundador.token, {
        perfil: 'FUNDADOR_COMISSAO',
        referenciaAlvoId: 'comissoes',
        valorCentavos: 100,
        identificadorExtrato: 'EXT-7E-BLOQ',
        comprovante: 'COMP-7E',
      })).status,
      409,
    );

    // Marca falha definitiva no provedor simulado e concilia -> devolve reserva uma única vez!
    const [saqRow] = await banco.query<{ provedor_transacao_id: string }>('select provedor_transacao_id from saques_fundador where id=$1', [confRede.json.id]);
    simulador.definirStatus(saqRow.provedor_transacao_id, 'FALHOU');
    const concRes = await chamar('POST', `/admin/fundador/saques/${confRede.json.id}/conciliar`, fundador.token);
    assert.equal(concRes.status, 200);
    assert.equal(concRes.json.status, 'FALHOU');
    // Conciliar novamente NÃO devolve duas vezes!
    await chamar('POST', `/admin/fundador/saques/${confRede.json.id}/conciliar`, fundador.token);
    const aposDev = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(aposDev.json.cartoes.comissoes.elegivelRemanescenteCentavos, 300);
    assert.equal(aposDev.json.cartoes.comissoes.disponivelCentavos, 150);
    simulador.proximoComportamento = 'PAGO';

    // Baixa manual externa conciliada por identificador único de extrato (duplicidade bloqueada!)
    const baixaOk = await chamar('POST', '/admin/fundador/baixa-manual', fundador.token, {
      perfil: 'FUNDADOR_COMISSAO',
      referenciaAlvoId: 'comissoes',
      valorCentavos: 100,
      identificadorExtrato: 'EXTRATO-MP-20261228-01',
      comprovante: 'PIX-E2E-MANUAL-001',
    });
    assert.equal(baixaOk.status, 201);
    assert.equal(
      (await chamar('POST', '/admin/fundador/baixa-manual', fundador.token, {
        perfil: 'FUNDADOR_COMISSAO',
        referenciaAlvoId: 'comissoes',
        valorCentavos: 100,
        identificadorExtrato: 'EXTRATO-MP-20261228-01',
        comprovante: 'PIX-E2E-MANUAL-001',
      })).status,
      409,
    );
  } finally {
    await env.app.close();
    await env.banco.fechar();
  }
});

// ============================================================================
// SEÇÃO 8 — TESTES OBRIGATÓRIOS DAS MENSALIDADES NO PAINEL DO FUNDADOR
// ============================================================================
test('Seção 8 (a, b, c, d, e): Mensalidades R$ 79,90 (líq. R$ 77,00) + R$ 3,00 comissões, saque isolado, conjunto, teto comum, concorrência e estorno pós-saque', async () => {
  const env = await prepararAmbiente();
  try {
    const { chamar, simulador, fundador, lojaId, criarEEntregarPedido } = env;

    // 8a) Autorização da assinatura gera R$ 0,00 sacável; pagamento aprovado sem liquidação deixa R$ 77,00 em "A liberar"
    assert.equal(
      (await chamar('POST', '/admin/fundador/mensalidades/registrar', fundador.token, {
        mpFaturaId: 'fat-8a-01',
        mpAssinaturaId: 'sub-loja-1',
        mpPagamentoId: 'pag-8a-01',
        lojaId,
        plano: 'ESSENCIAL',
        competencia: '2026-12',
        brutoCentavos: 7990,
        tarifaProvedorCentavos: 290,
        status: 'approved',
        situacaoLiquidacao: 'APROVADA_A_LIBERAR',
        simulado: true,
      })).status,
      201,
    );

    await chamar('POST', '/admin/fundador/conciliacao-origem', fundador.token, {
      saldoTotalCentavos: 20000,
      saldoDisponivelProvedorCentavos: 20000,
      terceirosJaExcluidos: true,
      fonteConciliacao: 'SIMULACAO',
    });

    const aLiberar = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(aLiberar.json.cartoes.mensalidades.liquidoALiberarCentavos, 7700);
    assert.equal(aLiberar.json.cartoes.mensalidades.disponivelCentavos, 0);

    // Libera liquidação -> R$ 77,00 disponíveis! Reenviar mesmo evento mantém exatamente R$ 77,00!
    for (let i = 0; i < 3; i++) {
      await chamar('POST', '/admin/fundador/mensalidades/registrar', fundador.token, {
        mpFaturaId: 'fat-8a-01',
        mpAssinaturaId: 'sub-loja-1',
        mpPagamentoId: 'pag-8a-01',
        lojaId,
        plano: 'ESSENCIAL',
        competencia: '2026-12',
        brutoCentavos: 7990,
        tarifaProvedorCentavos: 290,
        status: 'approved',
        situacaoLiquidacao: 'LIBERADA',
        simulado: true,
      });
    }
    const liberada = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(liberada.json.cartoes.mensalidades.disponivelCentavos, 7700);
    assert.equal(liberada.json.cartoes.mensalidades.liquidoALiberarCentavos, 0);

    // 8e) Segunda cobrança distinta para mesma assinatura + competência é retida como DIVERGENCIA (não duplica crédito!)
    const dupComp = await chamar('POST', '/admin/fundador/mensalidades/registrar', fundador.token, {
      mpFaturaId: 'fat-8a-duplicada',
      mpAssinaturaId: 'sub-loja-1',
      mpPagamentoId: 'pag-8a-outro',
      lojaId,
      plano: 'ESSENCIAL',
      competencia: '2026-12',
      brutoCentavos: 7990,
      tarifaProvedorCentavos: 290,
      status: 'approved',
      situacaoLiquidacao: 'LIBERADA',
      simulado: true,
    });
    assert.equal(dupComp.json.resultado, 'retida_divergencia');
    assert.equal((await chamar('GET', '/admin/fundador/receitas', fundador.token)).json.cartoes.mensalidades.disponivelCentavos, 7700);

    // 8b) Com R$ 3,00 de comissão liberada (total próprio = R$ 80,00):
    const pedId = await criarEEntregarPedido(0);
    await chamar('POST', `/admin/fundador/comissoes/${pedId}/liberar`, fundador.token, { situacao: 'LIBERADA', simulado: true });

    const r80 = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(r80.json.disponivelParaSacarAgoraCentavos, 8000);
    assert.equal(r80.json.cartoes.mensalidades.disponivelCentavos, 7700);
    assert.equal(r80.json.cartoes.comissoes.disponivelCentavos, 300);

    // Tentar sacar R$ 77,01 só de mensalidades -> DEVE RECUSAR mesmo havendo R$ 3,00 em comissões!
    assert.equal(
      (await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
        modalidade: 'MENSALIDADE',
        valorMensalidadesCentavos: 7701,
        simulado: true,
      })).status,
      409,
    );

    // Sacar R$ 20,00 só de mensalidades -> restam R$ 57,00 mensalidades e R$ 3,00 comissões
    const p20 = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'MENSALIDADE',
      valorMensalidadesCentavos: 2000,
      simulado: true,
    });
    assert.equal(p20.status, 200);
    assert.equal(p20.json.saldoRestanteMensalidadesCentavos, 5700);
    assert.equal(p20.json.saldoRestanteComissoesCentavos, 300);
    const c20 = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: p20.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fund-8b-2000',
      simulado: true,
    });
    assert.equal(c20.status, 201);

    // "Sacar tudo" dentro de mensalidades -> saca R$ 57,00 e preserva R$ 3,00 de comissões!
    const pTudoMens = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'MENSALIDADE',
      sacarTudo: true,
      simulado: true,
    });
    assert.equal(pTudoMens.status, 200);
    assert.equal(pTudoMens.json.valorMensalidadesCentavos, 5700);
    assert.equal(pTudoMens.json.valorComissoesCentavos, 0);
    assert.equal(pTudoMens.json.saldoRestanteComissoesCentavos, 300);
    await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: pTudoMens.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fund-8b-5700',
      simulado: true,
    });
    const apos8b = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(apos8b.json.cartoes.mensalidades.disponivelCentavos, 0);
    assert.equal(apos8b.json.cartoes.comissoes.disponivelCentavos, 300);

    // 8c) Novo mês (competência 2027-01): libera mais R$ 77,00 -> total R$ 80,00 (R$ 77 mens + R$ 3 com).
    // Saque CONJUNTO de R$ 57,00 mensalidades + R$ 3,00 comissões -> Pix único de R$ 60,00, restam R$ 20,00 só em mensalidades!
    await chamar('POST', '/admin/fundador/mensalidades/registrar', fundador.token, {
      mpFaturaId: 'fat-8c-02',
      mpAssinaturaId: 'sub-loja-1',
      mpPagamentoId: 'pag-8c-02',
      lojaId,
      plano: 'ESSENCIAL',
      competencia: '2027-01',
      brutoCentavos: 7990,
      tarifaProvedorCentavos: 290,
      status: 'approved',
      situacaoLiquidacao: 'LIBERADA',
      simulado: true,
    });

    const pConj = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'CONJUNTO',
      valorMensalidadesCentavos: 5700,
      valorComissoesCentavos: 300,
      simulado: true,
    });
    assert.equal(pConj.status, 200);
    assert.equal(pConj.json.valorSolicitadoCentavos, 6000);
    assert.equal(pConj.json.saldoRestanteMensalidadesCentavos, 2000);
    assert.equal(pConj.json.saldoRestanteComissoesCentavos, 0);
    const cConj = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: pConj.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fund-8c-6000',
      simulado: true,
    });
    assert.equal(cConj.status, 201);
    assert.equal(cConj.json.valorSolicitadoCentavos, 6000);

    const apos8c = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(apos8c.json.cartoes.mensalidades.disponivelCentavos, 2000);
    assert.equal(apos8c.json.cartoes.comissoes.disponivelCentavos, 0);

    // 8c parte 2) Recusa definitiva em saque conjunto com tarifa -> devolve às duas origens sem duplicidade!
    const ped3 = await criarEEntregarPedido(0);
    await chamar('POST', `/admin/fundador/comissoes/${ped3}/liberar`, fundador.token, { situacao: 'LIBERADA', simulado: true });
    simulador.tarifaCentavos = 100;
    const pFalha = await chamar('POST', '/admin/fundador/saques/previa', fundador.token, {
      modalidade: 'CONJUNTO',
      valorMensalidadesCentavos: 1000,
      valorComissoesCentavos: 200,
      simulado: true,
    });
    assert.equal(pFalha.status, 200);
    assert.equal(pFalha.json.tarifaTransferenciaCentavos, 100);
    assert.equal(pFalha.json.alocacaoTarifaMensalidadesCentavos + pFalha.json.alocacaoTarifaComissoesCentavos, 100);
    simulador.proximoComportamento = 'FALHOU';
    const cFalha = await chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
      confirmacaoId: pFalha.json.confirmacaoId,
      senha: SENHA_FUNDADOR,
      idempotencia: 'fund-8c-falha',
      simulado: true,
    });
    assert.equal(cFalha.status, 201);
    // Concilia a falha definitiva -> devolve integralmente às duas origens!
    const rFalha = await chamar('POST', `/admin/fundador/saques/${cFalha.json.id}/conciliar`, fundador.token);
    assert.equal(rFalha.json.status, 'FALHOU');
    simulador.tarifaCentavos = 0;
    simulador.proximoComportamento = 'PAGO';
    const posDevol = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(posDevol.json.cartoes.mensalidades.elegivelRemanescenteCentavos, 2000);
    assert.equal(posDevol.json.cartoes.comissoes.elegivelRemanescenteCentavos, 300);

    // 8d) Teto único de caixa livre (R$ 50,00 para R$ 80,00 elegíveis) + dois saques concorrentes (um por origem)!
    await chamar('POST', '/admin/fundador/mensalidades/registrar', fundador.token, {
      mpFaturaId: 'fat-8d-03',
      mpAssinaturaId: 'sub-loja-1',
      mpPagamentoId: 'pag-8d-03',
      lojaId,
      plano: 'ESSENCIAL',
      competencia: '2027-02',
      brutoCentavos: 5700,
      tarifaProvedorCentavos: 0,
      status: 'approved',
      situacaoLiquidacao: 'LIBERADA',
      simulado: true,
    });
    // Agora temos 7700 mensalidades + 300 comissões = 8000 elegíveis, mas caixa livre = 5000!
    await chamar('POST', '/admin/fundador/conciliacao-origem', fundador.token, {
      saldoTotalCentavos: 5000,
      saldoDisponivelProvedorCentavos: 5000,
      terceirosJaExcluidos: true,
      fonteConciliacao: 'SIMULACAO',
    });
    const res8d = await chamar('GET', '/admin/fundador/receitas', fundador.token);
    assert.equal(res8d.json.disponivelParaSacarAgoraCentavos, 5000);

    // Prévia concorrente nas duas origens (5000 mensalidades e 300 comissões -> soma 5300 > teto 5000)
    const [pConcM, pConcC] = await Promise.all([
      chamar('POST', '/admin/fundador/saques/previa', fundador.token, { modalidade: 'MENSALIDADE', valorMensalidadesCentavos: 4900, simulado: true }),
      chamar('POST', '/admin/fundador/saques/previa', fundador.token, { modalidade: 'COMISSAO', valorComissoesCentavos: 300, simulado: true }),
    ]);
    assert.equal(pConcM.status, 200);
    assert.equal(pConcC.status, 200);
    // Dispara as duas confirmações simultaneamente -> somente uma pode passar dentro do teto de R$ 50,00!
    const [rConcM, rConcC] = await Promise.all([
      chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
        confirmacaoId: pConcM.json.confirmacaoId, senha: SENHA_FUNDADOR, idempotencia: 'conc-8d-m', simulado: true,
      }),
      chamar('POST', '/admin/fundador/saques/confirmar', fundador.token, {
        confirmacaoId: pConcC.json.confirmacaoId, senha: SENHA_FUNDADOR, idempotencia: 'conc-8d-c', simulado: true,
      }),
    ]);
    const aprovados = [rConcM, rConcC].filter((r) => r.status === 201);
    const totalSacadoConc = aprovados.reduce((s, r) => s + Number(r.json.valorSolicitadoCentavos), 0);
    assert.ok(totalSacadoConc <= 5000, `teto único violado: ${totalSacadoConc}`);
    assert.equal(aprovados.length, 1, 'dois saques concorrentes acima do teto não podem ambos aprovar');

    // 8e) Estorno/disputa após saque -> cria ajuste negativo, alerta na central, sem tocar terceiros, e CSV sem dados bancários completos
    const estApos = await chamar('POST', '/admin/fundador/mensalidades/fat-8a-01/estornar', fundador.token, {
      tipo: 'CONTESTACAO',
      valorCentavos: 7700,
      chaveEvento: 'disp-8e-1',
      motivo: 'Contestação posterior ao saque',
    });
    assert.equal(estApos.status, 200);
    const csvRes = await chamar('GET', '/admin/fundador/receitas/extrato.csv', fundador.token);
    assert.equal(csvRes.status, 200);
    assert.ok(String(csvRes.json).includes('MENSALIDADE'));
    assert.ok(!String(csvRes.json).includes('11222333000181'), 'CSV nunca pode expor chave bancária completa');
  } finally {
    await env.app.close();
    await env.banco.fechar();
  }
});

// ============================================================================
// SEÇÃO 5.3 — ADAPTADORES DE PROVEDOR PIX DE SAÍDA + ARREDONDAMENTO DE TARIFA
// ============================================================================
test('Seção 5.3: Adaptadores Pix de saída (Asaas, Efí e Banco Inter) e alocação determinística de tarifa', async () => {
  // Alocação determinística de centavo residual
  assert.deepEqual(alocarTarifaEntreOrigens(101, 5000, 5000), { tarifaMensalidades: 51, tarifaComissoes: 50 });
  assert.deepEqual(alocarTarifaEntreOrigens(101, 300, 5700), { tarifaMensalidades: 5, tarifaComissoes: 96 });

  // Asaas sandbox adapter
  const asaas = new AdaptadorAsaasPixSaida('test-key', 'SANDBOX', async (url, init) => {
    if (init.method === 'POST') {
      assert.ok(url.includes('api-sandbox.asaas.com/v3/transfers'));
      return { ok: true, status: 200, json: async () => ({ id: 'tr_123', status: 'DONE', transferFee: 0, endToEndIdentifier: 'E2E_ASAAS_1' }) };
    }
    return { ok: true, status: 200, json: async () => ({ id: 'tr_123', status: 'DONE', value: 50, externalReference: 'idem-1', endToEndIdentifier: 'E2E_ASAAS_1' }) };
  });
  const ra = await asaas.criarTransferenciaPix({
    referenciaInterna: 'ref-1', valorCentavos: 5000, tipoChave: 'EMAIL', chavePix: 'teste@exemplo.com', idempotencia: 'idem-1', descricao: 'Repasse', mesmaTitularidade: false,
  });
  assert.equal(ra.provedor, 'ASAAS');
  assert.equal(ra.statusInicial, 'PAGO');
  const ca = await asaas.consultarTransferencia(ra.loteId, ra.transacaoId, { referencia: 'idem-1', valorCentavos: 5000 });
  assert.equal(ca.status, 'PAGO');

  // Efí Bank adapter (terceiros vs mesma titularidade)
  const urlsEfi: string[] = [];
  const efi = new AdaptadorEfiPixSaida(async () => 'tok', 'pagador@ilook.com.br', 'SANDBOX', async (url) => {
    urlsEfi.push(url);
    return { ok: true, status: 200, json: async () => ({ idEnvio: 'id1', e2eId: 'E2E_EFI_1', status: 'REALIZADO' }) };
  });
  await efi.criarTransferenciaPix({
    referenciaInterna: 'r1', valorCentavos: 1000, tipoChave: 'EMAIL', chavePix: 'efipay@sejaefi.com.br', idempotencia: 'idem-efi-1', descricao: 'Lojista', mesmaTitularidade: false,
  });
  await efi.criarTransferenciaPix({
    referenciaInterna: 'r2', valorCentavos: 1000, tipoChave: 'EMAIL', chavePix: 'efipay@sejaefi.com.br', idempotencia: 'idem-efi-2', descricao: 'Fundador', mesmaTitularidade: true,
  });
  assert.ok(urlsEfi[0].includes('/v3/gn/pix/'));
  assert.ok(urlsEfi[1].includes('/same-ownership'));

  // Banco Inter Empresas adapter (header x-id-idempotente obrigatório)
  let headerIdemp = '';
  const inter = new AdaptadorInterPixSaida(async () => 'tok', 'SANDBOX', async (_url, init) => {
    headerIdemp = init.headers['x-id-idempotente'] ?? '';
    return { ok: true, status: 200, json: async () => ({ codigoSolicitacao: 'sol-1', tipoRetorno: 'PAGAMENTO', endToEndId: 'E2E_INTER_1' }) };
  });
  const ri = await inter.criarTransferenciaPix({
    referenciaInterna: 'r3', valorCentavos: 2500, tipoChave: 'CPF', chavePix: '12345678909', idempotencia: '550e8400-e29b-41d4-a716-446655440000', descricao: 'Entrega', mesmaTitularidade: false,
  });
  assert.equal(headerIdemp, '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(ri.statusInicial, 'PAGO');
});
