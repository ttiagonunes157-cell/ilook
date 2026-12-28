import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../src/componentes/Vidro';
import { mensagemDeErro } from '../src/api';
import { useSessao } from '../src/estado/sessao';
import { useLocalizacao } from '../src/estado/localizacao';
import { useCarrinho } from '../src/estado/carrinho';
import { useRecursos } from '../src/recursos';
import { Botao } from '../src/componentes/Botao';
import { RecorteFoto } from '../src/componentes/RecorteFoto';
import { ResultadosFoto } from '../src/componentes/ResultadosFoto';
import { Esqueleto, Surgir, Tocavel } from '../src/animacao';
import { INTEIRA, escolherFoto, liberarFoto, modos, procurarFoto,
  type Area, type Busca, type Filtros, type FotoLocal, type Sugestao } from '../src/buscaFoto';
import { tocarSom } from '../src/sons';

function Opcao({children, ativa, tocar}: {children:ReactNode; ativa?:boolean; tocar:()=>void}) {
  return <Tocavel accessibilityRole="button" accessibilityState={{selected:!!ativa}} onPress={tocar}
    estilo={[s.opcao,ativa && vidro.escuro]}>
    <Text style={[s.rotulo,ativa && {color:cores.branco}]}>{children}</Text>
  </Tocavel>;
}

function PainelFiltros({categorias, filtros:f, mudar}: {categorias:string[]; filtros:Filtros; mudar:(f:Filtros)=>void}) {
  return <Surgir><View style={s.filtros}>
    <View style={s.linha}>
      <View style={s.campo}>
        <Text style={s.rotulo}>Até R$</Text>
        <TextInput accessibilityLabel="Preço máximo em reais" style={s.input} value={f.preco??''} maxLength={10}
          keyboardType="decimal-pad" placeholder="99,90" placeholderTextColor={cores.textoSuave} onChangeText={preco=>mudar({...f,preco})}/>
      </View>
      <View style={s.campo}>
        <Text style={s.rotulo}>Tamanho</Text>
        <TextInput accessibilityLabel="Tamanho ou variação" style={s.input} value={f.tamanho??''} maxLength={60}
          placeholder="M, 40…" placeholderTextColor={cores.textoSuave} onChangeText={tamanho=>mudar({...f,tamanho})}/>
      </View>
    </View>
    <Text style={s.rotulo}>Categoria</Text>
    <View style={s.opcoes}>
      <Opcao ativa={!f.categoria} tocar={()=>mudar({...f,categoria:undefined})}>Todas</Opcao>
      {categorias.map(c => <Opcao key={c} ativa={f.categoria===c} tocar={()=>mudar({...f,categoria:c})}>{c}</Opcao>)}
    </View>
    <Text style={s.rotulo}>Distância em linha reta</Text>
    <Text style={s.dica}>Ao escolher um raio, você permite o uso da sua posição aproximada nesta busca.</Text>
    <View style={s.opcoes}>
      <Opcao ativa={!f.raioKm} tocar={()=>mudar({...f,raioKm:undefined})}>Sem GPS</Opcao>
      {[1,3,5,10,25,50].map(k => <Opcao key={k} ativa={f.raioKm===k} tocar={()=>mudar({...f,raioKm:k})}>{k} km</Opcao>)}
    </View>
    <Text style={s.rotulo}>Como receber</Text>
    <View style={s.opcoes}>
      <Opcao ativa={!f.modalidade} tocar={()=>mudar({...f,modalidade:undefined})}>Qualquer</Opcao>
      {(Object.keys(modos) as (keyof typeof modos)[]).map(m =>
        <Opcao key={m} ativa={f.modalidade===m} tocar={()=>mudar({...f,modalidade:m})}>{modos[m]}</Opcao>)}
    </View>
    <Text style={s.dica}>O frete e a disponibilidade no seu endereço serão confirmados ao finalizar o pedido.</Text>
    <Botao titulo="Limpar filtros" variante="texto" aoTocar={()=>mudar({})}/>
  </View></Surgir>;
}

