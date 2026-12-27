import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { validarSenha } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import type { Config } from '../config';
import { conflito, ErroHttp, exigir, proibido } from '../erros';
import { gerarHashSenha, conferirSenha, hashToken, novoToken, SENHA_MAXIMA } from '../seguranca';
import { criarSessao, eu, usuarioDoToken } from './contas';
import { definirDisponivel } from './entregadores';

const google = new OAuth2Client();
type Claims = Partial<TokenPayload> & {nonce?:string};
export type Verificador = (token:string, cliente:string)=>Promise<Claims | undefined>;
const oficial: Verificador = async (idToken,audience)=>(await google.verifyIdToken({idToken,audience})).getPayload();
const clienteValido=(s:string)=>/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(s);
export function opcoesGoogle(c:Config) {
  const web=clienteValido(c.googleClienteWeb);
  return {web, android:web && c.googleClientesAndroid.some(clienteValido)};
}
function habilitado(c:Config) {
  if (!opcoesGoogle(c).web) throw new ErroHttp(503,'Login Google indisponível neste ambiente.');
}

export async function desafio(banco:Banco,c:Config,finalidade:unknown,token:string,u:Linha|null){
  habilitado(c);
  exigir(finalidade==='entrar'||finalidade==='vincular'||finalidade==='recuperar','Escolha a operação.');
  if (finalidade==='vincular' && (!u || u.admin)) throw proibido();
  const nonce=hashToken(novoToken().token);
  await banco.query('delete from desafios_google where expira_em<=now()');
  await banco.query(`insert into desafios_google(nonce_hash,finalidade,sessao_hash,expira_em)
    values($1,$2,$3,now()+interval '5 minutes')`,[hashToken(nonce),finalidade,finalidade==='vincular'?hashToken(token):null]);
  return {nonce,cliente:c.googleClienteWeb};
}

export async function autenticarGoogle(banco:Banco,c:Config,body:any,token:string,u:Linha|null,teste?:Verificador) {
  habilitado(c);
  const {idToken,nonce,finalidade,senha}=body??{};
  exigir(typeof nonce==='string' && /^[0-9a-f]{64}$/.test(nonce) && typeof idToken==='string' && idToken.length>0 && idToken.length<=8192,'Resposta Google inválida.');
  const negar=()=>proibido('Não foi possível confirmar o acesso. Use a conta Google vinculada no perfil do iLook.');
  if(!['vincular','entrar','recuperar'].includes(finalidade)) throw negar();
  const [d]=await banco.query(`delete from desafios_google where nonce_hash=$1 and finalidade=$2 and expira_em>now()
    and sessao_hash is not distinct from $3 returning finalidade`,[hashToken(nonce),finalidade,finalidade==='vincular'?hashToken(token):null]);
  if(!d) throw negar();
  let p:Claims|undefined;
  try { p=await (c.ambiente==='test' && teste ? teste : oficial)(idToken,c.googleClienteWeb); }
  catch { throw negar(); }
  const agora=Math.floor(Date.now()/1000);
  if(!p || !['accounts.google.com','https://accounts.google.com'].includes(p.iss??'') ||
     p.aud!==c.googleClienteWeb || (p.azp!==undefined && p.azp!==c.googleClienteWeb && !c.googleClientesAndroid.filter(clienteValido).includes(p.azp)) ||
     !p.sub || typeof p.sub!=='string' || p.sub.length>255 || p.email_verified!==true || !p.email ||
     p.nonce!==nonce || !Number.isInteger(p.exp) || p.exp!<=agora || !Number.isInteger(p.iat) || p.iat!>agora+60 || p.iat!<agora-360) throw negar();
  const sub=hashToken('google:'+p.sub);
  if(finalidade==='vincular'){
    if(!u || u.admin || p.email.toLowerCase()!==u.email || typeof senha!=='string' || !senha || senha.length>SENHA_MAXIMA ||
      !(await conferirSenha(senha,u.senha_hash))) throw negar();
    return banco.transacao(async tx=>{
      const [atual]=await tx.query('select * from usuarios where id=$1 and not admin and excluido_em is null for update',[u.id]);
      if(!atual || atual.senha_hash!==u.senha_hash || atual.email!==u.email || !(await usuarioDoToken(tx,token))) throw negar();
      const [novo]=await tx.query('insert into identidades_google(usuario_id,sub_hash) values ($1,$2) on conflict do nothing returning usuario_id',[u.id,sub]);
      if(!novo) throw conflito('Já existe um vínculo. Entre com sua conta vinculada.');
      return {vinculado:true};
    });
  }
  if(finalidade==='recuperar') exigir(typeof senha==='string' && validarSenha(senha).ok,'Use de 8 a 128 caracteres, incluindo letras e números.');
  return banco.transacao(async tx=>{
    const [usuario]=await tx.query(`select u.* from usuarios u join identidades_google g on g.usuario_id=u.id
      where g.sub_hash=$1 and not u.admin and u.excluido_em is null for update of u`,[sub]);
    if(!usuario || p.email!.toLowerCase()!==usuario.email) throw negar();
    if(finalidade==='recuperar'){
      const [e]=await tx.query('select id from entregadores where usuario_id=$1 for update',[usuario.id]);
      if(e && (await definirDisponivel(tx,usuario.id,false)).corridaAtualId) throw conflito('Finalize a corrida antes de redefinir a senha.');
      await tx.query('update usuarios set senha_hash=$1 where id=$2',[await gerarHashSenha(senha),usuario.id]);
      await tx.query('delete from sessoes where usuario_id=$1',[usuario.id]);
      await tx.query('delete from aparelhos_push where usuario_id=$1',[usuario.id]);
      return {redefinida:true};
    }
    return {token:await criarSessao(tx,usuario.id),usuario:await eu(tx,usuario)};
  });
}
