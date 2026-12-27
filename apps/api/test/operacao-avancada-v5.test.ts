import test from 'node:test';
import assert from 'node:assert/strict';
import { admin, cliente, ENDERECO, lojaAberta, subirApi } from './ajuda';
import { avaliarSinaisFraudeUsuario, processarLembretesCarrinhoSimulado } from '../src/servicos/operacao-avancada';

test('Sistema 04 (Fraude): encaminha cancelamentos repetidos para revisão humana sem punição automática e tolera 2 clientes legítimos no mesmo endereço', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const loja = await lojaAberta(api, tokenAdmin);
    const c1 = await api.chamar('POST', '/contas/cliente', undefined, cliente(701));
    const c2 = await api.chamar('POST', '/contas/cliente', undefined, cliente(702));

    // Dois clientes legítimos no mesmo endereço (falso positivo não deve bloquear nem gerar revisão)
    const p1 = await api.chamar('POST', '/pedidos', c1.json.token, { lojaId: loja.lojaId, pagamento: 'PIX', itens: [{ produtoId: loja.produtoId, quantidade: 1 }], endereco: ENDERECO });
    const p2 = await api.chamar('POST', '/pedidos', c2.json.token, { lojaId: loja.lojaId, pagamento: 'PIX', itens: [{ produtoId: loja.produtoId, quantidade: 1 }], endereco: ENDERECO });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);
    const checkC2 = await avaliarSinaisFraudeUsuario(api.banco, c2.json.usuario.id);
    assert.equal(checkC2.sinalizado, false);

    // c1 cancela 3 pedidos em 24h → sinalizado para revisão humana, sem punição definitiva automática
    assert.equal((await api.chamar('POST', `/pedidos/${p1.json.id}/cancelar`, c1.json.token, {})).status, 200);
    for (let i = 0; i < 2; i++) {
      const px = await api.chamar('POST', '/pedidos', c1.json.token, { lojaId: loja.lojaId, pagamento: 'PIX', itens: [{ produtoId: loja.produtoId, quantidade: 1 }], endereco: ENDERECO });
      assert.equal((await api.chamar('POST', `/pedidos/${px.json.id}/cancelar`, c1.json.token, {})).status, 200);
    }
    const sinal = await avaliarSinaisFraudeUsuario(api.banco, c1.json.usuario.id);
    assert.equal(sinal.sinalizado, true);
    assert.equal(sinal.punicaoAutomatica, false);

    const fila = await api.chamar('GET', '/admin/fraude?status=PENDENTE', tokenAdmin);
    assert.equal(fila.status, 200);
    assert.equal(fila.json.length, 1);

    // Operador humano revisa como FALSO_POSITIVO com parecer auditado
    const dec = await api.chamar('POST', `/admin/fraude/${fila.json[0].id}/decisao`, tokenAdmin, {
      decisao: 'FALSO_POSITIVO',
      parecer: 'Cliente confirmou que cancelou para trocar tamanho antes do pagamento.',
    });
    assert.equal(dec.status, 200);
    assert.equal(dec.json.status, 'FALSO_POSITIVO');
  } finally {
    await api.fechar();
  }
});

test('Sistema 06 (Funil): deduplica eventos, separa causas de abandono e respeita opt-out sem bloquear compra', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(703));

    // Evento normal e reenvio duplicado (deduplicado por chaveEvento)
    const e1 = await api.chamar('POST', '/metricas/evento', cli.json.token, {
      chaveEvento: 'evt-sessao1-abertura',
      sessaoAnonima: 'sess-001',
      origem: 'FOTO',
      etapa: 'DESCOBERTA',
    });
    const e1Dup = await api.chamar('POST', '/metricas/evento', cli.json.token, {
      chaveEvento: 'evt-sessao1-abertura',
      sessaoAnonima: 'sess-001',
      origem: 'FOTO',
      etapa: 'DESCOBERTA',
    });
    assert.equal(e1.json.registrado, true);
    assert.equal(e1Dup.json.duplicado, true);

    // Abandono por falta de estoque
    await api.chamar('POST', '/metricas/evento', cli.json.token, {
      chaveEvento: 'evt-sessao1-abandono',
      sessaoAnonima: 'sess-001',
      origem: 'FOTO',
      etapa: 'ABANDONO',
      causaAbandono: 'SEM_ESTOQUE',
    });

    // Opt-out de telemetria
    assert.equal((await api.chamar('PUT', '/contas/preferencias', cli.json.token, { telemetria: false })).status, 200);
    const eOptOut = await api.chamar('POST', '/metricas/evento', cli.json.token, {
      chaveEvento: 'evt-sessao1-checkout',
      sessaoAnonima: 'sess-001',
      origem: 'FOTO',
      etapa: 'CHECKOUT',
    });
    assert.equal(eOptOut.json.registrado, false);
    assert.equal(eOptOut.json.motivo, 'OPT_OUT');

    const rel = await api.chamar('GET', '/admin/funil', tokenAdmin);
    assert.equal(rel.status, 200);
    assert.equal(rel.json.etapas.DESCOBERTA.eventos, 1);
    assert.equal(rel.json.abandonosPorCausa.SEM_ESTOQUE, 1);
    assert.equal(rel.json.etapas.CHECKOUT, undefined);
  } finally {
    await api.fechar();
  }
});