function Pesquisa({codigo,nome}: {codigo:string;nome:string}) {
  const [foto,setFoto] = useState<FotoLocal>();
  const [area,setArea] = useState<Area>(INTEIRA);
  const [sugestoes,setSugestoes] = useState<Sugestao[]>([]);
  const [categorias,setCategorias] = useState<string[]>([]);
  const [filtros,setFiltros] = useState<Filtros>({});
  const [filtrando,setFiltrando] = useState(false);
  const [resposta,setResposta] = useState<Busca>();
  const [buscando,setBuscando] = useState(false);
  const [preparando,setPreparando] = useState(false);
  const [erro,setErro] = useState('');
  const operacao = useRef(0);
  const lista = useRef<ComponentRef<typeof ScrollView>>(null);
  const temFiltros = Object.values(filtros).some(Boolean);

  useEffect(() => () => { operacao.current++; },[]);
  useEffect(() => {
    if (!foto) return;
    const prazo = setTimeout(() => { limpar(); setErro('A prévia expirou. Selecione a foto de novo para buscar.'); }, 10*60_000);
    return () => { clearTimeout(prazo); liberarFoto(foto.uri); };
  },[foto]);

  function recortar(proxima: Area) { setArea(proxima); setResposta(undefined); setErro(''); }
  function limpar() {
    operacao.current++;
    setBuscando(false); setPreparando(false); setFoto(undefined); recortar(INTEIRA);
    setSugestoes([]); setFiltros({}); setFiltrando(false); setCategorias([]);
  }

  async function escolher(camera:boolean) {
    const id = ++operacao.current;
    setPreparando(true); setErro('');
    try {
      const nova = await escolherFoto(camera);
      if (nova && operacao.current!==id) liberarFoto(nova.uri);
      else if (nova) setFoto(nova);
    } catch (e) {
      if (operacao.current===id) setErro(e instanceof Error && /^(Autorize|Não foi possível preparar)/.test(e.message)
        ? e.message : 'Não foi possível abrir o seletor. Tente uma foto da galeria.');
    } finally { if (operacao.current===id) setPreparando(false); }
  }

  async function buscar() {
    if (!foto || buscando) return;
    const id = ++operacao.current;
    const atual = () => operacao.current===id;
    setResposta(undefined); setErro(''); setBuscando(true); setFiltrando(false);
    lista.current?.scrollTo({y:0,animated:false});
    try {
      const r = await procurarFoto(foto,area,codigo,filtros,atual);
      if (!atual() || !r) return;
      setResposta(r); setCategorias(r.categorias);
      if (r.resultados.length > 0 || r.alternativas.length > 0) void tocarSom('cli_busca_foto_encontrada');
      if (area===INTEIRA || !sugestoes.length) {
        setSugestoes(r.regioes.map(a => ({cor:a.cor,x:area.x+a.x*area.largura,y:area.y+a.y*area.altura,
          largura:area.largura*a.largura,altura:area.altura*a.altura})));
      }
    } catch(e) { if (atual()) setErro(mensagemDeErro(e)); }
    finally { if (atual()) setBuscando(false); }
  }

  const info = resposta?.caracteristicas;
  const itens = resposta?.resultados.length ? resposta.resultados : resposta?.alternativas ?? [];
  return <ScrollView ref={lista} style={s.tela} contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
    <View style={s.linha}>
      <Ionicons name="location-outline" size={20} color={cores.azulEletrico}/>
      <Text style={[s.rotulo,{flex:1}]}>{nome}</Text>
      <Tocavel accessibilityRole="button" onPress={()=>router.push('/localizacao')} estilo={s.link}>
        <Text style={s.azul}>Trocar cidade</Text>
      </Tocavel>
    </View>
    {!foto ? <Surgir><View style={s.inicio}>
      <View style={s.hero}>
        <View style={s.icone}><Ionicons name="scan-outline" size={70} color={cores.branco}/>
          <Ionicons name="shirt" size={29} style={{position:'absolute'}} color={cores.branco}/></View>
        <Text style={s.titulo}>Viu um look que amou?</Text>
        <Text style={s.subtitulo}>Escolha a foto, marque a peça e veja opções parecidas nas lojas da sua cidade.</Text>
      </View>
      {preparando ? <ActivityIndicator accessibilityLabel="Preparando imagem" color={cores.azulEletrico}/> :
        ([true,false] as const).map(camera=>
          <Tocavel key={String(camera)} accessibilityRole="button" onPress={()=>void escolher(camera)} estilo={[s.acao,camera && vidro.escuro]}>
            <Ionicons name={camera ? 'camera-outline':'images-outline'} size={23} color={camera ? cores.branco:cores.azul}/>
            <Text style={[s.rotulo,camera && {color:cores.branco}]}>{camera ? 'Tirar foto' : 'Galeria ou captura de tela'}</Text>
          </Tocavel>)}
      <Text style={s.dica}>Uma peça bem iluminada em um fundo simples ajuda a comparar cores, texturas e formas.</Text>
    </View></Surgir> : <>
      <RecorteFoto foto={foto} area={area} alterar={recortar} sugestoes={sugestoes} buscando={buscando}/>
      <View style={s.linha}>
        <Text style={[s.dica,{flex:1}]}>{buscando ? 'Comparando com o catálogo…' : 'Arraste os dois cantos para ajustar o recorte.'}</Text>
        <Tocavel accessibilityRole="button" onPress={limpar} estilo={s.link}><Text style={s.azul}>Remover foto</Text></Tocavel>
      </View>
      {!buscando && <>
        {(sugestoes.length>0 || area!==INTEIRA) && <View style={s.opcoes}>
          <Opcao ativa={area===INTEIRA} tocar={()=>recortar(INTEIRA)}>Foto toda</Opcao>
          {sugestoes.map((a,i)=><Opcao key={i} ativa={area===a} tocar={()=>recortar(a)}>{i+1} · {a.cor}</Opcao>)}
        </View>}
        {categorias.length>0 && <Tocavel accessibilityRole="button" accessibilityState={{expanded:filtrando}} estilo={s.linha}
          onPress={()=>setFiltrando(!filtrando)}>
          <Ionicons name="options-outline" size={21} color={cores.azul}/>
          <Text style={[s.rotulo,{flex:1}]}>{temFiltros ? 'Filtros selecionados' : 'Filtrar resultados'}</Text>
          <Ionicons name={filtrando?'chevron-up':'chevron-down'} size={19} color={cores.azul}/>
        </Tocavel>}
        {filtrando && <PainelFiltros categorias={categorias} filtros={filtros} mudar={f=>{setFiltros(f); setResposta(undefined); setErro('');}}/>}
        <Botao titulo={filtrando?'Aplicar e buscar':'Buscar peças'} aoTocar={()=>void buscar()}/>
      </>}
      {buscando && <View style={s.linha}>{[0,1].map(i=><View key={i} style={s.campo}>
        <Esqueleto altura={145}/><Esqueleto altura={16} largura="85%"/><Esqueleto altura={14} largura="55%"/>
      </View>)}</View>}
    </>}
    {!!erro && <Text accessibilityRole="alert" style={s.erro}>{erro}</Text>}
    {!!resposta && !!info && <>
      <Text style={s.dica}>{[info.cor,info.textura,info.formato].join(' · ')}</Text>
      {!!info.pista && <Text style={s.dica}>Sugestão do catálogo · {[info.pista.tipo ?? info.pista.categoria,info.pista.estilo].filter(Boolean).join(' · ')}</Text>}
      {resposta.indexacaoPendente && <Text style={s.dica}>Ainda estamos processando algumas fotos das lojas. Tente de novo em instantes para incluir mais itens.</Text>}
      {!resposta.resultados.length && <Text style={s.dica}>Nenhuma peça suficientemente parecida. Tente um recorte mais justo ou altere os filtros.</Text>}
      {!!itens.length && <>
        <Text style={s.secao}>{resposta.resultados.length ? 'Peças semelhantes' : 'Outras opções da cidade'}</Text>
        <ResultadosFoto itens={itens} tamanho={filtros.tamanho}/>
      </>}
    </>}
    <View style={s.linha}>
      <Ionicons name="shield-checkmark-outline" size={19} color={cores.textoSuave}/>
      <Text style={[s.dica,{flex:1}]}>Ao buscar, só o recorte vai para o iLook. A imagem é descartada após a análise e não é usada para treinamento. A prévia expira após 10 minutos com o app aberto.</Text>
    </View>
  </ScrollView>;
}

