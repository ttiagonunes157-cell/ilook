import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { marcarNotificacaoLida, minhasNotificacoes, mensagemDeErro, type NotificacaoApp } from '../../src/api';
import { Botao } from '../../src/componentes/Botao';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { Surgir, Tocavel } from '../../src/animacao';

const dataHora=(s:string)=>new Date(s).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});

export default function NotificacoesEntregador(){
  const [itens,setItens]=useState<NotificacaoApp[]|null>(null);
  const [erro,setErro]=useState('');
  const [carregando,setCarregando]=useState(true);
  const atualizar=useCallback(async()=>{
    setErro('');
    try{setItens(await minhasNotificacoes())}catch(e){setErro(mensagemDeErro(e))}
    finally{setCarregando(false)}
  },[]);
  useEffect(()=>{void atualizar()},[atualizar]);
  async function marcarLida(id:string){
    try{await marcarNotificacaoLida(id);setItens((xs)=>xs?.map((x)=>x.id===id?{...x,lidaEm:new Date().toISOString()}:x)??null)}
    catch(e){setErro(mensagemDeErro(e))}
  }
  return <ScrollView style={{flex:1,backgroundColor:cores.fundo}} contentContainerStyle={s.container}>
    <View style={s.cabecalho}><View style={{flex:1}}><Text style={s.titulo}>Notificações</Text><Text style={s.sub}>Ofertas, corridas, documentos e saques.</Text></View><Botao titulo="Atualizar" variante="secundario" aoTocar={()=>void atualizar()} /></View>
    {!!erro&&<ErroCarregar mensagem={erro} tentar={()=>void atualizar()} />}
    {carregando&&!itens&&<Text style={s.sub}>Carregando avisos…</Text>}
    {!carregando&&itens?.length===0&&<View style={s.vazio}><Ionicons name="notifications-off-outline" size={34} color={cores.textoSuave}/><Text style={s.item}>Você ainda não tem notificações.</Text></View>}
    {itens?.map((n,i)=><Surgir key={n.id} ordem={i}>
      <Tocavel accessibilityRole="button" onPress={()=>void marcarLida(n.id)} estilo={[s.card,!n.lidaEm&&s.naoLida]}>
        <View style={s.icone}><Ionicons name={n.tipo.includes('SAQUE')?'wallet-outline':n.tipo.includes('DOCUMENTO')?'document-text-outline':n.tipo.includes('OFERTA')?'bicycle-outline':'notifications-outline'} size={23} color={cores.azulEletrico}/></View>
        <View style={{flex:1,gap:4}}><Text style={s.item}>{n.titulo}</Text><Text style={s.corpo}>{n.corpo}</Text><Text style={s.data}>{dataHora(n.criadoEm)}{!n.lidaEm?' · Não lida':''}</Text></View>
        {!n.lidaEm&&<View style={s.ponto}/>}
      </Tocavel>
    </Surgir>)}
  </ScrollView>;
}

const s=StyleSheet.create({container:{padding:16,gap:12},cabecalho:{flexDirection:'row',alignItems:'center',gap:10},titulo:{fontSize:fonte.titulo,fontWeight:'800',color:cores.azulEscuro},sub:{color:cores.textoSuave,lineHeight:20},card:{backgroundColor:cores.branco,borderColor:cores.borda,borderWidth:1,borderRadius:raio.md,padding:13,gap:10,flexDirection:'row',alignItems:'center'},naoLida:{borderColor:cores.azulEletrico,backgroundColor:'#F4F8FF'},icone:{width:42,height:42,borderRadius:21,alignItems:'center',justifyContent:'center',backgroundColor:cores.azulClaro},item:{fontWeight:'800',color:cores.texto},corpo:{color:cores.textoSuave,lineHeight:19},data:{fontSize:fonte.pequena,color:cores.textoSuave},ponto:{width:9,height:9,borderRadius:5,backgroundColor:cores.azulEletrico},vazio:{alignItems:'center',gap:10,backgroundColor:cores.branco,borderRadius:raio.lg,padding:26,borderWidth:1,borderColor:cores.borda}});
