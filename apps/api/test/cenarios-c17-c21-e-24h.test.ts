import test from 'node:test';
import assert from 'node:assert/strict';
import { construirApp } from '../src/app';
import { admin, cliente, cpf, ENDERECO, LOJISTA, lojaAberta, pedidoPago, subirApi } from './ajuda';
import { entregadorPronto, LOJA_LAT, LOJA_LNG } from './entregador-fixture';
import { verificarSlaLojas } from '../src/servicos/operacao-piloto';

test('Sistemas 07 e 08: qualidade privada por loja e atualização obrigatória segura por versionCode', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const { tokenLoja } = await lojaAberta(api, tokenAdmin);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(201));

    // Sistema 08: padrão inicial não bloqueia
    let v = await api.chamar('GET', '/app/versao?pacote=com.ilook.app&versionCode=1');
    assert.equal(v.status, 200);
    assert.equal(v.json.status, 'ATUALIZADO');
    assert.equal(v.json.obrigatoria, false);

    // Admin eleva mínimo para 2, mas SEM confirmar substitutaPublicada → degrada para RECOMENDADA (nunca trava o app sem build publicada)
    assert.equal(
      (await api.chamar('PUT', '/admin/versoes-app/com.ilook.app', tokenAdmin, {
        versionCodeMinimo: 2,
        versionCodeRecomendado: 3,
        substitutaPublicada: false,
      })).status,
      200,
    );
    v = await api.chamar('GET', '/app/versao?pacote=com.ilook.app&versionCode=1');
    assert.equal(v.json.status, 'RECOMENDADA');
    assert.equal(v.json.obrigatoria, false);

    // Após confirmar substituta publicada na Play Store → v1 vira OBRIGATORIA, v2 RECOMENDADA, v3 ATUALIZADO
    assert.equal(
      (await api.chamar('PUT', '/admin/versoes-app/com.ilook.app', tokenAdmin, {
        versionCodeMinimo: 2,
        versionCodeRecomendado: 3,
        substitutaPublicada: true,
      })).status,
      200,
    );
    assert.equal((await api.chamar('GET', '/app/versao?pacote=com.ilook.app&versionCode=1')).json.obrigatoria, true);
    assert.equal((await api.chamar('GET', '/app/versao?pacote=com.ilook.app&versionCode=2')).json.status, 'RECOMENDADA');
    assert.equal((await api.chamar('GET', '/app/versao?pacote=com.ilook.app&versionCode=3')).json.status, 'ATUALIZADO');

    // Retorno seguro à configuração anterior
    assert.equal(
      (await api.chamar('PUT', '/admin/versoes-app/com.ilook.app', tokenAdmin, {
        versionCodeMinimo: 1,
        versionCodeRecomendado: 1,
        substitutaPublicada: false,
      })).status,
      200,
    );
    assert.equal((await api.chamar('GET', '/app/versao?pacote=com.ilook.app&versionCode=1')).json.status, 'ATUALIZADO');

    // Sistema 07: visão interna e retorno privado da loja (cliente não acessa)
    assert.equal((await api.chamar('GET', '/admin/qualidade-lojas', cli.json.token)).status, 403);
    assert.equal((await api.chamar('GET', '/minha-loja/qualidade', cli.json.token)).status, 403);
    const qualLoja = await api.chamar('GET', '/minha-loja/qualidade', tokenLoja);
    assert.equal(qualLoja.status, 200);
    assert.equal(qualLoja.json.baseMinimaAtingida, false);
    assert.ok(qualLoja.json.avisoAmostra.includes('Amostra pequena'));
  } finally {
    await api.fechar();
  }
});