export default function BuscaFoto() {
  const {foto} = useRecursos();
  const {usuario} = useSessao();
  const {preferencia} = useLocalizacao();
  const {quantidadeTotal} = useCarrinho();
  return <>
    <Stack.Screen options={{title:'Encontre pela foto',headerRight:()=>(
      <Tocavel accessibilityRole="button" accessibilityLabel={'Carrinho com '+quantidadeTotal+' itens'} onPress={()=>router.push('/carrinho')} estilo={s.linha}>
        <Ionicons name="cart-outline" size={24} color={cores.azul}/>{!!quantidadeTotal && <Text style={s.azul}>{quantidadeTotal}</Text>}
      </Tocavel>)}}/>
    {foto && usuario && preferencia ? <Pesquisa key={usuario.id+preferencia.municipio.codigo} codigo={preferencia.municipio.codigo} nome={preferencia.municipio.nome}/> :
      <View style={s.centro}>
        <Ionicons name="scan-outline" size={52} color={cores.azulEletrico}/>
        <Text style={s.secao}>{!foto ? 'Busca por foto indisponível' : !usuario ? 'Entre para buscar por foto' : 'Onde você quer procurar?'}</Text>
        {foto && <Text style={[s.dica,{textAlign:'center',maxWidth:310}]}>{!usuario
          ? 'Use uma foto ou um print e recorte a peça que procura. A imagem é usada só nessa busca.'
          : 'Selecione a cidade onde quer encontrar peças semelhantes.'}</Text>}
        {foto && <Botao titulo={!usuario ? 'Entrar':'Escolher cidade'} aoTocar={()=>router.push(!usuario ?
          {pathname:'/entrar',params:{voltar:'/busca-foto'}} : '/localizacao')}/>}
      </View>}
  </>;
}

