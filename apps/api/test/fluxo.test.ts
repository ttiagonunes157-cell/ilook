import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { ativarMensalidade, CLIENTE, ENDERECO, LOJISTA, subirApi } from './ajuda';

test('fluxo completo: cadastro, pedido teste, pedido pago pelo webhook, entrega e repasse', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp, config } = api;

  // ---------------- Contas
  assert.equal((await chamar('GET', '/saude')).json.mercadoPago, 'FICTICIO');

  const ruim = await chamar('POST', '/contas/cliente', undefined, { ...CLIENTE, cpf: '529.982.247-24' });
  assert.equal(ruim.status, 400);
  assert.ok(ruim.json.campos.cpf, 'CPF inválido é recusado pelo servidor');

  const cli = await chamar('POST', '/contas/cliente', undefined, CLIENTE);
  assert.equal(cli.status, 201);
  assert.equal(cli.json.usuario.cpf, '***.982.247-**', 'CPF não volta inteiro');
  const tokenCliente = cli.json.token;
  assert.equal((await chamar('POST', '/contas/cliente', undefined, { ...CLIENTE, cpf: '390.533.447-05' })).status, 409, 'e-mail repetido');

  assert.equal((await chamar('POST', '/sessoes', undefined, { email: CLIENTE.email, senha: 'errada123' })).status, 401);
  assert.equal((await chamar('POST', '/sessoes', undefined, { email: 'BIA@teste.com', senha: CLIENTE.senha })).status, 200);

  const loj = await chamar('POST', '/contas/lojista', undefined, LOJISTA);
  assert.equal(loj.status, 201, JSON.stringify(loj.json));
  assert.equal(loj.json.usuario.loja.situacao, 'EM_ANALISE');
  const tokenLoja = loj.json.token;
  assert.equal((await chamar('GET', '/lojas')).json.length, 0, 'loja em análise não aparece');

  // ---------------- Antes da aprovação
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).status, 409);
  assert.equal((await chamar('POST', '/minha-loja/pedido-teste', tokenLoja)).status, 409);
  assert.equal((await chamar('GET', '/minha-loja', tokenCliente)).status, 403, 'cliente não tem loja');

  // ---------------- Admin aprova
  await banco.query(`update usuarios set admin = true where email = 'bia@teste.com'`);
  assert.equal((await chamar('GET', '/admin/lojas?situacao=EM_ANALISE', tokenLoja)).status, 403);
  const analise = await chamar('GET', '/admin/lojas?situacao=EM_ANALISE', tokenCliente);
  assert.equal(analise.json.length, 1);
  assert.equal((await chamar('POST', `/admin/lojas/${analise.json[0].id}/decisao`, tokenCliente, { aprovar: true })).json.situacao, 'APROVADA');

  // ---------------- Pedido teste (vídeo do iFood)
  const semEstoque = await chamar('POST', '/minha-loja/pedido-teste', tokenLoja);
  assert.equal(semEstoque.status, 409);
  assert.match(semEstoque.json.erro, /estoque/);
  const camiseta = await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Camiseta', descricao: 'Algodão', precoCentavos: 4990, variacoes: ['P', 'M'] });
  assert.equal(camiseta.status, 201);
  const bone = (await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Boné', precoCentavos: '39,90' })).json;
  assert.equal(bone.precoCentavos, 3990, 'preço em texto também é aceito');

  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).status, 409, 'sem pedido teste não abre');
  const teste = await chamar('POST', '/minha-loja/pedido-teste', tokenLoja);
  assert.equal(teste.status, 201);
  assert.equal(teste.json.teste, true);
  assert.equal(teste.json.status, 'PAGO');
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO']) {
    assert.equal((await chamar('POST', `/minha-loja/pedidos/${teste.json.id}/status`, tokenLoja, { para })).json.status, para);
  }
  const despachado = await chamar('POST', `/minha-loja/pedidos/${teste.json.id}/status`, tokenLoja, { para: 'BUSCANDO_ENTREGADOR' });
  assert.equal(despachado.json.status, 'ENTREGUE', 'pedido teste termina ao despachar');
  assert.equal((await chamar('GET', '/minha-loja', tokenLoja)).json.ativada, true);
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).status, 409, 'sem mensalidade ativa não abre');
  await ativarMensalidade(api, tokenLoja);
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).json.aberta, true);

  const vitrine = await chamar('GET', '/lojas');
  assert.equal(vitrine.json.length, 1);
  const lojaId = vitrine.json[0].id;
  const [cidadeOperacional]=await banco.query<{municipio_ibge:string}>('select municipio_ibge from lojas where id=$1',[lojaId]);
  const horarios=Object.fromEntries(['seg','ter','qua','qui','sex','sab','dom'].map((d)=>[d,{abre:'00:00',fecha:'00:00'}]));
  await banco.query('update lojas set lat=-20.1446,lng=-44.8912 where id=$1',[lojaId]);
  await banco.query(`insert into operacao_cidades
    (municipio_ibge,ativo,centro_lat,centro_lng,raio_cobertura_km,modalidades,max_entregadores,max_pedidos_abertos,horarios,revisao_juridica_externa,responsavel_revisao)
    values ($1,true,-20.15,-44.89,100,array['BICICLETA','MOTO','CARRO'],100,1000,$2::jsonb,true,'Responsável jurídico de teste')`,
    [cidadeOperacional.municipio_ibge,JSON.stringify(horarios)]);
  assert.equal((await chamar('GET', `/lojas/${lojaId}`)).json.produtos.length, 2);
  assert.equal((await chamar('GET', '/busca?q=camis')).json.produtos.length, 1);

  // ---------------- Pedido do cliente
  const semOpcao = await chamar('POST', '/pedidos', tokenCliente, {
    lojaId, pagamento: 'PIX', endereco: ENDERECO, itens: [{ produtoId: camiseta.json.id, quantidade: 1 }],
  });
  assert.equal(semOpcao.status, 400, 'produto com opções exige a opção');

  const pedido = await chamar('POST', '/pedidos', tokenCliente, {
    lojaId,
    pagamento: 'PIX',
    endereco: ENDERECO,
    itens: [
      { produtoId: camiseta.json.id, quantidade: 2, variacao: 'M', precoCentavos: 1 },
      { produtoId: bone.id, quantidade: 1 },
    ],
  });
  assert.equal(pedido.status, 201, JSON.stringify(pedido.json));
  assert.equal(pedido.json.subtotalCentavos, 2 * 4990 + 3990, 'preço vem do banco, não do aparelho');
  assert.equal(pedido.json.totalCentavos, 2 * 4990 + 3990 + 600);
  assert.equal(pedido.json.status, 'AGUARDANDO_PAGAMENTO');
  assert.match(pedido.json.pagamento.pixCopiaECola, /FICTICIO/);
  assert.match(pedido.json.codigoEntrega, /^\d{4}$/);
  const pedidoId = pedido.json.id;

  assert.equal((await chamar('GET', '/minha-loja/pedidos', tokenLoja)).json.filter((p: any) => !p.teste).length, 0, 'loja não vê pedido não pago');

  // ---------------- Webhook
  // Pix é uma "order" do Mercado Pago (id ORD…): a notificação chega como type=order, sem "id" no corpo.
  const orderId = (await banco.query('select mp_pagamento_id from pedidos where id = $1', [pedidoId]))[0].mp_pagamento_id;
  assert.match(orderId, /^ORD/);
  const url = `/webhooks/mercadopago?data.id=${orderId}&type=order`;
  const evento = (action: string, quando: string) => ({ type: 'order', action, date_created: quando, data: { id: orderId } });
  const falso = await chamar('POST', url, undefined, evento('order.processed', 't1'), { 'x-request-id': 'r1', 'x-signature': 'ts=1,v1=' + 'a'.repeat(64) });
  assert.equal(falso.status, 401, 'assinatura falsa é recusada');

  const assinado = (req: string) => ({ 'x-request-id': req, 'x-signature': gerarXSignature(orderId, req, config.mpWebhookSecret) });
  const pendente = await chamar('POST', url, undefined, evento('order.action_required', 't2'), assinado('r2'));
  assert.equal(pendente.status, 200);
  assert.equal((await chamar('GET', `/pedidos/${pedidoId}`, tokenCliente)).json.status, 'AGUARDANDO_PAGAMENTO', 'pendente não libera');

  mp.mudarStatus(orderId, 'approved');
  assert.equal((await chamar('POST', url, undefined, evento('order.processed', 't3'), assinado('r3'))).json.resultado, 'processada');
  assert.equal((await chamar('POST', url, undefined, evento('order.processed', 't3'), assinado('r3b'))).json.resultado, 'duplicada', 'reenvio do mesmo evento');
  assert.equal((await chamar('GET', `/pedidos/${pedidoId}`, tokenCliente)).json.status, 'PAGO');

  const daLoja = (await chamar('GET', '/minha-loja/pedidos', tokenLoja)).json.find((p: any) => p.id === pedidoId);
  assert.equal(daLoja.status, 'PAGO');
  assert.equal(daLoja.codigoEntrega, undefined, 'a loja não vê o código de entrega');
  assert.equal(daLoja.clienteNome, 'Bia', 'a loja vê só o primeiro nome');

  // ---------------- Isolamento entre lojas e entre clientes
  const outra = await chamar('POST', '/contas/lojista', undefined, {
    ...LOJISTA, documento: '11.222.333/0001-81', chavePix: '11.222.333/0001-81', respCpf: '390.533.447-05', respEmail: 'outra@loja.com', nomeFantasia: 'Outra',
  });
  assert.equal(outra.status, 201, JSON.stringify(outra.json));
  assert.equal((await chamar('GET', '/minha-loja/pedidos', outra.json.token)).json.length, 0, 'outra loja não vê o pedido');
  assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedidoId}/status`, outra.json.token, { para: 'ACEITO' })).status, 404);
  assert.equal((await chamar('GET', `/pedidos/${pedidoId}`, outra.json.token)).status, 404, 'outro usuário não vê o pedido');
  assert.equal((await chamar('PATCH', `/minha-loja/produtos/${camiseta.json.id}`, outra.json.token, { precoCentavos: 1 })).status, 404);

  // ---------------- Loja prepara, entregador (simulado) entrega com o código, repasse é criado
  assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedidoId}/status`, tokenLoja, { para: 'EM_PREPARO' })).status, 409, 'não pula etapa');
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedidoId}/status`, tokenLoja, { para })).json.status, para);
  }
  assert.equal((await chamar('POST', `/pedidos/${pedidoId}/cancelar`, tokenCliente)).status, 409, 'cliente não cancela depois que a loja aceitou');
  for (let i = 0; i < 4; i++) assert.equal((await chamar('POST', `/dev/entregador/${pedidoId}`, tokenLoja)).status, 200);
  assert.equal((await chamar('POST', `/dev/entregador/${pedidoId}`, tokenLoja, { codigo: '99999' })).status, 400, 'código errado');
  const codigo = (await chamar('GET', `/pedidos/${pedidoId}`, tokenCliente)).json.codigoEntrega;
  assert.equal((await chamar('POST', `/dev/entregador/${pedidoId}`, tokenLoja, { codigo })).json.status, 'ENTREGUE');

  const fin = (await chamar('GET', '/minha-loja/financeiro', tokenLoja)).json;
  const comissao = Math.round((2 * 4990 + 3990) * 0.05);
  assert.equal(fin.aReceberCentavos, 2 * 4990 + 3990 - comissao, 'loja recebe o subtotal menos 5% de comissão');
  assert.equal(fin.emGarantiaCentavos, 0);
  assert.equal(fin.repasses.length, 1);

  const repasses = (await chamar('GET', '/admin/repasses', tokenCliente)).json;
  assert.equal(repasses.length, 1);
  assert.equal((await chamar('POST', `/admin/repasses/${repasses[0].id}/pago`, tokenCliente, { comprovante: 'E123456789PIX' })).status, 204);
  assert.equal((await chamar('GET', '/minha-loja/financeiro', tokenLoja)).json.recebidoCentavos, fin.aReceberCentavos);
});

test('cancelamentos devolvem o dinheiro e Pix pago depois de expirar é estornado', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;

  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, CLIENTE)).json.token;
  const tokenLoja = (await chamar('POST', '/contas/lojista', undefined, LOJISTA)).json.token;
  const lojaId = (await chamar('GET', '/minha-loja', tokenLoja)).json.id;
  await banco.query(`update lojas set situacao = 'APROVADA', assinatura_status = 'ATIVA', ativada_em = now(), aberta = true where id = $1`, [lojaId]);
  const produto = (await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Caneca', precoCentavos: 3490 })).json;
  const novoPedido = async () =>
    (await chamar('POST', '/pedidos', tokenCliente, { lojaId, pagamento: 'PIX', endereco: ENDERECO, itens: [{ produtoId: produto.id, quantidade: 1 }] })).json;

  // Loja recusa um pedido pago: estorno automático.
  const p1 = await novoPedido();
  assert.equal((await chamar('POST', `/dev/pagar/${p1.id}`, tokenCliente)).status, 200);
  assert.equal((await chamar('POST', `/minha-loja/pedidos/${p1.id}/status`, tokenLoja, { para: 'RECUSADO' })).json.status, 'RECUSADO');
  const [e1] = await banco.query('select * from estornos where pedido_id = $1', [p1.id]);
  assert.equal(e1.status, 'FEITO');
  const pg1 = (await banco.query('select mp_pagamento_id from pedidos where id = $1', [p1.id]))[0].mp_pagamento_id;
  assert.equal((await mp.obterCobranca('order', pg1)).status, 'refunded');

  // Cliente cancela antes de pagar: nada a estornar, e o Pix é cancelado no Mercado Pago (não dá mais para pagar).
  const p2 = await novoPedido();
  assert.equal((await chamar('POST', `/pedidos/${p2.id}/cancelar`, tokenCliente)).json.status, 'CANCELADO');
  assert.equal((await banco.query('select * from estornos where pedido_id = $1', [p2.id])).length, 0);
  const pg2 = (await banco.query('select mp_pagamento_id from pedidos where id = $1', [p2.id]))[0].mp_pagamento_id;
  assert.deepEqual(mp.canceladas, [pg2]);

  // Pix expira (cancelled) e depois aparece pago: o pedido fica cancelado e o dinheiro volta.
  const p3 = await novoPedido();
  assert.equal((await chamar('POST', `/dev/pagar/${p3.id}`, tokenCliente, { status: 'cancelled' })).status, 200);
  assert.equal((await chamar('GET', `/pedidos/${p3.id}`, tokenCliente)).json.status, 'CANCELADO');
  await chamar('POST', `/dev/pagar/${p3.id}`, tokenCliente, { status: 'approved' });
  assert.equal((await chamar('GET', `/pedidos/${p3.id}`, tokenCliente)).json.status, 'CANCELADO');
  assert.equal((await banco.query('select status from estornos where pedido_id = $1', [p3.id]))[0].status, 'FEITO');

  // Loja fechada não recebe pedido.
  await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: false });
  assert.equal((await chamar('POST', '/pedidos', tokenCliente, { lojaId, pagamento: 'PIX', endereco: ENDERECO, itens: [{ produtoId: produto.id, quantidade: 1 }] })).status, 409);
});

test('lojista pelo app quando já é cliente, e loja no CPF', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar } = api;
  const token = (await chamar('POST', '/contas/cliente', undefined, CLIENTE)).json.token;
  const outroCpf = await chamar('POST', '/contas/lojista', token, { ...LOJISTA, tipoDocumento: 'CPF', documento: '390.533.447-05', razaoSocial: 'Bia Cliente', chavePix: '390.533.447-05' });
  assert.equal(outroCpf.status, 400, 'loja no CPF precisa ser o CPF da conta');
  const ok = await chamar('POST', '/contas/lojista', token, { ...LOJISTA, tipoDocumento: 'CPF', documento: CLIENTE.cpf, razaoSocial: 'Bia Cliente', chavePix: CLIENTE.cpf });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  assert.equal(ok.json.token, null, 'continua na mesma sessão');
  assert.equal((await chamar('GET', '/eu', token)).json.loja.nomeFantasia, 'Moda da Lia');
  assert.equal((await chamar('POST', '/contas/lojista', token, { ...LOJISTA, tipoDocumento: 'CPF', documento: CLIENTE.cpf, razaoSocial: 'Bia Cliente', chavePix: CLIENTE.cpf })).status, 409);
});
