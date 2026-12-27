import { useRef, useState } from 'react';
import { Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { cores } from '@ilook/ui';
import { chamar, mensagemDeErro } from '../api';
import { ListaEsqueleto, Surgir } from '../animacao';
import { Botao } from '../componentes/Botao';
import { Campo } from '../componentes/Campo';
import { ErroCarregar } from '../componentes/Carregando';
import { Confirmacao } from '../componentes/Confirmacao';
import { QrCode } from '../componentes/QrCode';
import { usarDados } from '../usarDados';
import { Destaque, dia, estados, hora, s, sucesso, type Reserva } from './ui';

function Validacao({r,ocupado,validar}:{r:Reserva;ocupado:boolean;validar:(codigo:string)=>void}) {
  const [permissao,pedir] = useCameraPermissions();
  const [camera,abrir] = useState(false);
  const [pin,digitar] = useState('');
  const [erro,avisar] = useState('');
  const lendo = useRef(false);
  async function ativar() {
    avisar('');
    try {
      if (!permissao?.granted && !(await pedir()).granted) { avisar('Sem acesso à câmera. Digite o código do cliente.'); return; }
      lendo.current=true;
      abrir(true);
    } catch { avisar('Câmera indisponível. Use o código de oito dígitos.'); }
  }
  function ler(data:string) {
    if (!lendo.current) return;
    lendo.current=false;
    abrir(false);
    const partes = data.split(':');
    if (partes.length!==4 || partes[0]!=='ilook' || partes[1]!=='reserva' || partes[2]!==r.id || !/^\d{8}$/.test(partes[3])) {
      avisar('QR diferente. Confira a referência da reserva e tente de novo.');
      return;
    }
    validar(data);
  }
  return <View style={s.divisor}>
    <Text style={s.forte}>Registrar presença</Text>
    <Text style={s.nota}>A validação abre 15 minutos antes da visita. Peça ao cliente para mostrar o QR ou o código.</Text>
    {camera ? <>
      <CameraView style={{height:250}} facing="back" onBarcodeScanned={e=>ler(e.data)} barcodeScannerSettings={{barcodeTypes:['qr']}}
        onMountError={()=>{abrir(false);avisar('Câmera indisponível. Digite o código.');}}/>
      <Botao titulo="Fechar câmera" variante="texto" aoTocar={()=>{lendo.current=false;abrir(false);}}/>
    </> : <>
      {Platform.OS!=='web' && <Botao titulo="Ler QR Code" variante="secundario" desativado={ocupado} aoTocar={ativar}/>}
      <Campo rotulo="Código de oito dígitos" teclado="number-pad" senha valor={pin} aoMudar={v=>digitar(v.replace(/\D/g,'').slice(0,8))}/>
      <Botao titulo="Validar e registrar presença" desativado={ocupado||pin.length!==8} aoTocar={()=>{validar(pin);digitar('');}}/>
    </>}
    {!!erro && <Text accessibilityRole="alert" style={s.erro}>{erro}</Text>}
  </View>;
}

function Cartao({r,loja,recarregar}:{r:Reserva;loja:boolean;recarregar:()=>Promise<void>}) {
  const [falha,avisar] = useState('');
  const [ocupado,enviando] = useState(false);
  const [historico,mostrar] = useState(false);
  const [codigo,exibir] = useState(false);
  const [validacao,conferir] = useState(false);
  const [decisao,confirmar] = useState<{acao:string;titulo:string;texto:string}>();
  const pendente = r.estado==='AGUARDANDO';
  const aprovada = r.estado==='CONFIRMADA' || r.estado==='PRONTA';
  const validade = pendente ? r.inicio : r.fim;
  async function executar(acao:string,codigo?:string) {
    if (ocupado) return;
    confirmar(undefined);
    enviando(true);
    avisar('');
    try {
      const prova = codigo?.startsWith('ilook:reserva:') ? {qr:codigo} : {codigo};
      await chamar('POST',(loja?'/minha-loja':'')+'/reservas/'+r.id+'/acao',{acao,versao:r.versao,...prova});
      sucesso();
      conferir(false);
    } catch (e) { avisar(mensagemDeErro(e)); }
    finally { await recarregar(); enviando(false); }
  }
  const recusar = loja && pendente;
  return <Surgir estilo={s.card}>
    <View style={s.linha}>
      <Ionicons name="calendar-outline" size={19} color={cores.azulEletrico}/>
      <Text style={s.azul}>{estados[r.estado]}</Text>
      <Text style={s.nota}>#{r.id.slice(0,8).toUpperCase()}</Text>
    </View>
    <Text style={s.secao}>{r.produto}</Text>
    <Text style={s.forte}>{r.tamanho} · {r.cor}</Text>
    <View style={s.faixa}>
      <Text style={s.forte}>{dia(r.inicio)} · {hora(r.inicio)} às {hora(r.fim)}</Text>
      <Text style={s.nota}>Horário de Brasília</Text>
      {(pendente || aprovada) && <Text style={s.nota}>{pendente?'Aprovação até':'Válida até'} {hora(validade)} de {dia(validade)}</Text>}
    </View>
    {!loja && <>
      <Text style={s.forte}>{r.loja}</Text>
      <Text style={s.nota}>{r.endereco}</Text>
      <Botao titulo="Abrir localização da loja" variante="texto" aoTocar={()=>{
        Linking.openURL('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(r.endereco))
          .catch(()=>avisar('Não foi possível abrir o mapa. Confira o endereço acima.'));
      }}/>
      {r.codigo && <>
        <Botao titulo={codigo?'Ocultar código':'Mostrar QR e código'} aoTocar={()=>exibir(!codigo)}/>
        {codigo && <View style={s.divisor}>
          <Text style={s.nota}>Apresente somente na loja. O código é de uso único.</Text>
          <QrCode texto={`ilook:reserva:${r.id}:${r.codigo}`} tamanho={205} rotulo="QR Code de presença na reserva"/>
          <Text style={s.codigo}>{r.codigo}</Text>
        </View>}
      </>}
      {r.reagendar && <Botao titulo="Reagendar visita" variante="secundario" aoTocar={()=>router.push({
        pathname:'/reservar',params:{reservaId:r.id,produtoId:r.produtoId,versao:String(r.versao),anterior:r.inicio}
      })}/>}
    </>}
    {loja && <>
      {pendente && <Botao titulo="Aprovar reserva" carregando={ocupado} aoTocar={()=>executar('APROVAR')}/>}
      {r.estado==='CONFIRMADA' && <Botao titulo="Marcar como pronta" desativado={ocupado} aoTocar={()=>executar('PRONTA')}/>}
      {aprovada && (validacao ? <Validacao r={r} ocupado={ocupado} validar={pin=>executar('PRESENTE',pin)}/> :
        <Botao titulo="Validar presença" variante="secundario" aoTocar={()=>conferir(true)}/>)}
      {r.estado==='PRESENTE' && <>
        <Botao titulo="Registrar compra na loja" desativado={ocupado}
          aoTocar={()=>confirmar({acao:'COMPRAR',titulo:'Registrar compra',texto:'Confirme apenas se a venda já ocorreu na loja. O iLook não fará cobrança nem dará outra baixa no estoque.'})}/>
        <Botao titulo="Finalizar sem compra" variante="secundario" desativado={ocupado}
          aoTocar={()=>confirmar({acao:'SEM_COMPRA',titulo:'Finalizar sem compra',texto:'A peça voltará ao estoque disponível. Confira se foi devolvida.'})}/>
      </>}
    </>}
    {r.cancelar && <Botao titulo={recusar?'Recusar solicitação':'Cancelar reserva'} variante="texto" desativado={ocupado}
      aoTocar={()=>confirmar({acao:recusar?'RECUSAR':'CANCELAR',titulo:recusar?'Recusar solicitação':'Cancelar reserva',texto:'A peça e o horário serão liberados. Esta ação não pode ser desfeita.'})}/>}
    {!!falha && <Text accessibilityRole="alert" style={s.erro}>{falha}</Text>}
    <Botao titulo={historico?'Ocultar histórico':'Ver histórico'} variante="texto" aoTocar={()=>mostrar(!historico)}/>
    {historico && r.historico.map((h,i)=><View key={i} style={s.divisor}>
      <Text style={s.forte}>{h.evento==='RECUSAR'?'Recusada pela loja':h.evento==='REAGENDAR'?'Reagendada para '+dia(h.inicio)+' às '+hora(h.inicio):estados[h.estado]}</Text>
      <Text style={s.nota}>{dia(h.em)} às {hora(h.em)} · {h.ator==='CLIENTE'?'Cliente':h.ator==='LOJA'?'Loja':'iLook'}</Text>
    </View>)}
    <Confirmacao visivel={!!decisao} titulo={decisao?.titulo??''} mensagem={decisao?.texto??''} confirmar="Confirmar"
      perigo={decisao?.acao==='CANCELAR'||decisao?.acao==='RECUSAR'} aoCancelar={()=>confirmar(undefined)}
      aoConfirmar={()=>{if(decisao) void executar(decisao.acao);}}/>
  </Surgir>;
}

export function ListaReservas({loja=false,configurar}:{loja?:boolean;configurar?:()=>void}) {
  const [pagina,ir] = useState(0);
  return <Pagina key={pagina} pagina={pagina} ir={ir} loja={loja} configurar={configurar}/>;
}
function Pagina({pagina,ir,loja,configurar}:{pagina:number;ir:(n:number)=>void;loja:boolean;configurar?:()=>void}) {
  const {reservaId} = useLocalSearchParams<{reservaId?:string}>();
  const url = (loja?'/minha-loja':'')+'/reservas?pagina='+pagina;
  const {dados,erro,recarregar} = usarDados(()=>chamar<{itens:Reserva[];mais:boolean}>('GET',url),[url],30000);
  if (!dados) return erro ? <ErroCarregar mensagem={erro} tentar={recarregar}/> : <ListaEsqueleto comFoto={false}/>;
  const itens = [...dados.itens].sort((a,b)=>Number(b.id===reservaId)-Number(a.id===reservaId));
  return <ScrollView style={s.tela} contentContainerStyle={s.area} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={false} onRefresh={recarregar}/>}>
    <Destaque titulo={loja?'Reservas da loja':'Minhas reservas'}
      texto={loja?'Organize o provador e acompanhe as visitas.':'Sua peça separada na loja, sem compromisso de compra.'}/>
    {configurar && <Botao titulo="Configurar agenda e produtos" aoTocar={configurar}/>}
    {!!erro && <Text accessibilityRole="alert" style={s.erro}>{erro}</Text>}
    <Botao titulo="Atualizar reservas" variante="texto" aoTocar={recarregar}/>
    {!itens.length && <View style={s.card}>
      <Text style={s.secao}>Nenhuma reserva por aqui</Text>
      <Text style={s.nota}>{loja?'Ative a agenda e selecione as peças que podem ser experimentadas.':'Procure o botão “Reservar para experimentar” nas peças disponíveis.'}</Text>
      {!loja && <Botao titulo="Explorar produtos" aoTocar={()=>router.navigate('/')}/>}
    </View>}
    {itens.map(r=><Cartao key={r.id+'-'+r.versao} r={r} loja={loja} recarregar={recarregar}/>)}
    {pagina>0 && <Botao titulo="Página anterior" variante="secundario" aoTocar={()=>ir(pagina-1)}/>}
    {dados.mais && <Botao titulo="Próxima página" aoTocar={()=>ir(pagina+1)}/>}
  </ScrollView>;
}
