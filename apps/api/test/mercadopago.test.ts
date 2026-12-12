import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { assinar, assinaturaValida, gerarXSignature, montarManifesto } from '../src/mercadopago/assinatura';
import { ClienteMercadoPagoHttp, ErroMercadoPago, statusDaOrder } from '../src/mercadopago/cliente';
import { CLIENTE, ENDERECO, LOJISTA, subirApi } from './ajuda';

test('assinatura do webhook (x-signature) segue o formato do Mercado Pago', () => {
  const segredo = 'segredo-de-teste';
  // Exemplo montado à mão: id:[data.id];request-id:[x-request-id];ts:[ts];
  const manifesto = 'id:123456;request-id:bb56a2f1-6aae-46ac-982e-9dcd3581d08e;ts:1742505638683;';
  assert.equal(montarManifesto('123456', 'bb56a2f1-6aae-46ac-982e-9dcd3581d08e', '1742505638683'), manifesto);
  const v1 = createHmac('sha256', segredo).update(manifesto).digest('hex');
  const base = { xRequestId: 'bb56a2f1-6aae-46ac-982e-9dcd3581d08e', dataId: '123456', segredo };
  assert.equal(assinaturaValida({ ...base, xSignature: `ts=1742505638683,v1=${v1}` }), true);
  assert.equal(assinaturaValida({ ...base, xSignature: `ts=1742505638684,v1=${v1}` }), false, 'ts alterado');
  assert.equal(assinaturaValida({ ...base, dataId: '123457', xSignature: `ts=1742505638683,v1=${v1}` }), false, 'id alterado');
  assert.equal(assinaturaValida({ ...base, segredo: 'outro', xSignature: `ts=1742505638683,v1=${v1}` }), false, 'segredo errado');
  assert.equal(assinaturaValida({ ...base, xSignature: undefined }), false);
  assert.equal(assinaturaValida({ ...base, segredo: '', xSignature: `ts=1742505638683,v1=${v1}` }), false, 'sem segredo configurado, recusa');
  assert.equal(montarManifesto('ORD01JQ4S4KY8', 'r', '1'), 'id:ord01jq4s4ky8;request-id:r;ts:1;', 'id alfanumérico em minúsculas');
  assert.equal(montarManifesto(undefined, undefined, '9'), 'ts:9;', 'campos ausentes ficam fora');
  // Por garantia, aceita também o id de order assinado como chegou (maiúsculas).
  const v1Maiusculo = assinar('id:ORD01JQ4S4KY8;request-id:r;ts:1;', segredo);
  assert.equal(assinaturaValida({ xRequestId: 'r', dataId: 'ORD01JQ4S4KY8', segredo, xSignature: `ts=1,v1=${v1Maiusculo}` }), true);
});