const s = StyleSheet.create({
  tela:{backgroundColor:cores.branco,flex:1},
  centro:{backgroundColor:cores.branco,flex:1,padding:24,alignItems:'center',justifyContent:'center',gap:18},
  conteudo:{width:'100%',maxWidth:600,alignSelf:'center',paddingHorizontal:20,paddingBottom:50,gap:12},
  inicio:{gap:16},
  hero:{borderRadius:raio.lg,padding:24,alignItems:'center',backgroundColor:cores.azul,gap:12},
  icone:{width:96,height:96,borderRadius:48,alignItems:'center',justifyContent:'center',backgroundColor:cores.azulEletrico,marginVertical:8},
  titulo:{fontSize:fonte.titulo,fontWeight:'800',color:cores.branco,textAlign:'center'},
  subtitulo:{color:cores.branco,fontSize:fonte.normal,lineHeight:22,textAlign:'center'},
  linha:{flexDirection:'row',alignItems:'center',gap:10,minHeight:44},
  acao:{ ...vidro.secundario, flexDirection:'row', alignItems:'center', justifyContent:'center', gap:10, minHeight:54, borderRadius:raio.pilula },
  link:{minHeight:44,justifyContent:'center'},
  dica:{color:cores.textoSuave,fontSize:fonte.pequena,lineHeight:19},
  erro:{color:cores.erro,fontSize:fonte.normal},
  rotulo:{color:cores.azul,fontWeight:'700',fontSize:fonte.normal},
  secao:{color:cores.azul,fontWeight:'800',fontSize:fonte.titulo},
  azul:{color:cores.azulEletrico,fontWeight:'700',fontSize:fonte.pequena},
  opcoes:{flexDirection:'row',flexWrap:'wrap',gap:6},
  opcao:{ ...vidro.claro, borderRadius:raio.pilula, paddingHorizontal:13, paddingVertical:11 },
  filtros:{gap:12},
  campo:{flex:1,gap:8},
  input:{padding:12,color:cores.azul,borderRadius:raio.md,borderWidth:1,borderColor:cores.borda,fontSize:fonte.normal},
});