test('C17: entregador não pode desistir após coleta; incidente vai para Central de Emergência e não gera crédito duplicado', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const loja = await lojaAberta(api, tokenAdmin);
    await api.banco.query('update lojas set lat=$2, lng=$3 where id=$1', [loja.lojaId, LOJA_LAT, LOJA_LNG]);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(202));
    const tokenEnt = await entregadorPronto(api, tokenAdmin, 11);

    const p = await pedidoPago(api, cli.json.token, loja.lojaId, loja.produtoId);
    for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
      assert.equal((await api.chamar('POST', `/minha-loja/pedidos/${p.id}/status`, loja.tokenLoja, { para })).status, 200);
    }
    assert.equal((await api.chamar('POST', `/entregador/ofertas/${p.id}/aceitar`, tokenEnt, {})).status, 200);
    assert.equal((await api.chamar('POST', `/entregador/corrida/${p.id}/status`, tokenEnt, { para: 'ENTREGADOR_NA_LOJA' })).status, 200);

    const listaLoja = await api.chamar('GET', '/minha-loja/pedidos', loja.tokenLoja);
    const pinRetirada = listaLoja.json.find((x: any) => x.id === p.id).codigoRetirada;
    assert.equal((await api.chamar('POST', `/entregador/corrida/${p.id}/coleta`, tokenEnt, { codigo: pinRetirada })).status, 200);

    // Após coleta (EM_ROTA), desistir e devolver para BUSCANDO_ENTREGADOR é proibido!
    const desistir = await api.chamar('POST', `/entregador/corrida/${p.id}/status`, tokenEnt, { para: 'BUSCANDO_ENTREGADOR' });
    assert.equal(desistir.status, 409);

    // Entregador relata problema → vai para PROBLEMA_NA_ENTREGA e aparece na Central de Emergência
    const prob = await api.chamar('POST', `/entregador/corrida/${p.id}/status`, tokenEnt, { para: 'PROBLEMA_NA_ENTREGA' });
    assert.equal(prob.status, 200);

    const emergencias = await api.chamar('GET', '/admin/emergencias?tipo=ENTREGA_PARADA', tokenAdmin);
    assert.equal(emergencias.status, 200);
    assert.ok(emergencias.json.some((a: any) => a.pedido_id === p.id && a.urgencia === 'CRITICA'));

    // Admin resolve com confirmação revisada e justificativa → gera 1 crédito único, sem duplicação
    const conf = await api.chamar('POST', `/admin/pedidos/${p.id}/confirmar-entrega-revisada`, tokenAdmin, {
      motivo: 'Transferência supervisionada confirmada por contato com comprador e comprovante.',
    });
    assert.equal(conf.status, 200);
    const [ganhos] = await api.banco.query('select count(*)::int as n from carteira_entregador_lancamentos where pedido_id=$1', [p.id]);
    assert.equal(Number(ganhos.n), 1);
  } finally {
    await api.fechar();
  }
});

test('C18 e C19: indisponibilidade do Mercado Pago e reinício do servidor durante a compra mantêm idempotência e estoque íntegro', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const loja = await lojaAberta(api, tokenAdmin);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(203));
    const prod = await api.chamar('POST', '/minha-loja/produtos', loja.tokenLoja, {
      nome: 'Calça Alfaiataria',
      precoCentavos: 11990,
      estoqueControlado: true,
      estoque: 2,
    });

    // C18: simula queda do Mercado Pago ao criar Pix → retorna erro controlado sem baixar estoque indevidamente
    const criarPixOriginal = api.mp.criarPix.bind(api.mp);
    api.mp.criarPix = async () => {
      throw new Error('Mercado Pago temporariamente indisponível (503 simulado)');
    };
    const falhaMp = await api.chamar('POST', '/pedidos', cli.json.token, {
      lojaId: loja.lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.ok(falhaMp.status >= 500 || falhaMp.status === 502 || falhaMp.status === 503);
    const [estAposFalha] = await api.banco.query('select estoque from produtos where id=$1', [prod.json.id]);
    assert.equal(Number(estAposFalha.estoque), 2, 'Falha no provedor não pode consumir estoque');

    // Mercado Pago volta ao ar → compra prossegue normalmente
    api.mp.criarPix = criarPixOriginal;
    const p = await api.chamar('POST', '/pedidos', cli.json.token, {
      lojaId: loja.lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(p.status, 201);
    assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, cli.json.token)).status, 200);

    // C19: derruba a instância do servidor Fastify mantendo o banco, sobe nova instância e reenvia webhook
    await api.app.close();
    const appReiniciada = await construirApp({
      banco: api.banco,
      mp: api.mp,
      push: api.push,
      config: api.config,
    });
    try {
      const reenvio = await appReiniciada.inject({
        method: 'POST',
        url: `/dev/pagar/${p.json.id}`,
        headers: { authorization: `Bearer ${cli.json.token}` },
      });
      assert.equal(reenvio.statusCode, 200);
      const [estFinal] = await api.banco.query('select estoque from produtos where id=$1', [prod.json.id]);
      assert.equal(Number(estFinal.estoque), 1, 'Reenvio após queda/reinício não pode baixar estoque duas vezes');
      const [pedsPagos] = await api.banco.query("select count(*)::int as n from pedidos where not teste and status='PAGO'");
      assert.equal(Number(pedsPagos.n), 1);
    } finally {
      await appReiniciada.close();
    }
  } finally {
    await api.banco.fechar();
  }
});