test('Sistema 09 (Suporte) e Sistema 10 (Lembretes de carrinho): protocolo + encaminhamento humano e respeito à retirada de consentimento', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const loja = await lojaAberta(api, tokenAdmin);
    const cli = await api.chamar('POST', '/contas/cliente', undefined, cliente(704));

    // Sistema 09: chamado gera protocolo ILK-YYYYMMDD-XXXX com triagem identificada e encaminhamento humano
    const ch = await api.chamar('POST', '/suporte/chamados', cli.json.token, {
      categoria: 'PAGAMENTO_ESTORNO',
      resumo: 'Cobrança duplicada no checkout, preciso de conferência humana.',
    });
    assert.equal(ch.status, 201);
    assert.match(ch.json.protocolo, /^ILK-\d{8}-\d{4}$/);
    assert.equal(ch.json.requer_humano, true);
    assert.ok(ch.json.triagem_automatica.includes('[Triagem automática]'));

    const resp = await api.chamar('PATCH', `/admin/suporte/chamados/${ch.json.id}`, tokenAdmin, {
      status: 'RESOLVIDO',
      resposta: 'Conferência feita na conciliação: apenas uma cobrança capturada.',
    });
    assert.equal(resp.status, 200);
    assert.equal(resp.json.status, 'RESOLVIDO');

    // Sistema 10: sem consentimento, não agenda lembrete
    assert.equal((await api.chamar('POST', '/carrinho/lembretes', cli.json.token, { lojaId: loja.lojaId, produtoId: loja.produtoId, minutos: 10 })).status, 409);

    // Ativa consentimento e agenda 2 lembretes
    assert.equal((await api.chamar('PUT', '/contas/preferencias', cli.json.token, { lembretes: true })).status, 200);
    const l1 = await api.chamar('POST', '/carrinho/lembretes', cli.json.token, { lojaId: loja.lojaId, produtoId: loja.produtoId, minutos: 10 });
    assert.equal(l1.status, 201);

    // Usuário retira consentimento ANTES do processamento → envio cancelado automaticamente
    assert.equal((await api.chamar('PUT', '/contas/preferencias', cli.json.token, { lembretes: false })).status, 200);
    const horarioValidoSp = new Date('2026-12-28T15:00:00Z'); // 12:00 BRT
    const res1 = await processarLembretesCarrinhoSimulado(api.banco, horarioValidoSp);
    assert.equal(res1.length, 1);
    assert.equal(res1[0].status, 'CANCELADO_SEM_CONSENTIMENTO');

    // Reativa consentimento e agenda novo lembrete → processado na caixa de saída simulada
    assert.equal((await api.chamar('PUT', '/contas/preferencias', cli.json.token, { lembretes: true })).status, 200);
    const l2 = await api.chamar('POST', '/carrinho/lembretes', cli.json.token, { lojaId: loja.lojaId, produtoId: loja.produtoId, minutos: 10 });
    assert.equal(l2.status, 201);
    const res2 = await processarLembretesCarrinhoSimulado(api.banco, new Date('2026-12-28T16:00:00Z'));
    assert.equal(res2.find((x) => x.id === l2.json.id)?.status, 'ENVIADO_SIMULADO');
  } finally {
    await api.fechar();
  }
});
