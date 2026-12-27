import { useEffect, useRef, useState } from 'react';
import { AppState, Image, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Picker from 'expo-image-picker';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { File as Arquivo } from 'expo-file-system';
import { VideoView, useVideoPlayer } from 'expo-video';
import { cores } from '@ilook/ui';
import { formatarReais } from '@ilook/shared';
import { chamar, enderecoImagem, meusProdutos, mensagemDeErro, URL_API } from '../../src/api';
import type { Produto } from '../../src/api/tipos';
import { Esqueleto, Surgir, Tocavel } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { useSessao } from '../../src/estado/sessao';
import { s } from '../../src/feed/base';
import { useRecursos } from '../../src/recursos';
import { usarDados } from '../../src/usarDados';

const status = { RASCUNHO: 'Rascunho', PUBLICADO: 'Publicado', ARQUIVADO: 'Arquivado', BLOQUEADO: 'Bloqueado' };
const medidas = {
  visualizacoes:'Visualizações', mediaSegundos:'Média assistida', conclusao:'Conclusão',
  curtidas:'Curtidas', compartilhamentos:'Compartilhamentos', cliques:'Cliques nas peças',
  adicoes:'Adições ao carrinho', pedidos:'Pedidos atribuídos',
};
type Publicacao = { id:string; descricao:string; produtos:string[]; status:keyof typeof status } & Record<keyof typeof medidas,number>;
type Destino = Exclude<Publicacao['status'],'BLOQUEADO'>;
type Midia = Picker.ImagePickerAsset;
const limite = 12 * 1024 * 1024;
const rota = '/minha-loja/feed';

function liberar(midia?: Midia) {
  if (Platform.OS === 'web' && midia?.uri.startsWith('blob:')) URL.revokeObjectURL(midia.uri);
}

function conferirArquivo(midia: Midia) {
  const tamanho = Platform.OS === 'web' ? midia.file?.size : new Arquivo(midia.uri).size;
  if (!tamanho || tamanho > limite) throw new Error('Escolha um vídeo de até 12 MB.');
  if (midia.type !== 'video' || (midia.mimeType && !['video/quicktime','video/mp4','video/x-m4v'].includes(midia.mimeType))) {
    throw new Error('Escolha um vídeo em MP4 ou MOV.');
  }
  // O seletor web deste SDK usa HTMLVideoElement.duration em segundos. Os apps usam ms.
  const segundos = Number(midia.duration) / (Platform.OS === 'web' ? 1 : 1000);
  if (segundos && (segundos < 0.5 || segundos > 30.1)) throw new Error('Escolha um vídeo entre meio segundo e 30 segundos.');
}

async function lerArquivo(midia: Midia) {
  conferirArquivo(midia);
  if (Platform.OS !== 'web') return new Arquivo(midia.uri).base64();
  const arquivo = midia.file;
  if (!arquivo) throw new Error('Selecione o arquivo novamente.');
  return new Promise<string>((resolve,reject) => {
    const leitor = new FileReader();
    const falha = () => reject(new Error('Falha ao ler o vídeo. Selecione o arquivo novamente.'));
    leitor.onerror = falha;
    leitor.onabort = falha;
    leitor.onload = () => {
      const dados = String(leitor.result).split(',')[1];
      if (dados) resolve(dados); else falha();
    };
    leitor.readAsDataURL(arquivo);
  });
}

export default function FeedDaLoja() {
  const { usuario, carregando } = useSessao();
  const { feed } = useRecursos();
  if (carregando) return <Esqueleto altura={124}/>;
  if (!feed || !usuario?.loja || usuario.loja.membro || usuario.loja.situacao !== 'APROVADA') {
    return <View style={s.pagina}><Text style={s.nome}>Recurso indisponível</Text>
      <Text style={s.miudo}>O painel de vídeos fica disponível para o responsável por uma loja aprovada com o Feed habilitado.</Text></View>;
  }
  return <Gerenciar key={usuario.loja.id} lojaId={usuario.loja.id}/>;
}

function Gerenciar({ lojaId }: { lojaId:string }) {
  const lista = usarDados(async () => {
    const [videos, produtos] = await Promise.all([chamar<Publicacao[]>('GET',rota), meusProdutos()]);
    return { videos, produtos: produtos.filter(p=>p.lojaId===lojaId) };
  }, [lojaId]);
  const [edicao, editar] = useState<Publicacao | 'NOVO' | null>(null);
  const [aviso, avisar] = useState('');
  const [atualizando, atualizar] = useState(false);
  const [excluir, selecionar] = useState('');
  const [erro, falha] = useState('');
  const rolagem = useRef<React.ElementRef<typeof ScrollView>>(null);
  const voltar = async (mensagem = '') => {
    editar(null); selecionar(''); avisar(mensagem); falha('');
    if (mensagem) {
      atualizar(true);
      await lista.recarregar();
      atualizar(false);
    }
    rolagem.current?.scrollTo({y:0,animated:false});
  };
  const remover = async () => {
    atualizar(true);
    try { await chamar('DELETE',rota+'/'+excluir); await voltar('Vídeo excluído.'); }
    catch (e) { falha(mensagemDeErro(e)); }
    finally { atualizar(false); }
  };
  if (lista.erro) return <ErroCarregar mensagem={lista.erro} tentar={lista.recarregar}/>;
  if (!lista.dados) return <View style={s.pagina}><Esqueleto altura={134}/><Esqueleto altura={180}/></View>;
  const { videos, produtos } = lista.dados;
  if (edicao) return <Editor inicial={edicao==='NOVO'?null:edicao} produtos={produtos} voltar={voltar}/>;
  return <ScrollView ref={rolagem} contentContainerStyle={s.pagina} refreshControl={<RefreshControl refreshing={atualizando}
      onRefresh={async()=>{ atualizar(true); await lista.recarregar(); atualizar(false); }}/>}>
    <Surgir estilo={e.destaque}>
      <View style={s.linha}><Ionicons name="videocam-outline" size={25} color={cores.azulBrilho}/>
        <Text style={[s.titulo,e.branco]}>Vídeos da loja</Text></View>
      <Text style={e.gelo}>{videos.length} de 30 vídeos · {videos.filter(v=>v.status==='PUBLICADO').length} publicados</Text>
      <Botao titulo="Novo vídeo" desativado={videos.length>=30 || atualizando} aoTocar={()=>editar('NOVO')}/>
    </Surgir>
    {!!aviso && <Text accessibilityLiveRegion="polite" style={s.link}>{aviso}</Text>}
    {!videos.length && <View style={s.card}><Text style={s.nome}>Mostre as peças em movimento</Text>
      <Text style={s.miudo}>Comece com um vídeo vertical de até 30 segundos. Vincule produtos para o cliente ver os preços e comprar pelo Feed.</Text></View>}
    {videos.map(v=><View key={v.id} style={s.card}>
      <View style={s.linha}>
        {v.status==='PUBLICADO' && <Image style={e.capa} source={{uri:URL_API+'/feed/'+v.id+'/capa'}} accessibilityLabel="Capa do vídeo"/>}
        <View style={{flex:1,gap:5}}>
          <Text style={s.link}>{status[v.status]} · {v.produtos.length} {v.produtos.length===1?'produto':'produtos'}</Text>
          <Text style={s.nome} numberOfLines={4}>{v.descricao}</Text>
        </View>
      </View>
      <View style={s.opcoes}>
        {(Object.keys(medidas) as (keyof typeof medidas)[]).map(k=><View key={k} style={e.metrica}>
          <Text style={s.nome}>{Number(v[k]).toLocaleString('pt-BR')}{k==='conclusao'?'%':k==='mediaSegundos'?' s':''}</Text>
          <Text style={s.miudo}>{medidas[k]}</Text>
        </View>)}
      </View>
      {v.status==='BLOQUEADO' ? <Text style={s.miudo}>A moderação bloqueou este vídeo. A edição está suspensa.</Text> :
        excluir===v.id ? <>
          <Text style={s.nome}>Excluir definitivamente este vídeo?</Text>
          <Text style={s.miudo}>Para manter os dados, abra a edição e escolha arquivar.</Text>
          {!!erro && <Text accessibilityRole="alert" style={s.erro}>{erro}</Text>}
          <Botao titulo="Confirmar exclusão" variante="perigo" carregando={atualizando} aoTocar={remover}/>
          <Botao titulo="Cancelar" variante="secundario" desativado={atualizando} aoTocar={()=>selecionar('')}/>
        </> : <View style={s.linha}>
          <Botao estilo={{flex:1}} variante="secundario" titulo="Gerenciar" desativado={atualizando} aoTocar={()=>editar(v)}/>
          <Botao variante="texto" titulo="Excluir" desativado={atualizando} aoTocar={()=>{falha('');selecionar(v.id);}}/>
        </View>}
    </View>)}
  </ScrollView>;
}

function Previa({ midia, capa, definir }: { midia:Midia; capa:number; definir:(v:number)=>void }) {
  const foco = useIsFocused();
  const [falhou, erro] = useState(false);
  const [instante, atualizar] = useState(0);
  const player = useVideoPlayer(midia.uri,p=>{p.timeUpdateEventInterval=0.25;});
  useEffect(()=>{
    if (!foco) player.pause();
    const app = AppState.addEventListener('change', v=>{ if(v!=='active') player.pause(); });
    const status = player.addListener('statusChange', v=>erro(v.status==='error'));
    const tempo = player.addListener('timeUpdate', v=>atualizar(v.currentTime));
    return ()=>{ app.remove(); status.remove(); tempo.remove(); };
  },[foco,player]);
  function escolher(segundos:number) {
    player.pause();
    const alvo = Math.min(29.9, Math.max(0,player.duration-0.25), Math.max(0,segundos));
    const valor = Math.floor(alvo*10)/10;
    player.currentTime=valor;
    definir(valor);
  }
  return <View style={{gap:10}}>
    <VideoView style={e.video} player={player} contentFit="contain" nativeControls playsInline />
    {falhou && <Text style={s.erro}>Não foi possível reproduzir neste aparelho. Confira o arquivo ou escolha outro.</Text>}
    <Text style={s.nome}>Capa aos {capa.toFixed(1).replace('.',',')} s</Text>
    <View style={s.linha}>
      <Tocavel accessibilityRole="button" accessibilityLabel="Voltar meio segundo" estilo={s.chip} onPress={()=>escolher(capa-0.5)}><Text style={s.link}>−0,5 s</Text></Tocavel>
      <Botao variante="secundario" estilo={{flex:1}} titulo={`Usar ${instante.toFixed(1).replace('.',',')} s`} aoTocar={()=>escolher(player.currentTime)}/>
      <Tocavel accessibilityRole="button" accessibilityLabel="Avançar meio segundo" estilo={s.chip} onPress={()=>escolher(capa+0.5)}><Text style={s.link}>+0,5 s</Text></Tocavel>
    </View>
  </View>;
}

function Editor({ inicial, produtos, voltar }: { inicial:Publicacao|null; produtos:Produto[]; voltar:(mensagem?:string)=>Promise<void> }) {
  const [midia, arquivo] = useState<Midia>();
  const [capa, definirCapa] = useState(0);
  const [descricao, descrever] = useState(inicial?.descricao ?? '');
  const [ids, vincular] = useState((inicial?.produtos ?? []).filter(id=>produtos.some(p=>p.id===id)));
  const [termos, consentir] = useState(false);
  const [busca, filtrar] = useState('');
  const [quantidade, ampliar] = useState(12);
  const [aviso, avisar] = useState('');
  const [falha, erro] = useState('');
  const [ocupado, processar] = useState(false);
  const [escolhendo, escolher] = useState(false);
  const envio = useRef(false);
  useEffect(()=>()=>liberar(midia),[midia]);

  async function selecionar(gravar:boolean) {
    avisar(''); escolher(true);
    try {
      if (gravar) {
        if (!(await Picker.requestCameraPermissionsAsync()).granted) throw new Error('Permita o uso da câmera para filmar ou selecione um arquivo.');
        if (!(await requestRecordingPermissionsAsync()).granted) throw new Error('Permita gravar o áudio do vídeo ou selecione um arquivo.');
      }
      const opcoes:Picker.ImagePickerOptions = {
        mediaTypes:['videos'],videoMaxDuration:30,allowsMultipleSelection:false,
        videoQuality:Picker.UIImagePickerControllerQualityType.Medium,
        videoExportPreset:Picker.VideoExportPreset.MediumQuality,
      };
      const r = gravar ? await Picker.launchCameraAsync(opcoes) : await Picker.launchImageLibraryAsync(opcoes);
      if (r.canceled) return;
      const video = r.assets[0];
      try { conferirArquivo(video); }
      catch(e) { liberar(video); throw e; }
      arquivo(video); definirCapa(0); consentir(false);
    } catch (e) { avisar(mensagemDeErro(e)); }
    finally { escolher(false); }
  }

  const disponivel = (p:Produto) => p.disponivel && (!p.estoqueControlado ||
    Number(p.estoque)>0 || Object.values(p.estoqueVariacoes ?? {}).some(q=>q>0));
  const podePublicar = produtos.some(p=>ids.includes(p.id) && disponivel(p));
  const pronto = !!(inicial || midia) && !!descricao.trim() && termos && !escolhendo && !ocupado;
  const termo = busca.trim().toLowerCase();
  const opcoes = produtos.filter(p=>(p.nome+' '+(p.codigo??'')).toLowerCase().includes(termo));

  async function salvar(destino:Destino) {
    if (envio.current || !pronto || (destino==='PUBLICADO' && !podePublicar)) return;
    envio.current=true; processar(true); erro('');
    try {
      const dados = {descricao:descricao.trim(),produtos:ids,direitos:termos,status:destino};
      if (inicial) await chamar('PATCH',rota+'/'+inicial.id,dados);
      else if (midia) await chamar('POST',rota,{...dados,videoBase64:await lerArquivo(midia),capaEm:capa});
      await voltar(destino==='PUBLICADO'?'Vídeo publicado.':destino==='ARQUIVADO'?'Vídeo arquivado.':'Rascunho salvo.');
    } catch(e) {
      erro(mensagemDeErro(e));
    } finally { envio.current=false; processar(false); }
  }

  return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView contentContainerStyle={s.pagina} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={s.titulo}>{inicial?'Editar vídeo':'Novo vídeo'}</Text>
      {!inicial ? <Surgir estilo={s.card}>
        <Text style={s.nome}>1. Vídeo e capa</Text>
        <Text style={s.miudo}>MP4 ou MOV · até 12 MB e 30 segundos. Prefira o formato vertical. Escolha a capa antes de enviar.</Text>
        <View style={s.linha}>
          <Botao titulo="Escolher arquivo" variante="secundario" estilo={{flex:1}} desativado={escolhendo || ocupado} aoTocar={()=>selecionar(false)}/>
          {Platform.OS!=='web' && <Botao titulo="Gravar" variante="secundario" desativado={escolhendo || ocupado} aoTocar={()=>selecionar(true)}/>}
        </View>
        {!!aviso && <Text accessibilityRole="alert" style={s.erro}>{aviso}</Text>}
        {midia && <Previa key={midia.uri} midia={midia} capa={capa} definir={definirCapa}/>}
      </Surgir> : <View style={s.card}>
        <Text style={s.link}>{status[inicial.status]}</Text>
        <Text style={s.miudo}>Você pode editar o texto, as peças e a visibilidade. Para trocar o arquivo ou a capa, crie um novo vídeo.</Text>
      </View>}
      <View style={s.card}>
        <Text style={s.nome}>Descrição</Text>
        <TextInput style={[s.campo,{minHeight:96,textAlignVertical:'top'}]} multiline maxLength={600} value={descricao}
          onChangeText={descrever} editable={!ocupado} accessibilityLabel="Descrição do vídeo" placeholder="Fale sobre o corte, o tecido e como combinar as peças" placeholderTextColor={cores.textoSuave}/>
        <Text style={s.miudo}>{descricao.length}/600</Text>
      </View>
      <View style={s.card}>
        <Text style={s.nome}>Produtos vinculados · {ids.length}/8</Text>
        <Text style={s.miudo}>Vincule até oito produtos da sua loja. Para publicar, pelo menos um deve estar disponível.</Text>
        {!!ids.length && <View style={s.opcoes}>
          {ids.map(id=><Tocavel key={id} disabled={ocupado} accessibilityRole="button"
            accessibilityLabel={'Remover '+produtos.find(p=>p.id===id)?.nome}
            estilo={[s.chip,s.ativo,{maxWidth:'100%'}]} onPress={()=>vincular(ids.filter(i=>i!==id))}>
            <Text style={e.branco}>{produtos.find(p=>p.id===id)?.nome} ×</Text>
          </Tocavel>)}
        </View>}
        <TextInput style={s.campo} value={busca} onChangeText={v=>{filtrar(v);ampliar(12);}} placeholder="Buscar nome ou código" placeholderTextColor={cores.textoSuave} accessibilityLabel="Buscar produto"/>
        {opcoes.slice(0,quantidade).map(p=>{
          const marcado = ids.includes(p.id);
          const bloqueado = ocupado || (!marcado && ids.length===8);
          const uri = enderecoImagem(p.fotoUrl);
          return <Tocavel key={p.id} accessibilityRole="checkbox" accessibilityState={{checked:marcado,disabled:bloqueado}}
            estilo={[s.linha,{paddingVertical:4,opacity:bloqueado?0.55:1}]} disabled={bloqueado}
            onPress={()=>vincular(marcado?ids.filter(id=>id!==p.id):[...ids,p.id])}>
            {uri ? <Image source={{uri}} style={s.foto}/> : <Ionicons name="shirt-outline" color={cores.azul} size={34}/>}
            <View style={{flex:1}}>
              <Text style={s.nome}>{p.nome}</Text>
              <Text style={s.miudo}>{formatarReais(p.precoCentavos)}{disponivel(p)?'':' · indisponível'}</Text>
            </View>
            <Ionicons color={marcado?cores.azulEletrico:cores.textoSuave} size={25} name={marcado?'checkmark-circle':'ellipse-outline'}/>
          </Tocavel>;
        })}
        {opcoes.length>quantidade && <Botao titulo="Ver mais produtos" variante="texto" aoTocar={()=>ampliar(quantidade+12)}/>}
        {!opcoes.length && <Text style={s.miudo}>{produtos.length?'Nenhuma peça encontrada.':'Cadastre uma peça para publicar. Você já pode salvar o vídeo como rascunho.'}</Text>}
      </View>
      <View style={s.card}>
        <Tocavel accessibilityRole="checkbox" accessibilityState={{checked:termos}} disabled={ocupado} estilo={s.linha} onPress={()=>consentir(!termos)}>
          <Ionicons color={cores.azulEletrico} size={26} name={termos?'checkbox':'square-outline'}/>
          <Text style={[s.miudo,{flex:1,color:cores.azul}]}>Tenho autorização para publicar as imagens, a voz e a música deste vídeo.</Text>
        </Tocavel>
        {!!falha && <Text accessibilityRole="alert" style={s.erro}>{falha} Se a conexão caiu durante o envio, confira a lista antes de reenviar.</Text>}
        {ocupado && <Text accessibilityLiveRegion="polite" style={s.link}>{inicial?'Salvando alterações…':'Enviando e processando o vídeo. Aguarde nesta tela.'}</Text>}
        <Botao titulo={inicial?.status==='PUBLICADO'?'Salvar e manter publicado':'Publicar vídeo'} desativado={!pronto||!podePublicar} aoTocar={()=>salvar('PUBLICADO')}/>
        <Botao titulo="Salvar como rascunho" variante="secundario" desativado={!pronto} aoTocar={()=>salvar('RASCUNHO')}/>
        {inicial && <Botao titulo={inicial.status==='ARQUIVADO'?'Salvar e manter arquivado':'Arquivar vídeo'} variante="secundario" desativado={!pronto} aoTocar={()=>salvar('ARQUIVADO')}/>}
        <Botao titulo="Voltar sem salvar" variante="texto" desativado={ocupado || escolhendo} aoTocar={()=>voltar()}/>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const e=StyleSheet.create({
  destaque:{backgroundColor:cores.azul,borderRadius:22,padding:20,gap:14},
  branco:{color:cores.branco,fontWeight:'700'},
  gelo:{color:cores.azulTextoClaro,fontSize:14},
  video:{width:'100%',maxWidth:220,aspectRatio:9/16,alignSelf:'center',borderRadius:16,backgroundColor:cores.azulEscuro},
  capa:{width:62,height:92,borderRadius:10,backgroundColor:cores.azulClaro},
  metrica:{minWidth:'45%',flexGrow:1,backgroundColor:cores.fundoSecundario,padding:10,borderRadius:12},
});
