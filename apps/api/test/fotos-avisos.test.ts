import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EnviadorPushExpo } from '../src/avisos/push';
import { ativarMensalidade, CLIENTE, ENDERECO, LOJISTA, subirApi } from './ajuda';

// Imagens mínimas: o servidor confere os primeiros bytes de cada formato.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7), Buffer.from([0xff, 0xd9])]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 1)]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(50, 2)]);
const b64 = (b: Buffer) => b.toString('base64');
const UUID = /^\/imagens\/[0-9a-f-]{36}$/;

type Api = Awaited<ReturnType<typeof subirApi>>;

/** Loja aprovada, com produto, pedido teste feito e aberta; mais um cliente. */
async function lojaAberta(api: Api) {
  const { chamar, banco } = api;
  const cli = await chamar('POST', '/contas/cliente', undefined, CLIENTE);
  const tokenCliente = cli.json.token;
  const loj = await chamar('POST', '/contas/lojista', undefined, LOJISTA);
  const tokenLoja = loj.json.token;
  await banco.query(`update usuarios set admin = true where email = $1`, [CLIENTE.email]);
  await chamar('POST', `/admin/lojas/${loj.json.usuario.loja.id}/decisao`, tokenCliente, { aprovar: true });
  const produto = (await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Boné', precoCentavos: 3990 })).json;
  const teste = (await chamar('POST', '/minha-loja/pedido-teste', tokenLoja)).json;
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    await chamar('POST', `/minha-loja/pedidos/${teste.id}/status`, tokenLoja, { para });
  }
  await ativarMensalidade(api, tokenLoja);
  const aberta = await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true });
  assert.equal(aberta.json.aberta, true, JSON.stringify(aberta.json));
  return { tokenCliente, tokenLoja, lojaId: aberta.json.id as string, produto };
}

test('fotos: só imagem de verdade, troca apaga a antiga, cada loja mexe só nas suas e a vitrine mostra', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const { tokenCliente, tokenLoja, lojaId, produto } = await lojaAberta(api);
  const urlFoto = `/minha-loja/produtos/${produto.id}/foto`;
  const imagensNoBanco = async () => (await banco.query('select count(*)::int as n from imagens'))[0].n as number;

  // ---------------- Recusas
  assert.equal((await chamar('PUT', urlFoto, undefined, { imagemBase64: b64(JPEG) })).status, 401, 'sem login');
  assert.equal((await chamar('PUT', urlFoto, tokenLoja, {})).status, 400, 'sem foto');
  assert.equal((await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: '***' })).status, 400, 'não é base64');
  assert.equal((await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: b64(Buffer.from('<script>alert(1)</script>')) })).status, 400, 'texto disfarçado');
  const gif = await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: b64(GIF) });
  assert.equal(gif.status, 400);
  assert.match(gif.json.erro, /JPG, PNG ou WebP/);
  const grande = Buffer.concat([JPEG.subarray(0, 4), Buffer.alloc(1_600_000)]);
  assert.match((await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: b64(grande) })).json.erro, /grande demais/);
  const enorme = await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: 'A'.repeat(3_200_000) });
  assert.equal(enorme.status, 413, 'corpo acima do limite');
  assert.equal(await imagensNoBanco(), 0, 'nada foi salvo');

  // ---------------- Envia, serve e troca
  const com = await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: b64(JPEG) });
  assert.equal(com.status, 200, JSON.stringify(com.json));
  assert.match(com.json.fotoUrl, UUID);
  const servida = await api.app.inject({ method: 'GET', url: com.json.fotoUrl });
  assert.equal(servida.statusCode, 200);
  assert.equal(servida.headers['content-type'], 'image/jpeg');
  assert.equal(servida.headers['x-content-type-options'], 'nosniff');
  assert.match(String(servida.headers['cache-control']), /immutable/);
  assert.ok(servida.rawPayload.equals(JPEG), 'devolve os mesmos bytes');

  const vitrine = (await chamar('GET', `/lojas/${lojaId}`)).json;
  assert.equal(vitrine.produtos[0].fotoUrl, com.json.fotoUrl, 'cliente vê a foto na loja');
  assert.equal((await chamar('GET', `/produtos/${produto.id}`)).json.produto.fotoUrl, com.json.fotoUrl);

  const trocada = await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: `data:image/png;base64,${b64(PNG)}` });
  assert.equal(trocada.status, 200);
  assert.notEqual(trocada.json.fotoUrl, com.json.fotoUrl, 'foto nova tem endereço novo (o celular não fica com a velha em cache)');
  assert.equal((await chamar('GET', com.json.fotoUrl)).status, 404, 'a antiga foi apagada');
  assert.equal((await api.app.inject({ method: 'GET', url: trocada.json.fotoUrl })).headers['content-type'], 'image/png');
  assert.equal(await imagensNoBanco(), 1);

  // ---------------- Isolamento
  const outra = await chamar('POST', '/contas/lojista', undefined, {
    ...LOJISTA, documento: '11.222.333/0001-81', chavePix: '11.222.333/0001-81', respCpf: '390.533.447-05', respEmail: 'outra@loja.com', nomeFantasia: 'Outra',
  });
  assert.equal((await chamar('PUT', urlFoto, outra.json.token, { imagemBase64: b64(JPEG) })).status, 404, 'outra loja não troca a foto');
  assert.equal((await chamar('DELETE', urlFoto, outra.json.token)).status, 404, 'outra loja não apaga a foto');
  assert.equal((await chamar('PUT', '/minha-loja/logo', tokenCliente, { imagemBase64: b64(JPEG) })).status, 403, 'cliente não tem loja');
  assert.equal(await imagensNoBanco(), 1);

  // ---------------- Logo e capa
  const logo = await chamar('PUT', '/minha-loja/logo', tokenLoja, { imagemBase64: b64(PNG) });
  assert.equal(logo.status, 200, JSON.stringify(logo.json));
  assert.match(logo.json.logoUrl, UUID);
  const capa = await chamar('PUT', '/minha-loja/capa', tokenLoja, { imagemBase64: b64(JPEG) });
  assert.match(capa.json.capaUrl, UUID);
  assert.equal(capa.json.logoUrl, logo.json.logoUrl, 'trocar a capa não mexe no logo');
  const naLista = (await chamar('GET', '/lojas')).json[0];
  assert.equal(naLista.logoUrl, logo.json.logoUrl);
  assert.equal(naLista.capaUrl, capa.json.capaUrl);
  assert.equal(await imagensNoBanco(), 3);

  const semCapa = await chamar('DELETE', '/minha-loja/capa', tokenLoja);
  assert.equal(semCapa.json.capaUrl, null);
  assert.equal(semCapa.json.logoUrl, logo.json.logoUrl);
  assert.equal(await imagensNoBanco(), 2);

  // ---------------- Remover foto e produto
  assert.equal((await chamar('DELETE', urlFoto, tokenLoja)).json.fotoUrl, null);
  assert.equal(await imagensNoBanco(), 1);
  await chamar('PUT', urlFoto, tokenLoja, { imagemBase64: b64(JPEG) });
  assert.equal((await chamar('DELETE', `/minha-loja/produtos/${produto.id}`, tokenLoja)).status, 204);
  assert.equal(await imagensNoBanco(), 1, 'apagar o produto apaga a foto dele (sobra só o logo)');

  assert.equal((await chamar('GET', '/imagens/nao-e-id')).status, 404);
  assert.equal((await chamar('GET', '/imagens/00000000-0000-4000-8000-000000000000')).status, 404);
});

