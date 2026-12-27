import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOCUMENTOS } from '@ilook/shared';
import { CLIENTE, subirApi } from './ajuda';

test('conta web oferece a política e a exclusão sem criar sessão adicional', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { app, chamar } = api;
  const politica = await app.inject({method:'GET',url:'/privacidade'});
  assert.equal(politica.statusCode,200);
  assert.ok(politica.body.includes(DOCUMENTOS.PRIVACIDADE.versao));
  assert.match(politica.body,/href="\/excluir-conta"/);
  const pagina = await app.inject({method:'GET',url:'/excluir-conta'});
  assert.equal(pagina.statusCode,200);
  assert.equal(pagina.headers['cache-control'],'no-store');
  assert.match(pagina.body,/iLook Entregador/);
  assert.match(pagina.body,/method="post"/);
  assert.doesNotMatch(pagina.body,/<input[^>]* name=|localStorage|sessionStorage/);
  const nonce = pagina.body.match(/<script nonce="([^"]+)"/)?.[1];
  assert.ok(nonce && String(pagina.headers['content-security-policy']).includes("script-src 'nonce-"+nonce+"'"));
  assert.ok(!(await app.inject({method:'GET',url:'/excluir-conta'})).body.includes(nonce));
  const { email, senha } = CLIENTE;
  const conta = await chamar('POST','/contas/cliente',undefined,CLIENTE);
  assert.equal(conta.status,201);
  const enviar = (body: object, origem='same-origin') =>
    chamar('POST','/excluir-conta',undefined,{email,senha,...body},{'sec-fetch-site':origem});
  assert.equal((await enviar({})).status,400);
  assert.equal((await enviar({confirmar:'true'})).status,400);
  assert.equal((await enviar({confirmar:true},'cross-site')).status,403);
  assert.equal((await enviar({confirmar:true,senha:'errada123'})).status,401);
  assert.equal((await chamar('GET','/eu',conta.json.token)).status,200);
  assert.equal((await enviar({confirmar:true})).status,204);
  assert.equal((await chamar('GET','/eu',conta.json.token)).status,401);
  assert.equal((await chamar('POST','/sessoes',undefined,{email,senha})).status,401);
  assert.equal((await api.banco.query('select 1 from sessoes')).length,0);
});
