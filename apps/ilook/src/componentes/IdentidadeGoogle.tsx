import { useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { cores } from '@ilook/ui';
import { chamar, ErroApi, mensagemDeErro } from '../api';
import { useSessao } from '../estado/sessao';
import { Botao } from './Botao';
import { Campo } from './Campo';

type Acao='entrar'|'vincular'|'recuperar';
type Desafio={cliente:string;nonce:string};
type Gis={
  initialize(o:{client_id:string;nonce:string;callback:(r:{credential:string})=>void}):void;
  renderButton(div:HTMLElement,opcoes:Record<string,string>):void;
};
let carregando:Promise<Gis>|undefined;
function carregarGis(){
  if(!carregando) carregando=new Promise<Gis>((ok,falha)=>{
    const el=document.createElement('script');
    el.src='https://accounts.google.com/gsi/client';
    el.async=true;
    const indisponivel=()=>{
      clearTimeout(limite);
      el.onload=null;
      el.onerror=null;
      el.remove();
      carregando=undefined;
      falha(new Error('Não foi possível abrir o Google.'));
    };
    const limite=setTimeout(indisponivel,15000);
    el.onload=()=>{
      const gis=(window as any).google?.accounts?.id;
      if(typeof gis?.initialize!=='function'||typeof gis?.renderButton!=='function') return indisponivel();
      clearTimeout(limite);
      ok(gis);
    };
    el.onerror=indisponivel;
    document.head.appendChild(el);
  });
  return carregando;
}

export function IdentidadeGoogle({vincular=false,aoEntrar}:{vincular?:boolean;aoEntrar?:()=>void}){
  const {usuario,entrarGoogle}=useSessao();
  const [ativo,ativar]=useState(false);
  const [acao,selecionar]=useState<Acao>(vincular?'vincular':'entrar');
  const [senha,digitar]=useState('');
  const [repetida,confirmar]=useState('');
  const [mensagem,avisar]=useState('');
  const [ocupado,aguardar]=useState(false);
  const [web,abrir]=useState<Desafio|null>(null);
  const div=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    let vivo=true;
    if(Platform.OS==='android'||Platform.OS==='web'){
      const plataforma=Platform.OS;
      void chamar<{web:boolean;android:boolean}>('GET','/google/opcoes').then(r=>{
        if(vivo) ativar(r[plataforma]===true);
      }).catch(()=>{if(vivo) avisar(vincular?'Vínculo Google indisponível no momento.':'Google indisponível. Use e-mail e senha.');});
    }
    return ()=>{vivo=false;};
  },[]);
  async function concluir({nonce}:Desafio,idToken:string){
    if(acao==='entrar'){
      await entrarGoogle(nonce,idToken);
      aoEntrar?.();
    } else {
      await chamar('POST','/google/confirmar',{nonce,idToken,finalidade:acao,senha});
      avisar(acao==='vincular'?'Conta Google vinculada.':'Senha redefinida. Entre de novo nos seus dispositivos.');
      digitar(''); confirmar('');
      if(!vincular) selecionar('entrar');
    }
  }
  useEffect(()=>{
    if(!web) return;
    let vivo=true;
    const fim=setTimeout(()=>{abrir(null);avisar('Confirmação expirada. Tente novamente.');},290000);
    void carregarGis().then(gis=>{
      if(!vivo||!div.current)return;
      gis.initialize({client_id:web.cliente,nonce:web.nonce,callback:({credential})=>{
        if(!vivo)return;
        vivo=false; aguardar(true); abrir(null);
        void concluir(web,credential).catch(e=>avisar(mensagemDeErro(e))).finally(()=>aguardar(false));
      }});
      gis.renderButton(div.current,{type:'standard',theme:'outline',size:'large',text:'continue_with',locale:'pt_BR'});
    }).catch(()=>{if(vivo){abrir(null);avisar('Google indisponível. Tente novamente.');}});
    return ()=>{vivo=false;clearTimeout(fim);};
  },[web]);
  async function iniciar(){
    avisar('');
    if(acao==='recuperar' && (senha!==repetida||senha.length<8)){avisar('Confira a nova senha e sua confirmação.');return;}
    aguardar(true);
    try {
      const d=await chamar<Desafio>('POST','/google/desafio',{finalidade:acao});
      if(Platform.OS==='web'){abrir(d);return;}
      const {GoogleOneTapSignIn:g}=await import('react-native-nitro-google-signin');
      g.configure({webClientId:d.cliente,nonce:d.nonce,offlineAccess:false});
      await g.checkPlayServices();
      const r=await g.presentExplicitSignIn();
      if(r.type==='success' && r.data?.idToken) await concluir(d,r.data.idToken);
      else avisar('Acesso Google cancelado.');
    }catch(e){
      const codigo=(e as {code?:string})?.code;
      if(e instanceof ErroApi) avisar(mensagemDeErro(e));
      else if(codigo==='SIGN_IN_CANCELLED') avisar('Acesso Google cancelado.');
      else if(codigo==='PLAY_SERVICES_NOT_AVAILABLE') avisar('Atualize o Google Play Services e tente novamente.');
      else if(codigo==='DEVELOPER_ERROR') avisar('O Google não reconhece a assinatura desta versão do app. Use e-mail e senha.');
      else avisar('Não foi possível iniciar o Google neste aparelho. Confira sua conexão ou use e-mail e senha.');
    }finally{aguardar(false);}
  }
  if(usuario?.admin)return null;
  if(!ativo)return mensagem ? <Text accessibilityRole="alert" style={{color:cores.textoSuave}}>{mensagem}</Text> : null;
  return <View style={{gap:8,marginVertical:8}}>
    {acao!=='entrar' && <>
      <Text style={{color:cores.textoSuave}}>{vincular?'Vincule o Google com o mesmo e-mail da sua conta.':'Use o Google já vinculado. A nova senha encerra os acessos em todos os dispositivos.'}</Text>
      <Campo rotulo={vincular?'Senha atual do iLook':'Nova senha'} senha valor={senha} aoMudar={digitar} editavel={!ocupado&&!web}/>
      {!vincular&&<Campo rotulo="Confirme a nova senha" senha valor={repetida} aoMudar={confirmar} editavel={!ocupado&&!web}/>}
    </>}
    {web ? <><div ref={div}/><Botao titulo="Cancelar" variante="texto" aoTocar={()=>abrir(null)}/></> :
      <Botao titulo={vincular?'Vincular Google':acao==='entrar'?'Continuar com Google':'Confirmar com Google'} variante="secundario" carregando={ocupado} desativado={acao!=='entrar'&&!senha} aoTocar={iniciar}/>}
    {!vincular&&!web&&<Botao titulo={acao==='entrar'?'Esqueci a senha • Google vinculado':'Voltar ao login'} variante="texto" desativado={ocupado}
      aoTocar={()=>{selecionar(acao==='entrar'?'recuperar':'entrar');digitar('');confirmar('');avisar('');}}/>}
    {!!mensagem&&<Text accessibilityRole="alert" style={{color:cores.texto}}>{mensagem}</Text>}
  </View>;
}
