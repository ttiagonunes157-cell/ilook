import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { cores } from '@ilook/ui';
import { chamar, mensagemDeErro } from '../api';
import { Botao } from '../componentes/Botao';
import { usarDados } from '../usarDados';
import { useMovimentoReduzido } from '../animacao';
import { s, type Video } from './base';

export function Folha({titulo,fechar,children}:{titulo:string;fechar:()=>void;children:ReactNode}) {
  const {bottom}=useSafeAreaInsets();
  const reduzir=useMovimentoReduzido();
  return <Modal transparent animationType={reduzir?'none':'slide'} onRequestClose={fechar}>
    <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':'height'} style={{flex:1,backgroundColor:'#0007',justifyContent:'flex-end'}}>
      <Pressable style={{flex:1}} onPress={fechar} accessibilityLabel="Voltar ao vídeo" accessibilityRole="button"/>
      <View accessibilityViewIsModal style={{maxHeight:'87%',borderTopLeftRadius:26,borderTopRightRadius:26,backgroundColor:'white',paddingHorizontal:20,paddingTop:10}}>
        <View style={[s.linha,{justifyContent:'space-between'}]}>
          <Text style={s.titulo}>{titulo}</Text>
          <Pressable style={s.chip} accessibilityLabel="Fechar" accessibilityRole="button" onPress={fechar}><Ionicons name="close" size={23} color={cores.azul}/></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:14,paddingTop:16,paddingBottom:bottom+22}}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

type Comentario={id:string;nome:string;texto:string;proprio:boolean};
export function Comentarios({v,contar}:{v:Video;contar:(n:number)=>void}) {
  const url='/feed/'+v.id+'/comentarios';
  const {dados,erro,recarregar}=usarDados(()=>chamar<Comentario[]>('GET',url),[url]);
  const [texto,escrever]=useState('');
  const [alvo,selecionar]=useState<Comentario>();
  const [ocupado,aguardar]=useState(false);
  const [falha,avisar]=useState('');
  async function gravar(id?:string) {
    aguardar(true); avisar('');
    try {
      if(id)await chamar('DELETE','/feed/comentarios/'+id);
      else {await chamar('POST',url,{texto});escrever('');}
      contar(id?-1:1); await recarregar();
    } catch(e){avisar(mensagemDeErro(e));}
    finally{aguardar(false);}
  }
  if(alvo)return <>
    <Text style={s.miudo}>{alvo.nome} · {alvo.texto}</Text>
    <Denuncia id={v.id} comentario={alvo.id} depois={()=>{selecionar(undefined);void recarregar();}}/>
    <Botao variante="texto" titulo="Voltar aos comentários" aoTocar={()=>selecionar(undefined)}/>
  </>;
  return <>
    <TextInput accessibilityLabel="Seu comentário" placeholder="O que achou desse look?" multiline maxLength={300} style={s.campo} value={texto} onChangeText={escrever}/>
    <Botao titulo="Comentar" desativado={!texto.trim()} carregando={ocupado} aoTocar={()=>gravar()}/>
    {!!(falha||erro)&&<Text accessibilityRole="alert" style={s.erro}>{falha||erro}</Text>}
    {!!erro && <Botao titulo="Recarregar" variante="texto" aoTocar={recarregar}/>}
    {!dados?.length&&!erro&&<Text style={s.miudo}>{dados?'Seja a primeira pessoa a comentar.':'Buscando comentários…'}</Text>}
    {dados?.map(c=><View key={c.id} style={s.card}>
      <Text style={s.nome}>{c.nome}</Text><Text style={s.miudo}>{c.texto}</Text>
      <Pressable accessibilityRole="button" disabled={ocupado} onPress={()=>c.proprio?gravar(c.id):selecionar(c)} style={{minHeight:42,justifyContent:'center'}}>
        <Text style={s.link}>{c.proprio?'Excluir comentário':'Denunciar ou bloquear'}</Text>
      </Pressable>
    </View>)}
  </>;
}
export function Denuncia({id,comentario,depois}:{id:string;comentario?:string;depois?:()=>void}) {
  const [motivo,escrever]=useState('');
  const [ocupado,aguardar]=useState(false);
  const [falha,avisar]=useState('');
  const [enviado,confirmar]=useState(false);
  const [bloquear,marcar]=useState(false);
  async function enviar(){
    aguardar(true); avisar('');
    try{
      await chamar('POST','/feed/'+id+'/denunciar',{motivo,comentarioId:comentario,bloquear});
      confirmar(true);
    }catch(e){avisar(mensagemDeErro(e));}
    finally{aguardar(false);}
  }
  if(enviado)return <><Text accessibilityLiveRegion="polite" style={s.nome}>Denúncia enviada para análise.</Text>
    {depois&&<Botao titulo="Concluir" aoTocar={depois}/>}</>;
  return <>
    <Text style={s.nome}>Denunciar {comentario?'comentário':'vídeo'}</Text>
    <TextInput accessibilityLabel="Motivo da denúncia" placeholder="Descreva o problema sem dados pessoais" style={s.campo} maxLength={200} multiline value={motivo} onChangeText={escrever}/>
    {comentario && <View style={s.linha}><Switch accessibilityLabel="Bloquear perfil" value={bloquear} onValueChange={marcar}/><Text style={s.miudo}>Bloquear também este perfil</Text></View>}
    {!!falha && <Text style={s.erro}>{falha}</Text>}
    <Botao variante="secundario" titulo="Enviar denúncia" desativado={motivo.trim().length<3} carregando={ocupado} aoTocar={enviar}/>
  </>;
}

type Bloqueio = {id:string;nome:string;tipo:'loja'|'perfil'};
export function Bloqueios({atualizar}:{atualizar:()=>void}) {
  const {dados,erro,recarregar}=usarDados(()=>chamar<Bloqueio[]>('GET','/feed/bloqueios'),[]);
  const [falha,avisar]=useState('');
  async function liberar(b:Bloqueio) {
    try{await chamar('DELETE','/feed/bloqueios/'+b.tipo+'/'+b.id);await recarregar();atualizar();}
    catch(e){avisar(mensagemDeErro(e));}
  }
  return <>
    {!!(falha||erro)&&<Text style={s.erro}>{falha||erro}</Text>}
    {!!dados?.length && <Text style={s.nome}>Bloqueios</Text>}
    {dados?.map(b=><Botao key={b.tipo+b.id} titulo={'Desbloquear '+b.nome} variante="secundario" aoTocar={()=>liberar(b)}/>)}
  </>;
}
