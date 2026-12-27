import { useCallback, useEffect, useRef, useState } from 'react';
import { vidro } from '../../src/componentes/Vidro';
import { AppState, FlatList, Platform, Pressable, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { formatarReais } from '@ilook/shared';
import { chamar, mensagemDeErro } from '../../src/api';
import { useSessao } from '../../src/estado/sessao';
import { useLocalizacao } from '../../src/estado/localizacao';
import { useRecursos } from '../../src/recursos';
import { Esqueleto, Pulsar, Tocavel, useMovimentoReduzido } from '../../src/animacao';
import { Foto } from '../../src/componentes/Foto';
import { Botao } from '../../src/componentes/Botao';
import { Compra } from '../../src/feed/Compra';
import { Bloqueios, Comentarios, Denuncia, Folha } from '../../src/feed/Social';
import { Filme } from '../../src/feed/Filme';
import { metrica, s, type Acao, type Painel, type Pagina, type Video } from '../../src/feed/base';

export default function Feed(){
  const {feed}=useRecursos();
  const {usuario}=useSessao();
  const {preferencia}=useLocalizacao();
  const {produtoId,videoId}=useLocalSearchParams<{produtoId?:string;videoId?:string}>();
  const cidade=preferencia?.municipio.codigo;
  if(!feed)return <View style={s.pagina}><Text style={s.titulo}>Feed indisponível</Text></View>;
  // Um perfil nunca herda as recomendações ou ações da sessão anterior.
  return <Vitrine key={[usuario?.id,cidade,produtoId,videoId].join(':')} cidade={cidade} produtoId={produtoId} videoId={videoId}/>;
}

function Vitrine({cidade,produtoId,videoId}:{cidade?:string;produtoId?:string;videoId?:string}){
  const {usuario}=useSessao();
  const {top}=useSafeAreaInsets();
  const reduzir=useMovimentoReduzido();
  const [foco,focar]=useState(false);
  const [ativo,ativar]=useState(AppState.currentState!=='background');
  useFocusEffect(useCallback(()=>{focar(true);return ()=>focar(false);},[]));
  useEffect(()=>{const sub=AppState.addEventListener('change',x=>ativar(x==='active'));return ()=>sub.remove();},[]);
  const [lista,definir]=useState<Video[]>([]);
  const [altura,medir]=useState(0);
  const [indice,ver]=useState(0);
  const [pausa,parar]=useState<boolean>();
  const [mudo,silenciar]=useState(true);
  const [economia,poupar]=useState(false);
  const [salvos,filtrar]=useState(false);
  const [personalizar,preferir]=useState(false);
  const [painel,abrir]=useState<Painel>();
  const [aviso,avisar]=useState('');
  const [erro,falhar]=useState('');
  const [espera,aguardar]=useState(true);
  const [versao,atualizar]=useState(0);
  const [removido,remover]=useState(false);
  const [mais,continuar]=useState(false);
  const pagina=useRef(0), chamada=useRef(0), pendente=useRef(false), mutacao=useRef(false);
  const relacionado=!!(produtoId||videoId)&&!removido;
  const v=lista[indice];
  const pausado=pausa??(reduzir||economia);
  function fechar(){abrir(undefined);avisar('');}
  function recarregar(){fechar();atualizar(x=>x+1);}
  function exigirSessao(){
    if(usuario)return true;
    fechar();router.push({pathname:'/entrar',params:{voltar:'/(tabs)/feed'}});return false;
  }
  const carregar=useCallback(async (n:number)=>{
    if(n && pendente.current)return;
    const tentativa=++chamada.current;
    pendente.current=true;aguardar(true);falhar('');
    if(!n){definir([]);ver(0);parar(undefined);continuar(false);}
    const params=new URLSearchParams({pagina:String(n)});
    if(cidade)params.set('cidade',cidade);
    if(salvos)params.set('salvos','1');
    if(relacionado&&produtoId)params.set('produtoId',produtoId);
    if(relacionado&&videoId)params.set('videoId',videoId);
    try{
      const p=await chamar<Pagina>('GET','/feed?'+params);
      if(tentativa!==chamada.current)return;
      definir(old=>n?[...old,...p.videos.filter(item=>!old.some(x=>x.id===item.id))]:p.videos);
      preferir(p.personalizar);continuar(p.mais);pagina.current=n+1;
    }catch(e){if(tentativa===chamada.current)falhar(mensagemDeErro(e));}
    finally{if(tentativa===chamada.current){pendente.current=false;aguardar(false);}}
  },[cidade,produtoId,videoId,relacionado,salvos]);
  useEffect(()=>{void carregar(0);return ()=>{chamada.current++;};},[carregar,versao]);
  useEffect(()=>{parar(undefined);avisar('');},[indice]);
  function alterar(item:Video,patch:Partial<Video>){
    definir(ant=>ant.map(x=>x.id===item.id?{...x,...patch}:x));
  }
  async function agir(tipo:Acao,estado:boolean){
    if(!exigirSessao()||mutacao.current||!v)return;
    mutacao.current=true;avisar('');
    try{
      await chamar('PUT','/feed/'+v.id+'/acao',{tipo,ativo:estado});
      if(tipo==='CURTIR'){
        alterar(v,{curtido:estado,curtidas:Math.max(0,v.curtidas+(estado?1:-1))});
        if(estado&&!reduzir&&Platform.OS!=='web')void Haptics.selectionAsync().catch(()=>{});
      }else if(tipo==='SALVAR'){
        if(salvos&&!estado)recarregar();else alterar(v,{salvo:estado});
      }else if(tipo==='SEGUIR')definir(ant=>ant.map(x=>x.loja.id===v.loja.id?{...x,seguindo:estado}:x));
      else recarregar();
    }catch(e){avisar(mensagemDeErro(e));}
    finally{mutacao.current=false;}
  }
  async function compartilhar(item:Video){
    try{
      const r=await Share.share({message:item.loja.nome+' no iLook · '+item.descricao+'\nilook://feed?videoId='+item.id});
      if(usuario&&r.action===Share.sharedAction)metrica(item.id,'COMPARTILHAR');
    }catch{avisar('Não foi possível compartilhar neste dispositivo.');}
  }
  async function preferencias(valor:boolean){
    if(!exigirSessao()||mutacao.current)return;
    mutacao.current=true;
    try{await chamar('PUT','/feed/preferencias',{personalizar:valor});preferir(valor);avisar('');}
    catch(e){avisar(mensagemDeErro(e));}finally{mutacao.current=false;}
  }
  return <View style={e.fundo} onLayout={ev=>medir(Math.round(ev.nativeEvent.layout.height))}>
    {altura>0&&!!lista.length && <FlatList
      key={altura} data={lista} keyExtractor={x=>x.id} initialScrollIndex={indice}
      initialNumToRender={2} windowSize={3} maxToRenderPerBatch={2} pagingEnabled
      showsVerticalScrollIndicator={false} scrollEventThrottle={60}
      getItemLayout={(_,i)=>({length:altura,offset:altura*i,index:i})}
      onScroll={ev=>{const i=Math.round(ev.nativeEvent.contentOffset.y/altura);if(i>=0&&i<lista.length&&i!==indice)ver(i);}}
      onEndReachedThreshold={1.5} onEndReached={()=>{if(mais&&!espera&&!erro)void carregar(pagina.current);}}
      renderItem={({item,index})=>{
        const atual=index===indice;
        const destaque=item.produtos.find(p=>p.disponivel)??item.produtos[0];
        return <View style={{height:altura,overflow:'hidden'}} accessibilityElementsHidden={!atual} importantForAccessibility={atual?'auto':'no-hide-descendants'}>
          <Filme v={item} mudo={mudo} pausado={pausado} medir={!!usuario} alternar={()=>parar(!pausado)}
            tocar={atual&&ativo&&foco&&!painel&&!pausado}
            carregar={ativo&&foco&&(atual?(!(economia||reduzir)||!pausado):(!economia&&!reduzir&&index===indice+1))}/>
          <View style={e.inferior} pointerEvents="box-none">
            <View style={[s.linha,{alignItems:'flex-end'}]} pointerEvents="box-none">
              <View style={e.legenda}>
                <Tocavel accessibilityRole="link" accessibilityLabel={'Visitar '+item.loja.nome} onPress={()=>router.push(`/loja/${item.loja.id}`)} estilo={s.linha}>
                  <Foto caminho={item.loja.logoUrl} rotulo={item.loja.nome} estilo={{width:35,height:35,borderRadius:18}}/>
                  <View style={{flex:1}}><Text style={e.loja} numberOfLines={1}>{item.loja.nome}</Text>
                    <Text style={e.texto} numberOfLines={1}>{[item.loja.bairro,item.loja.cidade].filter(Boolean).join(' · ')}</Text></View>
                  <Ionicons name="chevron-forward" size={18} color="white"/>
                </Tocavel>
                <Text style={e.texto} numberOfLines={altura>590?3:1}>{item.descricao}</Text>
                <Pressable style={e.seguir} accessibilityRole="button" onPress={()=>agir('SEGUIR',!item.seguindo)}>
                  <Text style={e.bold}>{item.seguindo?'✓ Seguindo':'+ Seguir loja'}</Text>
                </Pressable>
              </View>
              <View style={[e.trilho,altura<560&&{gap:0}]}>
                <Icone nome={mudo?'volume-mute-outline':'volume-high-outline'} titulo={mudo?'Ativar som':'Silenciar'} fazer={()=>silenciar(!mudo)}/>
                <Pulsar chave={String(item.curtido)}><Icone nome={item.curtido?'heart':'heart-outline'} cor={item.curtido?'#FF6482':undefined}
                  titulo={item.curtido?'Descurtir':'Curtir'} valor={item.curtidas} fazer={()=>agir('CURTIR',!item.curtido)}/></Pulsar>
                <Icone nome="chatbubble-ellipses-outline" titulo="Comentários" valor={item.comentarios} fazer={()=>{if(exigirSessao())abrir('Comentários');}}/>
                <Icone nome={item.salvo?'bookmark':'bookmark-outline'} titulo={item.salvo?'Remover dos salvos':'Salvar vídeo'} fazer={()=>agir('SALVAR',!item.salvo)}/>
                <Icone nome="share-social-outline" titulo="Compartilhar" fazer={()=>compartilhar(item)}/>
              </View>
            </View>
            {destaque&&<Tocavel accessibilityRole="button" accessibilityLabel={'Comprar · '+destaque.nome+' · '+formatarReais(destaque.precoCentavos)}
              estilo={e.comprar} onPress={()=>{if(usuario)metrica(item.id,'CLICAR');abrir('Produtos');}}>
              <Foto caminho={destaque.fotoUrl} rotulo={destaque.nome} estilo={{width:46,height:50,borderRadius:12}}/>
              <View style={{flex:1}}><Text numberOfLines={1} style={s.nome}>{destaque.nome}</Text>
                <Text style={s.miudo}>{formatarReais(destaque.precoCentavos)}{item.produtos.length>1?' · +'+(item.produtos.length-1):''}</Text></View>
              <View style={e.cta}><Text style={e.bold}>Comprar</Text><Ionicons name="bag-handle-outline" size={16} color="white"/></View>
            </Tocavel>}
          </View>
        </View>;
      }}/>}
    {!lista.length && <View style={e.vazio}>
      {espera?<><Esqueleto altura={190}/><Esqueleto largura="55%"/></>:<>
        <Ionicons name={salvos?'bookmark-outline':'videocam-outline'} size={52} color="#9EC2FF"/>
        <Text style={[e.loja,{fontSize:21,textAlign:'center'}]}>{erro?'Conexão interrompida':salvos?'Nenhum vídeo salvo':relacionado?'Vídeo indisponível':'O primeiro look vem aí'}</Text>
        <Text style={[e.texto,{textAlign:'center'}]}>{erro||(salvos?'Salve looks para rever depois.':relacionado?'Não há vídeos ativos para esta seleção.':'Quando as lojas publicarem, você poderá comprar por aqui.')}</Text>
        <Botao titulo="Atualizar" variante="secundario" aoTocar={recarregar}/>
        {usuario?.loja&&!usuario.loja.membro&&<Botao titulo="Publicar pela minha loja" aoTocar={()=>router.push('/lojista/feed')}/>}
      </>}
    </View>}
    <View style={[e.topo,{top:top+8}]}>
      <Pressable style={e.aba} accessibilityRole="tab" accessibilityState={{selected:!salvos&&!relacionado}}
        onPress={()=>{remover(true);filtrar(false);recarregar();}}>
        <Text style={[e.bold,{opacity:salvos ? .6 : 1}]}>{relacionado?'Ver Feed':'Para você'}</Text></Pressable>
      <Pressable style={e.aba} accessibilityRole="tab" accessibilityState={{selected:salvos}} onPress={()=>{if(exigirSessao()){remover(true);filtrar(true);}}}>
        <Text style={[e.bold,{opacity:salvos?1:.7}]}>Salvos</Text></Pressable>
      <View style={{flex:1}}/>
      <Icone nome="ellipsis-horizontal" titulo="Opções e denúncia" fazer={()=>abrir('Opções')}/>
    </View>
    {!painel && (!!aviso||!!erro&&!!lista.length) && <Pressable accessibilityRole="button" style={[e.aviso,{top:top+66}]}
      onPress={()=>aviso?avisar(''):carregar(pagina.current)}>
      <Text style={e.texto}>{aviso||erro+' · Tocar para repetir'}</Text></Pressable>}
    {painel && <Folha titulo={painel} fechar={fechar}>
      {!!aviso&&<Text accessibilityRole="alert" style={s.erro}>{aviso}</Text>}
      {v&&painel==='Produtos'&&<Compra v={v} fechar={fechar}/>}
      {v&&painel==='Comentários'&&<Comentarios v={v} contar={n=>alterar(v,{comentarios:Math.max(0,v.comentarios+n)})}/>}
      {painel==='Opções'&&<>
        <View style={s.linha}><Switch accessibilityLabel="Economizar dados" value={economia} onValueChange={b=>{poupar(b);parar(undefined);}}/>
          <View style={{flex:1}}><Text style={s.nome}>Economizar dados</Text><Text style={s.miudo}>Carregar cada vídeo só ao tocar, sem antecipar o próximo.</Text></View></View>
        {usuario?<><View style={s.linha}><Switch accessibilityLabel="Personalizar Feed" value={personalizar} onValueChange={preferencias}/>
          <View style={{flex:1}}><Text style={s.nome}>Personalizar o Feed</Text><Text style={s.miudo}>Usar favoritos e vídeos vistos por até 7 dias. Desative para apagar o histórico de visualização.</Text></View></View>
          <Bloqueios atualizar={recarregar}/>
          {v&&<>
            <Text style={s.miudo}>{v.descricao}</Text>
            <Botao titulo="Bloquear esta loja" variante="secundario" aoTocar={()=>agir('BLOQUEAR',true)}/>
            <Denuncia id={v.id}/>
          </>}
        </>:<Botao titulo="Entrar para personalizar ou denunciar" aoTocar={exigirSessao}/>}
      </>}
    </Folha>}
  </View>;
}

function Icone({nome,titulo,fazer,valor,cor='white'}:{nome:keyof typeof Ionicons.glyphMap;titulo:string;fazer:()=>void;valor?:number;cor?:string}){
  return <Tocavel accessibilityRole="button" accessibilityLabel={titulo+(valor==null?'':' · '+valor)} onPress={fazer} estilo={e.icone}>
    <Ionicons name={nome} color={cor} size={25}/>{valor!=null&&<Text style={e.bold}>{valor}</Text>}
  </Tocavel>;
}
const e=StyleSheet.create({
  fundo:{backgroundColor:'#020D24',flex:1},
  vazio:{flex:1,justifyContent:'center',alignItems:'center',paddingHorizontal:26,gap:16},
  topo:{ ...vidro.sobreVideo, position:'absolute', left:14, right:14, borderRadius:24, paddingHorizontal:6, flexDirection:'row', alignItems:'center' },
  aba:{paddingHorizontal:14,minHeight:46,justifyContent:'center'},
  aviso:{position:'absolute',left:16,right:16,padding:14,borderRadius:14,backgroundColor:'#7E2244'},
  icone:{minWidth:45,minHeight:44,justifyContent:'center',alignItems:'center'},
  inferior:{position:'absolute',bottom:14,left:14,right:14,gap:12},
  legenda:{ ...vidro.sobreVideo, flex:1, padding:13, borderRadius:18, gap:10 },
  trilho:{ ...vidro.sobreVideo, paddingVertical:6, borderRadius:28, gap:7, alignItems:'center', minWidth:50 },
  loja:{fontWeight:'800',fontSize:16,color:'white'},
  texto:{fontSize:14,color:'#F0F5FF',lineHeight:20},
  bold:{color:'white',fontSize:14,fontWeight:'700'},
  seguir:{ ...vidro.escuro, minHeight:42, paddingHorizontal:14, borderRadius:24, alignSelf:'flex-start', justifyContent:'center' },
  comprar:{ ...vidro.secundario, flexDirection:'row', alignItems:'center', gap:10, padding:10, borderRadius:19 },
  cta:{ ...vidro.primario, flexDirection:'row', alignItems:'center', gap:5, minHeight:44, paddingHorizontal:12, borderRadius:15 },
});
