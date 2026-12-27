import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { chamar, mensagemDeErro } from '../src/api';
import { useSessao } from '../src/estado/sessao';
import { useRecursos } from '../src/recursos';
import { s } from '../src/feed/base';
import { Botao } from '../src/componentes/Botao';
import { usarDados } from '../src/usarDados';
import { ListaEsqueleto } from '../src/animacao';

type Caso={id:string;motivo:string;videoId:string;descricao:string;loja:string;comentario:string|null};
export default function Moderacao() {
  const {usuario}=useSessao();
  const {feed}=useRecursos();
  return feed && usuario?.admin ? <Fila/> : <Text style={s.pagina}>Acesso indisponível.</Text>;
}
function Fila(){
  const {dados,erro,carregando,recarregar}=usarDados(()=>chamar<Caso[]>('GET','/admin/feed'),[]);
  const [ocupado,aguardar]=useState(false);
  const [falha,avisar]=useState('');
  async function analisar(id:string,decisao:'OCULTAR'|'MANTER'){
    aguardar(true);avisar('');
    try{await chamar('POST','/admin/feed/'+id,{decisao});await recarregar();}
    catch(e){avisar(mensagemDeErro(e));}finally{aguardar(false);}
  }
  return <ScrollView contentContainerStyle={s.pagina}>
    <Text style={s.titulo}>Denúncias pendentes</Text>
    {carregando&&<ListaEsqueleto/>}
    {!!(falha||erro)&&<Text style={s.erro}>{falha||erro}</Text>}
    {dados?.length===0 && <Text style={s.miudo}>Nenhum conteúdo na fila de análise.</Text>}
    {dados?.map(d=><View key={d.id} style={s.card}>
      <Text style={s.nome}>{d.loja} · {d.comentario?'Comentário':'Vídeo'}</Text>
      <Text style={s.miudo}>{d.descricao}</Text>
      {d.comentario && <Text style={s.nome}>{d.comentario}</Text>}
      <Text style={s.miudo}>Motivo informado</Text><Text style={s.nome}>{d.motivo}</Text>
      <Botao variante="texto" titulo="Conferir publicação" aoTocar={()=>router.push({pathname:'/(tabs)/feed',params:{videoId:d.videoId}})}/>
      <Botao variante="perigo" titulo={'Ocultar '+(d.comentario?'comentário':'vídeo')} desativado={ocupado} aoTocar={()=>analisar(d.id,'OCULTAR')}/>
      <Botao variante="secundario" titulo="Manter conteúdo" desativado={ocupado} aoTocar={()=>analisar(d.id,'MANTER')}/>
    </View>)}
    <Botao titulo="Atualizar fila" aoTocar={recarregar} variante="texto"/>
  </ScrollView>;
}