test('cliente HTTP: Pix pela API Orders, cartão pelo Checkout Pro, consulta, estorno e cancelamento', async () => {
  const chamadas: { url: string; init: any }[] = [];
  const respostas: any[] = [
    // 1. POST /v1/orders (Pix)
    {
      id: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3',
      status: 'action_required',
      status_detail: 'waiting_transfer',
      transactions: {
        payments: [
          {
            id: 'PAY01JQ4S4KY8HWQ6NA5PXB65B3D3',
            status: 'action_required',
            payment_method: { id: 'pix', type: 'bank_transfer', qr_code: '000201...', qr_code_base64: 'iVBOR', ticket_url: 'https://www.mercadopago.com.br/sandbox/payments/1/ticket' },
          },
        ],
      },
    },
    // 2. POST /checkout/preferences
    { id: 'pref-1', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' },
    // 3. GET /v1/orders/{id}
    { id: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3', status: 'processed', status_detail: 'accredited', total_amount: '109.70', total_paid_amount: '109.70', currency_id: 'BRL', external_reference: 'abc' },
    // 4. GET /v1/payments/{id}
    { id: 987, status: 'approved', status_detail: 'accredited', transaction_amount: 109.7, currency_id: 'BRL', external_reference: 'abc' },
    // 5. POST /v1/orders/{id}/refund
    { id: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3', status: 'refunded', transactions: { refunds: [{ id: 'REF01AAA' }] } },
    // 6. POST /v1/payments/{id}/refunds
    { id: 555, status: 'approved' },
    // 7. POST /v1/orders/{id}/cancel
    { id: 'ORD01XYZ', status: 'canceled' },
  ];
  const mp = new ClienteMercadoPagoHttp('TOKEN-DE-TESTE', async (url, init) => {
    chamadas.push({ url, init });
    return { ok: true, status: 200, json: async () => respostas.shift() };
  });

  // ---------------- Pix
  const antes = Date.now();
  const pix = await mp.criarPix({
    valorCentavos: 10970,
    referencia: 'abc',
    pagador: { email: 'bia@teste.com', nome: 'Bia de Souza Cliente', cpf: '529.982.247-25' },
    minutosParaPagar: 10, // menos que o mínimo do Mercado Pago: sobe para 30
    chaveIdempotencia: 'pedido-abc',
  });
  assert.equal(pix.id, 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3');
  assert.equal(pix.copiaECola, '000201...');
  assert.equal(pix.qrBase64, 'iVBOR');
  assert.equal(pix.linkPagamento, 'https://www.mercadopago.com.br/sandbox/payments/1/ticket');
  assert.ok(Date.parse(pix.expiraEm) - antes >= 30 * 60_000 - 1000, 'prazo mínimo de 30 minutos');
  const c1 = chamadas[0];
  assert.equal(c1.url, 'https://api.mercadopago.com/v1/orders');
  assert.equal(c1.init.method, 'POST');
  assert.equal(c1.init.headers.Authorization, 'Bearer TOKEN-DE-TESTE');
  assert.equal(c1.init.headers['X-Idempotency-Key'], 'pedido-abc');
  const corpo = JSON.parse(c1.init.body);
  assert.equal(corpo.type, 'online');
  assert.equal(corpo.processing_mode, 'automatic');
  assert.equal(corpo.total_amount, '109.70', 'valor em texto com duas casas');
  assert.equal(corpo.external_reference, 'abc');
  assert.deepEqual(corpo.transactions.payments, [{ amount: '109.70', payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: 'PT30M' }]);
  assert.deepEqual(corpo.payer, { email: 'bia@teste.com', first_name: 'Bia', last_name: 'de Souza Cliente', identification: { type: 'CPF', number: '52998224725' } });

  // ---------------- Cartão (Checkout Pro)
  const ck = await mp.criarCheckout({ valorCentavos: 10970, titulo: 'Pedido 1001', referencia: 'abc', emailPagador: 'bia@teste.com', expiraEm: new Date('2026-12-08T15:00:00Z') });
  assert.equal(ck.url, 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1');
  const corpoCk = JSON.parse(chamadas[1].init.body);
  assert.equal(chamadas[1].url, 'https://api.mercadopago.com/checkout/preferences');
  assert.equal(corpoCk.items[0].unit_price, 109.7);
  assert.equal(corpoCk.expiration_date_to, '2026-12-08T15:00:00.000+00:00');
  assert.equal(corpoCk.back_urls, undefined, 'sem URL de retorno configurada, não manda');

  // ---------------- Consulta
  assert.deepEqual(await mp.obterCobranca('order', 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3'), {
    id: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3', tipo: 'order', status: 'approved', statusOriginal: 'processed/accredited', valorCentavos: 10970, moeda: 'BRL', referencia: 'abc',
  });
  assert.equal(chamadas[2].url, 'https://api.mercadopago.com/v1/orders/ORD01JQ4S4KY8HWQ6NA5PXB65B3D3');
  assert.equal(chamadas[2].init.method, 'GET');
  assert.deepEqual(await mp.obterCobranca('payment', '987'), {
    id: '987', tipo: 'payment', status: 'approved', statusOriginal: 'approved/accredited', valorCentavos: 10970, moeda: 'BRL', referencia: 'abc',
  });
  assert.equal(chamadas[3].url, 'https://api.mercadopago.com/v1/payments/987');

  // ---------------- Estorno: cada tipo no seu endereço
  assert.deepEqual(await mp.estornar('ORD01JQ4S4KY8HWQ6NA5PXB65B3D3', 'estorno-abc'), { id: 'REF01AAA', status: 'refunded' });
  assert.equal(chamadas[4].url, 'https://api.mercadopago.com/v1/orders/ORD01JQ4S4KY8HWQ6NA5PXB65B3D3/refund');
  assert.equal(chamadas[4].init.body, undefined, 'reembolso total: corpo vazio');
  assert.equal(chamadas[4].init.headers['X-Idempotency-Key'], 'estorno-abc');
  await mp.estornar('987', 'estorno-def');
  assert.equal(chamadas[5].url, 'https://api.mercadopago.com/v1/payments/987/refunds');
  assert.equal(chamadas[5].init.headers['X-Idempotency-Key'], 'estorno-def');

  // ---------------- Cancelar Pix não pago
  await mp.cancelar('ORD01XYZ', 'cancelar-abc');
  assert.equal(chamadas[6].url, 'https://api.mercadopago.com/v1/orders/ORD01XYZ/cancel');
  assert.equal(chamadas[6].init.headers['X-Idempotency-Key'], 'cancelar-abc');

  // ---------------- Cliente de teste "Apro" vira APRO (o sandbox aprova o Pix sozinho)
  const mp2 = new ClienteMercadoPagoHttp('T', async (url, init) => {
    chamadas.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ id: 'ORD1', transactions: { payments: [{ payment_method: {} }] } }) };
  });
  await mp2.criarPix({ valorCentavos: 100, referencia: 'x', pagador: { email: 'a@b.com', nome: 'Apro Teste', cpf: '52998224725' }, minutosParaPagar: 60, chaveIdempotencia: 'k' });
  const corpo2 = JSON.parse(chamadas.at(-1)!.init.body);
  assert.equal(corpo2.payer.first_name, 'APRO');
  assert.equal(corpo2.transactions.payments[0].expiration_time, 'PT60M');

  const comErro = new ClienteMercadoPagoHttp('T', async () => ({ ok: false, status: 401, json: async () => ({ message: 'invalid token' }) }));
  await assert.rejects(() => comErro.obterCobranca('order', 'ORD1'), ErroMercadoPago);
});

test('cliente HTTP sem Access Token falha localmente sem chamar a rede', async () => {
  let chamadas = 0;
  const mp = new ClienteMercadoPagoHttp('', async () => {
    chamadas++;
    return { ok: true, status: 200, json: async () => ({}) };
  });
  await assert.rejects(
    () => mp.criarPix({
      valorCentavos: 1000, referencia: 'pedido-teste', pagador: { email: 'teste@example.invalid', nome: 'Teste', cpf: '52998224725' },
      minutosParaPagar: 30, chaveIdempotencia: 'idempotencia-teste',
    }),
    (erro: any) => erro instanceof ErroMercadoPago && erro.status === 503,
  );
  assert.equal(chamadas, 0);
});

test('o corpo de erro do provedor não é serializado nos registros da API', () => {
  const corpo = { message: 'detalhe privado do pagador' };
  const erro = new ErroMercadoPago(400, corpo);
  assert.equal(erro.corpo, corpo);
  assert.deepEqual(JSON.parse(JSON.stringify(erro)), { status: 400 });
  assert.doesNotMatch(erro.message, /detalhe privado/);
});

test('homologação: sem token não consulta o provedor, e credenciais não confirmadas impedem operações financeiras', async () => {
  const consultas: string[] = [];
  let perfil: unknown = { site_id: 'MLB', tags: ['normal'] };
  const buscar = async (url: string) => {
    consultas.push(url);
    return { ok: true, status: 200, json: async () => perfil };
  };
  const indisponivel = (e: unknown) => e instanceof ErroMercadoPago && e.status === 503;
  const vazio = ClienteMercadoPagoHttp.paraHomologacao('  ', buscar);
  await assert.rejects(vazio.obterCobranca('order', 'ORD1'), indisponivel);
  assert.equal(consultas.length, 0);

  const mp = ClienteMercadoPagoHttp.paraHomologacao('credencial-local-de-teste', buscar);
  await assert.rejects(mp.criarPix({
    valorCentavos: 1000, referencia: 'pedido', pagador: { nome: 'Apro Teste', email: 'teste@example.invalid', cpf: '52998224725' },
    minutosParaPagar: 30, chaveIdempotencia: 'pix',
  }), indisponivel);
  await assert.rejects(mp.criarCheckout({
    valorCentavos: 1000, referencia: 'pedido', titulo: 'Teste', emailPagador: 'teste@example.invalid', expiraEm: new Date(),
  }), indisponivel);
  await assert.rejects(mp.criarAssinatura({
    valorCentavos: 7990, referencia: 'mensalidade', plano: 'Essencial', emailPagador: 'teste@example.invalid', urlRetorno: 'https://example.invalid/',
  }), indisponivel);
  await assert.rejects(mp.estornar('ORD1', 'estorno'), indisponivel);
  perfil = { site_id: 'MLA', tags: ['test_user'] };
  await assert.rejects(mp.cancelar('123', 'cancelamento'), indisponivel);
  perfil = { site_id: 'MLB', tags: 'test_user' };
  await assert.rejects(mp.alterarStatusAssinatura('a', 'authorized'), indisponivel);
  perfil = null;
  await assert.rejects(mp.obterFaturaAssinatura('f'), indisponivel);
  assert.deepEqual(consultas, Array(7).fill('https://api.mercadopago.com/users/me'));
});

test('homologação: falha de identidade é sanitizada e só o sucesso é reutilizado por credencial', async () => {
  const consultas: string[] = [];
  const operacoes: string[] = [];
  const mp = ClienteMercadoPagoHttp.paraHomologacao('credencial-local-de-teste', async (url, init) => {
    if (url === 'https://api.mercadopago.com/users/me') {
      consultas.push(init.method);
      assert.equal(init.headers.Authorization, 'Bearer credencial-local-de-teste');
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal);
      if (consultas.length === 1) throw new Error('detalhes-privados');
      if (consultas.length === 2) return { ok: false, status: 401, json: async () => ({ message: 'detalhes-privados' }) };
      return { ok: true, status: 200, json: async () => ({ id: 123, site_id: 'MLB', tags: ['normal', 'test_user'] }) };
    }
    operacoes.push(url);
    if (url.includes('/chargebacks/')) assert.equal(init.headers['X-Caller-Id'], '123');
    return { ok: true, status: 200, json: async () => ({ id: 'ok' }) };
  });
  assert.deepEqual(consultas, [], 'a criação do cliente não depende de rede');
  for (let i = 0; i < 2; i++) {
    await assert.rejects(mp.estornar('123', 'estorno'), (erro: unknown) => {
      assert.ok(erro instanceof ErroMercadoPago && erro.status === 503);
      assert.doesNotMatch(JSON.stringify(erro), /detalhes-privados|credencial-local-de-teste/);
      return true;
    });
  }
  assert.deepEqual(operacoes, []);
  await Promise.all([mp.estornar('123', 'estorno'), mp.obterAssinatura('assinatura')]);
  await mp.obterContestacao('caso');
  assert.deepEqual(consultas, ['GET', 'GET', 'GET']);
  assert.deepEqual(operacoes.sort(), [
    'https://api.mercadopago.com/preapproval/assinatura',
    'https://api.mercadopago.com/v1/chargebacks/caso',
    'https://api.mercadopago.com/v1/payments/123/refunds',
  ]);
});

test('status da API Orders traduzidos conforme a tabela do Mercado Pago', () => {
  const casos: [string, string, string][] = [
    ['processed', 'accredited', 'approved'],
    ['processed', 'partially_refunded', 'approved'],
    ['action_required', 'waiting_transfer', 'pending'],
    ['created', 'created', 'pending'],
    ['processing', 'in_process', 'in_process'],
    ['canceled', 'canceled', 'cancelled'],
    ['canceled', 'expired', 'cancelled'],
    ['failed', 'expired', 'cancelled'],
    ['failed', 'failed', 'rejected'],
    ['refunded', 'refunded', 'refunded'],
    ['charged_back', 'settled', 'charged_back'],
  ];
  for (const [status, detalhe, esperado] of casos) assert.equal(statusDaOrder(status, detalhe), esperado, `${status}/${detalhe}`);
});

test('webhook: simulação do painel responde 200; Mercado Pago fora do ar responde 500 e o reenvio funciona', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp, config } = api;
  const assinado = (id: string, req: string) => ({ 'x-request-id': req, 'x-signature': gerarXSignature(id, req, config.mpWebhookSecret) });

  // Botão "Simular" do painel: id que não existe. Tem de responder 200 (senão o Mercado Pago fica reenviando).
  const sim = await chamar('POST', '/webhooks/mercadopago?data.id=123456&type=payment', undefined, { id: 777, type: 'payment', action: 'payment.updated', data: { id: '123456' } }, assinado('123456', 's1'));
  assert.equal(sim.status, 200);
  const [reg] = await banco.query('select resultado from notificacoes_mp where chave = $1', ['777']);
  assert.match(reg.resultado, /não existe no Mercado Pago/);
  // Outros assuntos (ex.: merchant_order) são ignorados.
  assert.equal((await chamar('POST', '/webhooks/mercadopago?data.id=1&type=merchant_order', undefined, { type: 'merchant_order', data: { id: '1' } }, assinado('1', 's2'))).json.resultado, 'ignorada');

  // Pedido Pix de verdade (no fictício) e o Mercado Pago fora do ar na hora do aviso.
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, CLIENTE)).json.token;
  const tokenLoja = (await chamar('POST', '/contas/lojista', undefined, LOJISTA)).json.token;
  const lojaId = (await chamar('GET', '/minha-loja', tokenLoja)).json.id;
  await banco.query(`update lojas set situacao = 'APROVADA', assinatura_status = 'ATIVA', ativada_em = now(), aberta = true where id = $1`, [lojaId]);
  const produto = (await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Caneca', precoCentavos: 3490 })).json;
  const pedido = (await chamar('POST', '/pedidos', tokenCliente, { lojaId, pagamento: 'PIX', endereco: ENDERECO, itens: [{ produtoId: produto.id, quantidade: 1 }] })).json;
  const orderId = (await banco.query('select mp_pagamento_id from pedidos where id = $1', [pedido.id]))[0].mp_pagamento_id;
  mp.mudarStatus(orderId, 'approved');

  const original = mp.obterCobranca.bind(mp);
  mp.obterCobranca = async () => {
    throw new ErroMercadoPago(503, { message: 'indisponível' });
  };
  const url = `/webhooks/mercadopago?data.id=${orderId}&type=order`;
  const corpo = { type: 'order', action: 'order.processed', date_created: '2026-12-09T10:00:00Z', data: { id: orderId } };
  assert.equal((await chamar('POST', url, undefined, corpo, assinado(orderId, 'a1'))).status, 500, 'erro do Mercado Pago: pede reenvio');
  assert.equal((await chamar('GET', `/pedidos/${pedido.id}`, tokenCliente)).json.status, 'AGUARDANDO_PAGAMENTO');

  mp.obterCobranca = original;
  const reenvio = await chamar('POST', url, undefined, corpo, assinado(orderId, 'a2'));
  assert.equal(reenvio.json.resultado, 'processada', 'o reenvio do mesmo evento é processado');
  assert.equal((await chamar('GET', `/pedidos/${pedido.id}`, tokenCliente)).json.status, 'PAGO');
  assert.equal((await chamar('GET', `/pedidos/${pedido.id}`, tokenCliente)).json.pagamento.pixCopiaECola.includes(orderId), true);
});
