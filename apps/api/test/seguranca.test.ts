/**
 * ATAQUES AO ILOOK (feitos de propósito, numa cópia local, com o Mercado Pago fictício).
 * Cada teste é uma tentativa de invasão; o teste passa quando o ataque é barrado.
 * Se algum dia uma mudança reabrir uma brecha, o teste correspondente quebra.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { lerConfig } from '../src/config';
import { construirApp } from '../src/app';
import { conectarPGlite } from '../src/banco';
import { migrar } from '../src/banco/migrar';
import { ClienteMercadoPagoFicticio } from '../src/mercadopago/cliente';
import { CLIENTE, ENDERECO, LOJISTA, admin, cliente, cpf, entrar, lojaAberta, pedidoPago, subirApi } from './ajuda';

// ------------------------------------------------------------------ Login e contas

test('ataque: força bruta no login trocando o IP pelo cabeçalho X-Forwarded-For é barrada', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  await api.chamar('POST', '/contas/cliente', undefined, CLIENTE);
  let barrado = false;
  for (let i = 0; i < 15; i++) {
    const r = await api.app.inject({
      method: 'POST',
      url: '/sessoes',
      payload: { email: `x${i}@teste.com`, senha: 'errada123' },
      headers: { 'x-forwarded-for': `10.0.${i}.1` },
    });
    if (r.statusCode === 429) barrado = true;
  }
  assert.ok(barrado, 'o IP falso no cabeçalho não pode zerar o limite');
});

test('ataque: força bruta distribuída (muitos IPs) contra UMA conta trava a conta por um tempo', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  await api.chamar('POST', '/contas/cliente', undefined, CLIENTE);
  for (let i = 0; i < 10; i++) assert.equal((await entrar(api, CLIENTE.email, `errada${i}x`, `10.1.0.${i}`)).status, 401);
  const r = await entrar(api, CLIENTE.email, CLIENTE.senha, '10.1.1.1');
  assert.equal(r.status, 429, 'com 10 erros seguidos, nem a senha certa entra por 15 minutos');
  assert.match(r.json.erro, /tentativas/i);
  assert.equal((await entrar(api, 'outra@teste.com', 'qualquer1', '10.1.1.2')).status, 401, 'outras contas seguem normais');
});

test('ataque: cadastro em massa a partir do mesmo IP é limitado', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const codigos: number[] = [];
  for (let i = 0; i < 12; i++) {
    const r = await api.app.inject({ method: 'POST', url: '/contas/cliente', payload: cliente(i), remoteAddress: '10.2.0.1' });
    codigos.push(r.statusCode);
  }
  assert.ok(codigos.slice(0, 10).every((c) => c === 201), `primeiros 10 cadastros passam: ${codigos}`);
  assert.equal(codigos[11], 429, 'depois do limite, o mesmo IP espera');
});

test('ataque: senha enorme e campos com tipo trocado no login e no cadastro não derrubam o servidor', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const enorme = 'a1'.repeat(200_000);
  assert.equal((await api.chamar('POST', '/contas/cliente', undefined, { ...cliente(1), senha: enorme, confirmacao: enorme })).status, 400);
  assert.equal((await api.chamar('POST', '/sessoes', undefined, { email: CLIENTE.email, senha: enorme })).status, 400);
  for (const corpo of [{ email: { $ne: '' }, senha: 'x' }, { email: [CLIENTE.email], senha: ['a'] }, { email: "' or '1'='1", senha: "' or '1'='1" }, null, 'texto']) {
    const r = await api.chamar('POST', '/sessoes', undefined, corpo);
    assert.ok([400, 401, 415].includes(r.status), `login com ${JSON.stringify(corpo)} deu ${r.status}`);
  }
});

test('ataque: token falso, malformado, vencido ou de sessão encerrada não entra', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const conta = (await chamar('POST', '/contas/cliente', undefined, CLIENTE)).json;
  for (const falso of ['abc', 'a'.repeat(5000), "' or 1=1 --", `${conta.token}x`, conta.token.slice(0, -1)]) {
    assert.equal((await chamar('GET', '/eu', falso)).status, 401);
  }
  const semBearer = await api.app.inject({ method: 'GET', url: '/eu', headers: { authorization: conta.token } });
  assert.equal(semBearer.statusCode, 401);
  await banco.query(`update sessoes set expira_em = now() - interval '1 second'`);
  assert.equal((await chamar('GET', '/eu', conta.token)).status, 401, 'sessão vencida');
  const nova = (await entrar(api, CLIENTE.email, CLIENTE.senha)).json.token;
  assert.equal((await chamar('DELETE', '/sessoes', nova)).status, 204);
  assert.equal((await chamar('GET', '/eu', nova)).status, 401, 'depois de sair, o token morre');
});

test('a senha fica guardada com scrypt forte e a antiga é reforçada no próximo login', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  await chamar('POST', '/contas/cliente', undefined, CLIENTE);
  const [u] = await banco.query('select senha_hash from usuarios where email = $1', [CLIENTE.email]);
  assert.match(u.senha_hash, /^scrypt\$32768\$8\$1\$/);
  // Conta antiga (custo menor) é reforçada quando a pessoa entra.
  const { gerarHashSenhaComCusto } = await import('../src/seguranca');
  await banco.query('update usuarios set senha_hash = $2 where email = $1', [CLIENTE.email, await gerarHashSenhaComCusto(CLIENTE.senha, 16384)]);
  assert.equal((await entrar(api, CLIENTE.email, CLIENTE.senha)).status, 200);
  const [depois] = await banco.query('select senha_hash from usuarios where email = $1', [CLIENTE.email]);
  assert.match(depois.senha_hash, /^scrypt\$32768\$/);
});

// ------------------------------------------------------------------ Acesso aos dados dos outros

test('ataque: cliente não vê nem cancela pedido de outro; loja não mexe em pedido ou produto de outra; só admin no admin', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar } = api;
  const tokenAdmin = await admin(api);
  const lojaA = await lojaAberta(api, tokenAdmin);
  const lojaB = await lojaAberta(api, tokenAdmin, {
    ...LOJISTA,
    documento: '11.222.333/0001-81',
    chavePix: '11.222.333/0001-81',
    respCpf: cpf(50),
    respEmail: 'outra@loja.com',
    nomeFantasia: 'Loja B',
  });
  const ana = (await chamar('POST', '/contas/cliente', undefined, cliente(1))).json.token;
  const beto = (await chamar('POST', '/contas/cliente', undefined, cliente(2))).json.token;
  const pedido = await pedidoPago(api, ana, lojaA.lojaId, lojaA.produtoId);

  assert.equal((await chamar('GET', `/pedidos/${pedido.id}`, beto)).status, 404, 'Beto não vê o pedido da Ana');
  assert.equal((await chamar('POST', `/pedidos/${pedido.id}/cancelar`, beto)).status, 404, 'Beto não cancela o pedido da Ana');
  assert.ok(!(await chamar('GET', '/pedidos', beto)).json.some((p: any) => p.id === pedido.id));
  assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, lojaB.tokenLoja, { para: 'ACEITO' })).status, 404, 'loja B não aceita pedido da A');
  assert.ok(!(await chamar('GET', '/minha-loja/pedidos', lojaB.tokenLoja)).json.some((p: any) => p.id === pedido.id));
  assert.equal((await chamar('PATCH', `/minha-loja/produtos/${lojaA.produtoId}`, lojaB.tokenLoja, { precoCentavos: 1 })).status, 404);
  assert.equal((await chamar('DELETE', `/minha-loja/produtos/${lojaA.produtoId}`, lojaB.tokenLoja)).status, 404);
  assert.equal((await chamar('PUT', `/minha-loja/produtos/${lojaA.produtoId}/foto`, lojaB.tokenLoja, { imagemBase64: '/9j/4AAQ' })).status, 404);
  assert.equal((await chamar('GET', '/minha-loja', beto)).status, 403, 'cliente sem loja');
  for (const rota of ['/admin/lojas', '/admin/repasses', '/admin/estornos', '/admin/contestacoes', '/admin/lojas/pix-pendente']) {
    assert.equal((await chamar('GET', rota, beto)).status, 403, `${rota} só para admin`);
    assert.equal((await chamar('GET', rota, lojaA.tokenLoja)).status, 403, `${rota} só para admin`);
  }
  assert.equal((await chamar('POST', `/admin/lojas/${lojaB.lojaId}/decisao`, lojaA.tokenLoja, { aprovar: false })).status, 403);
  // As rotas de teste também respeitam o dono.
  assert.equal((await chamar('POST', `/dev/pagar/${pedido.id}`, beto)).status, 404, 'Beto não "paga" o pedido da Ana');
  assert.equal((await chamar('POST', `/dev/pagar/${pedido.id}`)).status, 401);
  assert.equal((await chamar('POST', `/dev/entregador/${pedido.id}`, lojaB.tokenLoja)).status, 404, 'loja B não finge ser entregador do pedido da A');
  assert.equal((await chamar('POST', `/dev/assinatura/${lojaA.lojaId}`, lojaB.tokenLoja)).status, 404);
});

test('ataque: mandar campos proibidos (admin, situação, mensalidade, dono) no corpo não muda nada', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const conta = (await chamar('POST', '/contas/cliente', undefined, { ...CLIENTE, admin: true, id: '00000000-0000-0000-0000-000000000000' })).json;
  assert.equal(conta.usuario.admin, false);
  assert.equal((await chamar('GET', '/admin/lojas', conta.token)).status, 403);
  const loj = (await chamar('POST', '/contas/lojista', undefined, { ...LOJISTA, situacao: 'APROVADA', ativada_em: '2020-01-01', ficticia: true })).json;
  const r = await chamar('PATCH', '/minha-loja', loj.token, {
    situacao: 'APROVADA', assinatura_status: 'ATIVA', assinaturaStatus: 'ATIVA', ativada_em: '2020-01-01', dono_id: conta.usuario.id, comissao_bps: 0, ficticia: true,
  });
  assert.equal(r.status, 200);
  const [l] = await banco.query('select situacao, assinatura_status, ativada_em, dono_id, ficticia from lojas where id = $1', [loj.usuario.loja.id]);
  assert.equal(l.situacao, 'EM_ANALISE');
  assert.notEqual(l.assinatura_status, 'ATIVA');
  assert.equal(l.ativada_em, null);
  assert.equal(l.dono_id, loj.usuario.id);
  assert.equal(l.ficticia, false);
});

test('ataque: poluição de protótipo pelo JSON é recusada', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const r = await api.app.inject({
    method: 'POST',
    url: '/contas/cliente',
    headers: { 'content-type': 'application/json' },
    payload: `{"__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}},"nome":"x"}`,
  });
  assert.equal(r.statusCode, 400);
  assert.equal(({} as any).admin, undefined);
});

// ------------------------------------------------------------------ Injeção e tipos trocados

test('ataque: injeção de SQL e tipos trocados na busca, nas listas e no pedido não quebram nada', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, app } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(3))).json.token;

  for (const url of [
    "/busca?q=' or 1=1 --",
    '/busca?q=%25%25%25',
    '/busca?q=a&q=b',
    '/busca?q[$ne]=x',
    '/lojas?categoria=Moda&categoria=Pet',
    "/lojas?categoria=' or 1=1 --",
    "/lojas/' or 1=1 --",
    '/produtos/..%2F..%2Fetc%2Fpasswd',
    '/imagens/1;drop table usuarios',
  ]) {
    const r = await app.inject({ method: 'GET', url });
    assert.ok(r.statusCode < 500, `${url} deu ${r.statusCode}`);
  }
  const admLista = await app.inject({ method: 'GET', url: "/admin/lojas?situacao=' or 1=1 --&situacao=APROVADA", headers: { authorization: `Bearer ${tokenAdmin}` } });
  assert.ok(admLista.statusCode < 500);

  const base = { lojaId: loja.lojaId, pagamento: 'PIX', endereco: ENDERECO };
  for (const itens of [
    [{ produtoId: loja.produtoId, quantidade: '1' }],
    [{ produtoId: loja.produtoId, quantidade: 1.5 }],
    [{ produtoId: loja.produtoId, quantidade: -3 }],
    [{ produtoId: loja.produtoId, quantidade: 1e9 }],
    [{ produtoId: [loja.produtoId], quantidade: 1 }],
    [{ produtoId: { $gt: '' }, quantidade: 1 }],
    [{ produtoId: `${loja.produtoId}' or '1'='1`, quantidade: 1 }],
    [{ produtoId: loja.produtoId, quantidade: 1, precoCentavos: 1 }],
    { produtoId: loja.produtoId, quantidade: 1 },
    Array.from({ length: 60 }, () => ({ produtoId: loja.produtoId, quantidade: 1 })),
  ]) {
    const r = await chamar('POST', '/pedidos', tokenCliente, { ...base, itens });
    if (r.status === 201) {
      assert.equal(r.json.subtotalCentavos, 3990, 'o preço vem do banco, nunca do aparelho');
    } else {
      assert.ok(r.status === 400, `itens ${JSON.stringify(itens).slice(0, 80)} deu ${r.status}`);
    }
  }
  for (const lojaId of ["' or 1=1 --", ['x'], { a: 1 }, null]) {
    assert.equal((await chamar('POST', '/pedidos', tokenCliente, { ...base, lojaId, itens: [{ produtoId: loja.produtoId, quantidade: 1 }] })).status, 400);
  }
  assert.equal((await chamar('POST', '/pedidos', tokenCliente, { ...base, pagamento: 'DINHEIRO', itens: [{ produtoId: loja.produtoId, quantidade: 1 }] })).status, 400);
});

test('ataque: corpo gigante é recusado sem derrubar o servidor', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const r = await api.app.inject({ method: 'POST', url: '/contas/cliente', headers: { 'content-type': 'application/json' }, payload: `{"nome":"${'a'.repeat(2_000_000)}"}` });
  assert.equal(r.statusCode, 413);
  assert.equal((await api.chamar('GET', '/saude')).status, 200);
});

// ------------------------------------------------------------------ Dinheiro

test('ataque: webhook forjado (sem assinatura, segredo errado, id trocado ou fora da URL) não marca pedido como pago', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(4))).json.token;
  const p = (await chamar('POST', '/pedidos', tokenCliente, { lojaId: loja.lojaId, pagamento: 'PIX', itens: [{ produtoId: loja.produtoId, quantidade: 1 }], endereco: ENDERECO })).json;
  const [{ mp_pagamento_id: cobranca }] = await banco.query('select mp_pagamento_id from pedidos where id = $1', [p.id]);
  mp.mudarStatus(cobranca, 'approved');
  const corpo = { type: 'order', action: 'order.updated', data: { id: cobranca } };
  const tentar = (url: string, headers: Record<string, string>, payload: unknown = corpo) =>
    api.app.inject({ method: 'POST', url, headers, payload: payload as any });

  assert.equal((await tentar(`/webhooks/mercadopago?data.id=${cobranca}&type=order`, {})).statusCode, 401, 'sem assinatura');
  assert.equal(
    (await tentar(`/webhooks/mercadopago?data.id=${cobranca}&type=order`, { 'x-request-id': 'r1', 'x-signature': gerarXSignature(cobranca, 'r1', 'segredo-errado') })).statusCode,
    401,
    'segredo errado',
  );
  // Assinatura válida para OUTRO id, com o id deste pedido no corpo: só o id assinado conta.
  await tentar(`/webhooks/mercadopago?data.id=outro&type=order`, { 'x-request-id': 'r2', 'x-signature': gerarXSignature('outro', 'r2', api.config.mpWebhookSecret) });
  // Assinatura feita sem id (id fora da URL) e o id só no corpo: recusado.
  const semId = `ts=1,v1=${(await import('../src/mercadopago/assinatura')).assinar('request-id:r3;ts:1;', api.config.mpWebhookSecret)}`;
  assert.equal((await tentar('/webhooks/mercadopago?type=order', { 'x-request-id': 'r3', 'x-signature': semId })).statusCode, 401, 'id só no corpo');
  assert.equal((await chamar('GET', `/pedidos/${p.id}`, tokenCliente)).json.status, 'AGUARDANDO_PAGAMENTO', 'nada disso pagou o pedido');
});

test('ataque: código de entrega por tentativa e erro trava depois de 5 erros', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar,banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  await banco.query('update lojas set lat=-20.1446,lng=-44.8912 where id=$1',[loja.lojaId]);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(5))).json.token;
  const pedido = await pedidoPago(api, tokenCliente, loja.lojaId, loja.produtoId);
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    await chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para });
  }
  for (let i = 0; i < 4; i++) assert.equal((await chamar('POST', `/dev/entregador/${pedido.id}`, loja.tokenLoja)).status, 200);
  const codigoEntrega=(await chamar('GET',`/pedidos/${pedido.id}`,tokenCliente)).json.codigoEntrega;
  const errado = codigoEntrega === '0000' ? '0001' : '0000';
  for (let i = 0; i < 5; i++) assert.equal((await chamar('POST', `/dev/entregador/${pedido.id}`, loja.tokenLoja, { codigo: errado })).status, 400);
  const certo = await chamar('POST', `/dev/entregador/${pedido.id}`, loja.tokenLoja, { codigo: codigoEntrega });
  assert.equal(certo.status, 429, 'depois de 5 erros, nem o código certo finaliza: precisa do suporte');
  assert.notEqual((await chamar('GET', `/pedidos/${pedido.id}`, tokenCliente)).json.status, 'ENTREGUE');
});

// ------------------------------------------------------------------ Fotos e cabeçalhos

test('ataque: página HTML ou SVG disfarçada de foto é recusada, e fotos saem com proteção contra execução', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64');
  for (const imagemBase64 of [html, svg, `data:image/svg+xml;base64,${svg}`, 'não é base64!!!']) {
    assert.equal((await chamar('PUT', '/minha-loja/logo', loja.tokenLoja, { imagemBase64 })).status, 400);
  }
  // JPEG "poliglota" (começa como JPEG e carrega HTML): aceito como foto, mas servido sem poder virar página.
  const poliglota = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('<html><script>alert(1)</script>')]).toString('base64');
  const r = await chamar('PUT', '/minha-loja/logo', loja.tokenLoja, { imagemBase64: poliglota });
  assert.equal(r.status, 200);
  const img = await api.app.inject({ method: 'GET', url: r.json.logoUrl });
  assert.equal(img.headers['content-type'], 'image/jpeg');
  assert.equal(img.headers['x-content-type-options'], 'nosniff');
  assert.match(String(img.headers['content-security-policy']), /default-src 'none'/);
  assert.match(String(img.headers['content-security-policy']), /sandbox/);
});

test('todas as respostas saem com cabeçalhos de segurança; dados de conta não ficam em cache', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const conta = (await api.chamar('POST', '/contas/cliente', undefined, CLIENTE)).json;
  const r = await api.app.inject({ method: 'GET', url: '/eu', headers: { authorization: `Bearer ${conta.token}` } });
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.equal(r.headers['referrer-policy'], 'no-referrer');
  assert.match(String(r.headers['content-security-policy']), /frame-ancestors 'none'/);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal(r.headers['x-powered-by'], undefined);
  assert.equal(r.headers.server, undefined);
});

test('produção: HSTS ligado, CORS só para os sites permitidos e sem rotas de teste', async (t) => {
  const banco = await conectarPGlite();
  const config = lerConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://exemplo',
    MERCADOPAGO_ACCESS_TOKEN: 'token-de-exemplo',
    MERCADOPAGO_WEBHOOK_SECRET: 'segredo-de-exemplo',
    URL_RETORNO_CHECKOUT: 'https://ilook.exemplo/pedido',
    URL_RETORNO_ASSINATURA: 'https://ilook.exemplo/loja',
    TAXA_PAGAMENTO_ONLINE_BPS: '0',
    ORIGENS_PERMITIDAS: 'https://ilook.exemplo',
    CHAVE_DADOS: Buffer.alloc(32, 7).toString('base64'),
  });
  const { prepararCofre } = await import('../src/cofre');
  prepararCofre(config);
  await migrar(banco);
  const mp = Object.assign(new ClienteMercadoPagoFicticio(), { ficticio: false });
  const app = await construirApp({ banco, mp, push: { enviar: async () => [] } as any, config });
  t.after(async () => (await app.close(), await banco.fechar()));
  const r = await app.inject({ method: 'GET', url: '/saude', headers: { origin: 'https://site-malicioso.exemplo' } });
  assert.match(String(r.headers['strict-transport-security']), /max-age=\d+/);
  assert.equal(r.headers['access-control-allow-origin'], undefined, 'site de fora não recebe permissão de CORS');
  const ok = await app.inject({ method: 'GET', url: '/saude', headers: { origin: 'https://ilook.exemplo' } });
  assert.equal(ok.headers['access-control-allow-origin'], 'https://ilook.exemplo');
  for (const url of ['/dev/pagar/x', '/dev/entregador/x', '/dev/assinatura/x']) {
    assert.equal((await app.inject({ method: 'POST', url })).statusCode, 404, `${url} não existe em produção`);
  }
  assert.equal((await app.inject({ method: 'GET', url: '/saude' })).json().mercadoPago, undefined, 'produção não conta detalhes internos');
});

// ------------------------------------------------------------------ Banco de dados

test('banco: CPF, celular, nascimento, documento, chave Pix e endereço de entrega ficam cifrados', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  await banco.query('update lojas set lat=-20.1446,lng=-44.8912 where id=$1',[loja.lojaId]);
  const conta = (await chamar('POST', '/contas/cliente', undefined, cliente(6))).json;
  const pedido = await pedidoPago(api, conta.token, loja.lojaId, loja.produtoId);

  const [u] = await banco.query('select * from usuarios where id = $1', [conta.usuario.id]);
  const cpfDigitos = cliente(6).cpf;
  for (const campo of ['cpf', 'celular', 'nascimento']) {
    assert.match(String(u[campo]), /^v1\./, `${campo} cifrado`);
  }
  assert.ok(!JSON.stringify(u).includes(cpfDigitos), 'o CPF não aparece em lugar nenhum da linha');
  assert.ok(!JSON.stringify(u).includes('99999'), 'o celular não aparece');
  const [l] = await banco.query('select documento, recebimento from lojas where id = $1', [loja.lojaId]);
  assert.match(l.documento, /^v1\./);
  assert.match(l.recebimento.chave, /^v1\./);
  assert.equal(l.recebimento.tipo, 'PIX', 'o tipo fica legível para as rotinas do banco');
  const [p] = await banco.query('select endereco from pedidos where id = $1', [pedido.id]);
  assert.ok(!JSON.stringify(p.endereco).includes('Goiás'), 'endereço do cliente cifrado');

  // Quem tem acesso continua vendo certo.
  assert.equal((await chamar('GET', `/pedidos/${pedido.id}`, conta.token)).json.endereco.logradouro, 'Rua Goiás');
  assert.match((await chamar('GET', '/eu', conta.token)).json.cpf, /^\*\*\*\.\d{3}\.\d{3}-\*\*$/);
  const minha = (await chamar('GET', '/minha-loja', loja.tokenLoja)).json;
  assert.equal(minha.recebimento.chave, LOJISTA.chavePix);
  assert.equal(minha.documento, '12ABC34501DE35');
  // CPF repetido continua barrado, mesmo cifrado.
  const repetido = await chamar('POST', '/contas/cliente', undefined, { ...cliente(6), email: 'outro@teste.com' });
  assert.equal(repetido.status, 409);
  assert.match(repetido.json.erro, /CPF/);
});

test('banco: dados antigos sem cifra são cifrados na migração, sem perder nada', async (t) => {
  const banco = await conectarPGlite();
  t.after(() => banco.fechar());
  const { prepararCofre, decifrar } = await import('../src/cofre');
  prepararCofre(lerConfig({ NODE_ENV: 'test' }));
  // Banco "antigo": aplica só as migrações até a 004 e grava dados em texto puro.
  const { readdir, readFile } = await import('node:fs/promises');
  const pasta = new URL('../src/banco/migracoes/', import.meta.url);
  await banco.executar('create table migracoes (nome text primary key, aplicada_em timestamptz not null default now())');
  for (const nome of (await readdir(pasta)).filter((a) => a.endsWith('.sql')).sort()) {
    if (nome >= '005') break;
    await banco.executar(await readFile(new URL(nome, pasta), 'utf8'));
    await banco.query('insert into migracoes (nome) values ($1)', [nome]);
  }
  const [u] = await banco.query(
    `insert into usuarios (nome, cpf, email, celular, nascimento, senha_hash) values ('Velho', '52998224725', 'velho@teste.com', '37999991234', '1990-01-01', 'x') returning id`,
  );
  await banco.query(
    `insert into lojas (dono_id, tipo_documento, documento, razao_social, nome_fantasia, categoria, telefone, endereco, plano, recebimento)
     values ($1, 'CNPJ', '11222333000181', 'R', 'L', 'Moda', '3732221234', '{}', 'ESSENCIAL', '{"tipo":"PIX","chave":"11222333000181","tipoChave":"CNPJ"}')`,
    [u.id],
  );
  await migrar(banco);
  await migrar(banco); // rodar de novo não cifra duas vezes
  const [depois] = await banco.query('select * from usuarios where id = $1', [u.id]);
  assert.equal(decifrar(depois.cpf), '52998224725');
  assert.equal(decifrar(depois.celular), '37999991234');
  assert.equal(decifrar(depois.nascimento), '1990-01-01');
  assert.ok(depois.cpf_indice);
  const [l] = await banco.query('select * from lojas where dono_id = $1', [u.id]);
  assert.equal(decifrar(l.documento), '11222333000181');
  assert.equal(decifrar(l.recebimento.chave), '11222333000181');
});

// ------------------------------------------------------------------ Rodada 2: ataques com pedidos ao mesmo tempo

test('ataque (rodada 2): 50 palpites do código de entrega AO MESMO TEMPO não furam a trava de 5', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  await banco.query('update lojas set lat=-20.1446,lng=-44.8912 where id=$1',[loja.lojaId]);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(7))).json.token;
  const pedido = await pedidoPago(api, tokenCliente, loja.lojaId, loja.produtoId);
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    await chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para });
  }
  for (let i = 0; i < 4; i++) await chamar('POST', `/dev/entregador/${pedido.id}`, loja.tokenLoja);
  // 49 palpites errados e o certo no meio, todos de uma vez.
  const codigoEntrega=(await chamar('GET',`/pedidos/${pedido.id}`,tokenCliente)).json.codigoEntrega;
  const palpites = Array.from({ length: 50 }, (_, i) => (i === 30 ? codigoEntrega : String((Number(codigoEntrega) + i + 1) % 10000).padStart(4, '0')));
  const respostas = await Promise.all(palpites.map((codigo) => chamar('POST', `/dev/entregador/${pedido.id}`, loja.tokenLoja, { codigo })));
  const [p] = await banco.query('select status, tentativas_codigo from pedidos where id = $1', [pedido.id]);
  assert.ok(p.tentativas_codigo <= 5, `no máximo 5 palpites conferidos (foram ${p.tentativas_codigo})`);
  assert.ok(respostas.filter((r) => r.status === 429).length >= 44, 'o resto bate na trava');
  assert.ok(respostas.filter((r) => r.status === 200).length <= 1);
});

test('ataque (rodada 2): o mesmo aviso de pagamento chegando várias vezes ao mesmo tempo é processado uma vez só', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(8))).json.token;
  const p = (await chamar('POST', '/pedidos', tokenCliente, { lojaId: loja.lojaId, pagamento: 'PIX', itens: [{ produtoId: loja.produtoId, quantidade: 1 }], endereco: ENDERECO })).json;
  const [{ mp_pagamento_id: cobranca }] = await banco.query('select mp_pagamento_id from pedidos where id = $1', [p.id]);
  mp.mudarStatus(cobranca, 'approved');
  const aviso = () =>
    api.app.inject({
      method: 'POST',
      url: `/webhooks/mercadopago?data.id=${cobranca}&type=order`,
      headers: { 'x-request-id': 'mesmo', 'x-signature': gerarXSignature(cobranca, 'mesmo', api.config.mpWebhookSecret) },
      payload: { type: 'order', action: 'order.processed', date_created: '2026-12-10T10:00:00Z', data: { id: cobranca } },
    });
  const rs = await Promise.all(Array.from({ length: 10 }, aviso));
  assert.ok(rs.every((r) => r.statusCode === 200), rs.map((r) => r.statusCode).join(','));
  const historico = await banco.query(`select * from historico_pedido where pedido_id = $1 and para = 'PAGO'`, [p.id]);
  assert.equal(historico.length, 1, 'PAGO registrado uma vez só');
});

test('ataque (rodada 2): loja tenta aceitar e recusar o mesmo pedido ao mesmo tempo (estorno e repasse não duplicam)', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(9))).json.token;
  const pedido = await pedidoPago(api, tokenCliente, loja.lojaId, loja.produtoId);
  const rs = await Promise.all([
    chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para: 'RECUSADO' }),
    chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para: 'ACEITO' }),
    chamar('POST', `/pedidos/${pedido.id}/cancelar`, tokenCliente),
    chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para: 'RECUSADO' }),
  ]);
  assert.equal(rs.filter((r) => r.status === 200).length, 1, 'só uma mudança vence');
  const estornos = await banco.query('select * from estornos where pedido_id = $1', [pedido.id]);
  assert.ok(estornos.length <= 1);
});

test('ataque (rodada 2): JSON muito aninhado, textos gigantes e preços absurdos no produto', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, app } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const fundo = '['.repeat(100_000) + ']'.repeat(100_000);
  const r = await app.inject({ method: 'POST', url: '/sessoes', headers: { 'content-type': 'application/json' }, payload: fundo });
  assert.ok(r.statusCode >= 400 && r.statusCode < 500, `JSON aninhado deu ${r.statusCode}`);
  for (const precoCentavos of [-1, 0, 1e12, 'abc', 1.5, null, { $gt: 0 }]) {
    assert.equal((await chamar('POST', '/minha-loja/produtos', loja.tokenLoja, { nome: 'Produto X', precoCentavos })).status, 400, `preço ${JSON.stringify(precoCentavos)}`);
  }
  assert.equal((await chamar('POST', '/minha-loja/produtos', loja.tokenLoja, { nome: 'x'.repeat(5000), precoCentavos: 100 })).status, 400);
  const longo = await chamar('POST', '/minha-loja/produtos', loja.tokenLoja, { nome: 'Produto Y', precoCentavos: 100, descricao: 'd'.repeat(50_000) });
  assert.ok(longo.status === 400 || (longo.status === 201 && longo.json.descricao.length <= 1000), 'descrição gigante não entra inteira');
  const variacoes = await chamar('POST', '/minha-loja/produtos', loja.tokenLoja, { nome: 'Produto Z', precoCentavos: 100, variacoes: Array.from({ length: 500 }, (_, i) => `V${i}`) });
  assert.ok(variacoes.status === 400 || variacoes.json.variacoes.length <= 30, 'não aceita centenas de variações');
  assert.equal((await chamar('GET', '/saude')).status, 200);
});