test('aviso de pedido novo: alarme do app e notificação só quando o pagamento é aprovado', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, push } = api;
  const { tokenCliente, tokenLoja, lojaId, produto } = await lojaAberta(api);
  const aparelhos = async () => (await banco.query('select token from aparelhos_push order by token')).map((r) => r.token);

  assert.deepEqual((await chamar('GET', '/minha-loja/novos', tokenLoja)).json, { quantidade: 0, ultimoNumero: null }, 'pedido teste não conta');
  assert.equal((await chamar('GET', '/minha-loja/novos', tokenCliente)).status, 403);
  assert.equal((await chamar('GET', '/minha-loja/novos')).status, 401);

  // ---------------- Registro do celular
  assert.equal((await chamar('POST', '/aparelhos', tokenLoja, { token: 'qualquer coisa', plataforma: 'android' })).status, 400);
  assert.equal((await chamar('POST', '/aparelhos', tokenLoja, { token: 'ExponentPushToken[abc123]', plataforma: 'windows' })).status, 400);
  assert.equal((await chamar('POST', '/aparelhos', undefined, { token: 'ExponentPushToken[abc123]', plataforma: 'android' })).status, 401);
  assert.equal((await chamar('POST', '/aparelhos', tokenLoja, { token: 'ExponentPushToken[abc123]', plataforma: 'android' })).status, 204);
  assert.equal((await chamar('POST', '/aparelhos', tokenLoja, { token: 'ExponentPushToken[abc123]', plataforma: 'android' })).status, 204);
  assert.equal((await chamar('POST', '/aparelhos', tokenLoja, { token: 'ExponentPushToken[desinstalado]', plataforma: 'ios' })).status, 204);
  assert.deepEqual(await aparelhos(), ['ExponentPushToken[abc123]', 'ExponentPushToken[desinstalado]'], 'mesmo celular não duplica');
  push.tokensInvalidos.add('ExponentPushToken[desinstalado]');

  // ---------------- Pedido criado: ainda não pago, nada de alarme
  const pedido = await chamar('POST', '/pedidos', tokenCliente, { lojaId, pagamento: 'PIX', endereco: ENDERECO, itens: [{ produtoId: produto.id, quantidade: 2 }] });
  assert.equal(pedido.status, 201, JSON.stringify(pedido.json));
  assert.equal((await chamar('GET', '/minha-loja/novos', tokenLoja)).json.quantidade, 0);
  assert.equal(push.enviadas.length, 0);

  // ---------------- Pagamento aprovado (webhook assinado): alarme e notificação
  assert.equal((await chamar('POST', `/dev/pagar/${pedido.json.id}`, tokenCliente)).status, 200);
  assert.deepEqual((await chamar('GET', '/minha-loja/novos', tokenLoja)).json, { quantidade: 1, ultimoNumero: pedido.json.numero });
  assert.equal(push.enviadas.length, 2, 'um envio por celular da loja');
  const [msg] = push.enviadas;
  assert.equal(msg.title, `Novo pedido nº ${pedido.json.numero}`);
  assert.match(msg.body, /2× Boné/);
  assert.match(msg.body, /79,80/);
  assert.equal(msg.data?.tipo,'NOVO_PEDIDO');
  assert.equal(msg.data?.pedidoId,pedido.json.id);
  assert.ok(msg.data?.notificacaoId,'push guarda a referência à entrada no histórico do app');
  assert.equal(msg.channelId, 'pedidos');
  assert.equal(msg.sound, 'default');
  assert.ok(!JSON.stringify(push.enviadas).includes(ENDERECO.logradouro), 'notificação não leva endereço do cliente');
  assert.deepEqual(await aparelhos(), ['ExponentPushToken[abc123]'], 'celular que desinstalou o app é removido');

  // Mesmo pagamento avisado de novo pelo Mercado Pago: não repete a notificação.
  assert.equal((await chamar('POST', `/dev/pagar/${pedido.json.id}`, tokenCliente)).status, 200);
  assert.equal(push.enviadas.length, 2);

  // Loja aceita: sai da contagem do alarme.
  await chamar('POST', `/minha-loja/pedidos/${pedido.json.id}/status`, tokenLoja, { para: 'ACEITO' });
  assert.equal((await chamar('GET', '/minha-loja/novos', tokenLoja)).json.quantidade, 0);

  // ---------------- Falha no serviço de notificação não atrapalha o pagamento
  push.enviar = async () => {
    throw new Error('sem internet');
  };
  const segundo = await chamar('POST', '/pedidos', tokenCliente, { lojaId, pagamento: 'PIX', endereco: ENDERECO, itens: [{ produtoId: produto.id, quantidade: 1 }] });
  assert.equal((await chamar('POST', `/dev/pagar/${segundo.json.id}`, tokenCliente)).status, 200);
  assert.equal((await chamar('GET', `/pedidos/${segundo.json.id}`, tokenCliente)).json.status, 'PAGO');
  assert.equal((await chamar('GET', '/minha-loja/novos', tokenLoja)).json.quantidade, 1, 'o alarme do app continua valendo');

  // ---------------- Sair: o celular deixa de receber
  assert.equal((await chamar('DELETE', '/aparelhos', tokenCliente, { token: 'ExponentPushToken[abc123]' })).status, 204);
  assert.deepEqual(await aparelhos(), ['ExponentPushToken[abc123]'], 'outro usuário não remove o celular da loja');
  assert.equal((await chamar('DELETE', '/aparelhos', tokenLoja, { token: 'ExponentPushToken[abc123]' })).status, 204);
  assert.deepEqual(await aparelhos(), []);
});

