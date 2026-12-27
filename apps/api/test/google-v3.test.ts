import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliente, entrar, subirApi, admin } from './ajuda';
import { hashToken } from '../src/seguranca';

const aud='100-local.apps.googleusercontent.com';
async function iniciar(){
  const dados=cliente(780);
  let extras:Record<string,unknown>={};
  const api=await subirApi({googleTeste:async nonce=>({
    nonce,iss:'https://accounts.google.com',aud,sub:'identidade-local',email:dados.email,email_verified:true,
    exp:Math.floor(Date.now()/1000)+120,iat:Math.floor(Date.now()/1000),...extras,
  })});
  api.config.googleClienteWeb=aud;
  const {token}=(await api.chamar('POST','/contas/cliente',undefined,dados)).json;
  const desafiar=async(finalidade:string,t?:string)=>{
    const d=await api.chamar('POST','/google/desafio',t,{finalidade});
    assert.equal(d.status,200);
    return {finalidade,nonce:d.json.nonce,idToken:d.json.nonce};
  };
  const enviar=(body:object,t?:string)=>api.chamar('POST','/google/confirmar',t,body);
  return {api,token,dados,desafiar,enviar,alterar:(x:Record<string,unknown>)=>{extras=x;}};
}

test('Google simulado • senha, sessão, uso único, recuperação, expiração, exclusão',async t=>{
  const {api,token,dados,desafiar,enviar}=await iniciar();
  t.after(api.fechar);
  const segundo=(await entrar(api,dados.email,dados.senha)).json.token;
  const eu=async (s:string)=>(await api.chamar('GET','/eu',s)).status;
  assert.equal((await enviar(await desafiar('entrar'))).status,403);
  assert.equal((await enviar({...await desafiar('vincular',token),senha:'errada'},token)).status,403);
  const a={...await desafiar('vincular',token),senha:dados.senha};
  assert.equal((await enviar(a,segundo)).status,403);
  assert.equal((await enviar(a,token)).status,200);
  assert.equal((await enviar(a,token)).status,403);
  const login=await desafiar('entrar');
  const rs=await Promise.all([enviar(login),enviar(login)]);
  assert.deepEqual(rs.map(r=>r.status).sort(),[200,403]);
  const terceiro=rs.find(r=>r.status===200)!.json.token;
  assert.deepEqual(await Promise.all([token,segundo,terceiro].map(eu)),[200,200,200]);
  await api.banco.query("update sessoes set expira_em=now()-interval '1 second' where token_hash=$1",[hashToken(segundo)]);
  assert.equal(await eu(segundo),401);
  const senha='NovaSenha1234';
  assert.equal((await enviar({...await desafiar('recuperar'),senha})).status,200);
  assert.deepEqual(await Promise.all([token,terceiro].map(eu)),[401,401]);
  assert.equal((await entrar(api,dados.email,dados.senha)).status,401);
  const novo=await entrar(api,dados.email,senha);
  assert.equal(novo.status,200);
  assert.equal((await api.chamar('POST','/contas/excluir',novo.json.token,{senha})).status,204);
  assert.equal(await eu(novo.json.token),401);
  assert.deepEqual(await api.banco.query('select 1 from identidades_google'),[]);
});

test('Google simulado • vínculo exige identidade, audiência, emissor, nonce, tempo e papel válidos',async t=>{
  const {api,token,dados,desafiar,enviar,alterar}=await iniciar();
  t.after(api.fechar);
  for(const x of [{aud:'outro'},{azp:'errado'},{email:'outro@exemplo.com'},{iss:'outro'},{email_verified:false},{exp:1},{nonce:'outro'},{iat:0}]){
    alterar(x);
    assert.equal((await enviar({...await desafiar('vincular',token),senha:dados.senha},token)).status,403);
  }
  alterar({});
  const d=await desafiar('vincular',token);
  await api.banco.executar("update desafios_google set expira_em=now()-interval '1 minute'");
  assert.equal((await enviar({...d,senha:dados.senha},token)).status,403);
  assert.equal((await api.chamar('POST','/google/desafio',await admin(api),{finalidade:'vincular'})).status,403);
  assert.deepEqual(await api.banco.query('select 1 from identidades_google'),[]);
  api.config.googleClienteWeb='';
  assert.equal((await api.chamar('POST','/google/desafio',undefined,{finalidade:'entrar'})).status,503);
});
