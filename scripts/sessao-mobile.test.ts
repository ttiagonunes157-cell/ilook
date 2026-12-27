import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../apps/ilook/src/api/index';

test('cliente Expo • revogação, falha de rede, GPS em background e troca de conta', async t => {
  const original=globalThis.fetch;
  let revogacoes=0;
  const remover=api.aoPerderSessao(async()=>{revogacoes++;});
  t.after(()=>{globalThis.fetch=original;api.definirToken(null);remover();});
  const vistos: (string|null)[]=[];
  let responder!: (r:Response)=>void;
  const aguarda=new Promise<Response>(ok=>{responder=ok;});
  let modo='esperar';
  globalThis.fetch=async (_url,init)=>{
    vistos.push(new Headers(init?.headers).get('Authorization'));
    if(modo==='esperar')return aguarda;
    if(modo==='offline')throw new Error('sem rede');
    return Response.json({},{status:modo==='valido'?200:401});
  };
  api.definirToken('anterior');
  const antiga=api.eu();
  api.definirToken('atual');
  responder(Response.json({},{status:401}));
  await assert.rejects(antiga,{status:401});
  modo='offline';
  await assert.rejects(api.eu(),{status:0});
  modo='recusado';
  await assert.rejects(api.enviarPosicaoEmSegundoPlano('anterior',0,0),{status:401});
  await assert.rejects(api.entrar('teste@example.invalid','senha-invalida'),{status:401});
  assert.equal(revogacoes,0);
  assert.deepEqual(vistos,['Bearer anterior','Bearer atual','Bearer anterior','Bearer atual']);
  await Promise.all([assert.rejects(api.eu(),{status:401}),assert.rejects(api.eu(),{status:401})]);
  assert.equal(revogacoes,1);
  modo='valido';
  await api.eu();
  assert.equal(vistos.at(-1),null);
});