test('envio pelo Expo: lotes de 100, erros por aparelho e token de acesso opcional', async () => {
  const chamadas: { url: string; headers: Record<string, string>; corpo: any[] }[] = [];
  const enviador = new EnviadorPushExpo('segredo', async (url, init) => {
    const corpo = JSON.parse(init.body);
    chamadas.push({ url, headers: init.headers, corpo });
    const data = corpo.map((m: any) =>
      m.to.endsWith('[x]') ? { status: 'error', message: 'não registrado', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'r' },
    );
    return { ok: true, status: 200, json: async () => ({ data }) };
  });
  const mensagens = Array.from({ length: 150 }, (_, i) => ({ to: i === 120 ? 'ExponentPushToken[x]' : `ExponentPushToken[t${i}]`, title: 'a', body: 'b' }));
  const r = await enviador.enviar(mensagens);
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[0].corpo.length, 100);
  assert.equal(chamadas[1].corpo.length, 50);
  assert.equal(chamadas[0].url, 'https://exp.host/--/api/v2/push/send');
  assert.equal(chamadas[0].headers.Authorization, 'Bearer segredo');
  assert.equal(r.filter((x) => x.ok).length, 149);
  assert.deepEqual(r[120], { token: 'ExponentPushToken[x]', ok: false, erro: 'DeviceNotRegistered' });

  const semToken = new EnviadorPushExpo('', async (_u, init) => {
    assert.equal(init.headers.Authorization, undefined);
    return { ok: false, status: 500, json: async () => ({}) };
  });
  assert.deepEqual(await semToken.enviar([{ to: 'ExponentPushToken[a]', title: 'a', body: 'b' }]), [{ token: 'ExponentPushToken[a]', ok: false, erro: 'HTTP 500' }]);
});