test('C20 e C21: devolução por peça divergente não repõe estoque sem vistoria; atualização do app preserva entrega EM_ROTA', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const loja = await lojaAberta(api, tokenAdmin);
    await api.banco.query('update lojas set lat=$2, lng=$3 where id=$1', [loja.lojaId, LOJA_LAT, LOJA_LNG]);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(204));
    const tokenEnt = await entregadorPronto(api, tokenAdmin, 12);

    const prod = await api.chamar('POST', '/minha-loja/produtos', loja.tokenLoja, {
      nome: 'Blazer Marinho',
      precoCentavos: 19990,
      estoqueControlado: true,
      estoque: 1,
    });
    const p = await api.chamar('POST', '/pedidos', cli.json.token, {
      lojaId: loja.lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(p.status, 201);
    assert.equal((await api.chamar('POST', `/dev/pagar/${p.json.id}`, cli.json.token)).status, 200);
    for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
      assert.equal((await api.chamar('POST', `/minha-loja/pedidos/${p.json.id}/status`, loja.tokenLoja, { para })).status, 200);
    }
    assert.equal((await api.chamar('POST', `/entregador/ofertas/${p.json.id}/aceitar`, tokenEnt, {})).status, 200);
    assert.equal((await api.chamar('POST', `/entregador/corrida/${p.json.id}/status`, tokenEnt, { para: 'ENTREGADOR_NA_LOJA' })).status, 200);
    const pinRetirada = (await api.chamar('GET', '/minha-loja/pedidos', loja.tokenLoja)).json.find((x: any) => x.id === p.json.id).codigoRetirada;
    assert.equal((await api.chamar('POST', `/entregador/corrida/${p.json.id}/coleta`, tokenEnt, { codigo: pinRetirada })).status, 200);

    // C21: nova versão recomendada publicada durante a entrega → entregador e cliente retomam estado EM_ROTA intacto
    assert.equal(
      (await api.chamar('PUT', '/admin/versoes-app/com.ilook.entregador', tokenAdmin, {
        versionCodeMinimo: 1,
        versionCodeRecomendado: 2,
        substitutaPublicada: true,
      })).status,
      200,
    );
    const corridaRetomada = await api.chamar('GET', '/entregador/corrida', tokenEnt);
    assert.equal(corridaRetomada.status, 200);
    const statusCorrida = corridaRetomada.json?.status ?? corridaRetomada.json?.corrida?.status;
    assert.equal(statusCorrida, 'EM_ROTA');

    assert.equal((await api.chamar('POST', `/entregador/corrida/${p.json.id}/status`, tokenEnt, { para: 'ENTREGADOR_NO_DESTINO' })).status, 200);
    const pinEntrega = (await api.chamar('GET', `/pedidos/${p.json.id}`, cli.json.token)).json.codigoEntrega;
    assert.equal((await api.chamar('POST', `/entregador/corrida/${p.json.id}/finalizar`, tokenEnt, { codigo: pinEntrega })).status, 200);

    // C20: cliente abre devolução por tamanho divergente; loja conclui; estoque NÃO volta automaticamente sem vistoria
    const pv = await api.chamar('POST', `/pedidos/${p.json.id}/pos-venda`, cli.json.token, {
      tipo: 'DEVOLUCAO',
      motivo: 'Recebi tamanho G em vez do tamanho M escolhido no pedido.',
    });
    assert.equal(pv.status, 201);
    assert.equal((await api.chamar('PATCH', `/minha-loja/pos-venda/${pv.json.id}`, loja.tokenLoja, { status: 'CONCLUIDA', resposta: 'Peça recebida para conferência.' })).status, 200);

    const [prodDb] = await api.banco.query('select estoque from produtos where id=$1', [prod.json.id]);
    assert.equal(Number(prodDb.estoque), 0, 'Devolução não deve repor estoque vendável automaticamente sem vistoria');
  } finally {
    await api.fechar();
  }
});

test('Simulação de 24 horas em Divinópolis (seção 19.3): 2 lojas, 2 entregadores, balcão, retirada, entrega local, SLA e reconciliação de fechamento', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    // Loja 1 (Centro) e Loja 2 (Sidil)
    const loja1 = await lojaAberta(api, tokenAdmin, LOJISTA);
    const cpfLoja2 = cpf(601);
    const loja2 = await lojaAberta(api, tokenAdmin, {
      ...LOJISTA,
      tipoDocumento: 'CPF',
      documento: cpfLoja2,
      razaoSocial: 'Boutique Sidil',
      nomeFantasia: 'Boutique Sidil',
      respCpf: cpfLoja2,
      respEmail: 'sidil@loja.com',
      chavePix: cpfLoja2,
      bairro: 'Sidil',
    });
    await api.banco.query('update lojas set lat=$2, lng=$3, retirada_habilitada=true where id in ($1,$4)', [
      loja1.lojaId,
      LOJA_LAT,
      LOJA_LNG,
      loja2.lojaId,
    ]);

    const ent1 = await entregadorPronto(api, tokenAdmin, 21);
    const ent2 = await entregadorPronto(api, tokenAdmin, 22);
    const cliA = await api.chamar('POST', '/contas/cliente', undefined, cliente(301));
    const cliB = await api.chamar('POST', '/contas/cliente', undefined, cliente(302));
    const cliC = await api.chamar('POST', '/contas/cliente', undefined, cliente(303));

    // Produtos com estoque controlado inicial: 5 unidades na Loja 1, 3 unidades na Loja 2
    const prod1 = await api.chamar('POST', '/minha-loja/produtos', loja1.tokenLoja, {
      nome: 'Camiseta Divinópolis',
      precoCentavos: 5990,
      estoqueControlado: true,
      estoque: 5,
    });
    const prod2 = await api.chamar('POST', '/minha-loja/produtos', loja2.tokenLoja, {
      nome: 'Saia Midi Sidil',
      precoCentavos: 7990,
      estoqueControlado: true,
      estoque: 3,
    });

    // MANHÃ: 1 baixa no balcão (Loja 1: 5 → 4) + 1 pedido RETIRADA na Loja 1 (4 → 3)
    assert.equal((await api.chamar('POST', `/minha-loja/produtos/${prod1.json.id}/baixa-balcao`, loja1.tokenLoja, { quantidade: 1 })).status, 200);
    const pRetirada = await api.chamar('POST', '/pedidos', cliA.json.token, {
      lojaId: loja1.lojaId,
      pagamento: 'PIX',
      tipoEntrega: 'RETIRADA',
      itens: [{ produtoId: prod1.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(pRetirada.status, 201);
    assert.equal((await api.chamar('POST', `/dev/pagar/${pRetirada.json.id}`, cliA.json.token)).status, 200);
    for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO']) {
      assert.equal((await api.chamar('POST', `/minha-loja/pedidos/${pRetirada.json.id}/status`, loja1.tokenLoja, { para })).status, 200);
    }
    assert.equal((await api.chamar('POST', `/pedidos/${pRetirada.json.id}/confirmar-retirada`, cliA.json.token, {})).status, 200);

    // TARDE: 1 pedido ENTREGA LOCAL na Loja 1 (3 → 2) com 3 posições GPS sintéticas e 2 PINs
    const pLocal = await api.chamar('POST', '/pedidos', cliB.json.token, {
      lojaId: loja1.lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod1.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(pLocal.status, 201);
    assert.equal((await api.chamar('POST', `/dev/pagar/${pLocal.json.id}`, cliB.json.token)).status, 200);
    for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
      assert.equal((await api.chamar('POST', `/minha-loja/pedidos/${pLocal.json.id}/status`, loja1.tokenLoja, { para })).status, 200);
    }
    assert.equal((await api.chamar('POST', `/entregador/ofertas/${pLocal.json.id}/aceitar`, ent1, {})).status, 200);
    assert.equal((await api.chamar('POST', `/entregador/corrida/${pLocal.json.id}/status`, ent1, { para: 'ENTREGADOR_NA_LOJA' })).status, 200);
    const pinRet = (await api.chamar('GET', '/minha-loja/pedidos', loja1.tokenLoja)).json.find((x: any) => x.id === pLocal.json.id).codigoRetirada;
    assert.equal((await api.chamar('POST', `/entregador/corrida/${pLocal.json.id}/coleta`, ent1, { codigo: pinRet })).status, 200);
    for (const [lat, lng] of [[LOJA_LAT + 0.0045, LOJA_LNG], [LOJA_LAT + 0.0040, LOJA_LNG], [LOJA_LAT + 0.0035, LOJA_LNG]]) {
      assert.equal((await api.chamar('PUT', '/entregador/posicao', ent1, { lat, lng, precisaoMetros: 12 })).status, 204);
    }
    assert.equal((await api.chamar('POST', `/entregador/corrida/${pLocal.json.id}/status`, ent1, { para: 'ENTREGADOR_NO_DESTINO' })).status, 200);
    const pinEnt = (await api.chamar('GET', `/pedidos/${pLocal.json.id}`, cliB.json.token)).json.codigoEntrega;
    assert.equal((await api.chamar('POST', `/entregador/corrida/${pLocal.json.id}/finalizar`, ent1, { codigo: pinEnt })).status, 200);

    // NOITE: 1 pedido na Loja 2 sem resposta (3 → 2 → SLA escala e mantem pendente porque autoCancelar=false por padrão)
    const pLento = await api.chamar('POST', '/pedidos', cliC.json.token, {
      lojaId: loja2.lojaId,
      pagamento: 'PIX',
      itens: [{ produtoId: prod2.json.id, quantidade: 1 }],
      endereco: ENDERECO,
    });
    assert.equal(pLento.status, 201);
    assert.equal((await api.chamar('POST', `/dev/pagar/${pLento.json.id}`, cliC.json.token)).status, 200);
    const slaRes = await verificarSlaLojas(
      { banco: api.banco, mp: api.mp, push: api.push, config: api.config, log: api.app.log },
      new Date(Date.now() + 25 * 60_000),
    );
    assert.deepEqual(slaRes.escalados, [pLento.json.id]);
    assert.equal(slaRes.cancelados.length, 0, 'Cancelamento automático deve permanecer desligado por padrão');

    // FECHAMENTO DO DIA: reconciliação exata de estoque e finanças
    const [e1] = await api.banco.query('select estoque from produtos where id=$1', [prod1.json.id]);
    const [e2] = await api.banco.query('select estoque from produtos where id=$1', [prod2.json.id]);
    assert.equal(Number(e1.estoque), 2, 'Loja 1: 5 iniciais - 1 balcão - 1 retirada - 1 entrega = 2');
    assert.equal(Number(e2.estoque), 2, 'Loja 2: 3 iniciais - 1 pago aguardando aceite = 2');

    const fundador = await api.chamar('GET', '/admin/fundador', tokenAdmin);
    assert.equal(fundador.status, 200);
    assert.equal(fundador.json.operacao.pedidosEntregues, 2);
    assert.equal(fundador.json.operacao.pedidosEmAndamento, 1);
    assert.equal(fundador.json.operacao.alertasEmergenciaAbertos, 1);
    // Mercadoria líquida: 5990 (retirada) + 5990 (local) + 7990 (pago em andamento) = 19970
    assert.equal(fundador.json.vendas.mercadoriaLiquidaCentavos, 19970);
    // Frete: 0 (retirada) + 600 (local) + 600 (loja2) = 1200
    assert.equal(fundador.json.vendas.freteClientesCentavos, 1200);
    assert.equal(fundador.json.vendas.totalPagoClientesCentavos, 21170);
    // Entregador 2 continua livre
    const corridaEnt2 = (await api.chamar('GET', '/entregador/corrida', ent2)).json;
    assert.equal(corridaEnt2.corrida, null);
  } finally {
    await api.fechar();
  }
});
