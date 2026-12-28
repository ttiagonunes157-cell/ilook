import { useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { chamar, mensagemDeErro } from '../src/api';
import { ListaEsqueleto, Surgir } from '../src/animacao';
import { Botao } from '../src/componentes/Botao';
import { ErroCarregar } from '../src/componentes/Carregando';
import { Confirmacao } from '../src/componentes/Confirmacao';
import { useSessao } from '../src/estado/sessao';
import { useRecursos } from '../src/recursos';
import { usarDados } from '../src/usarDados';
import { Destaque, Escolha, dia, hora, s, sucesso, type Agenda } from '../src/reservas/ui';
import { tocarSom } from '../src/sons';

export default function Reservar() {
  const { usuario, carregando } = useSessao();
  const { reservas } = useRecursos();
  const params = useLocalSearchParams<{produtoId:string;variacao?:string;reservaId?:string;versao?:string;anterior?:string}>();
  if (carregando) return <ListaEsqueleto comFoto={false}/>;
  if (!usuario || !reservas || !params.produtoId) return <View style={s.area}><Text style={s.nota}>Reservas indisponíveis para esta conta.</Text></View>;
  return <Selecao key={usuario.id+params.produtoId+params.reservaId} {...params}/>;
}

function Selecao({produtoId,variacao,reservaId,versao,anterior}:{produtoId:string;variacao?:string;reservaId?:string;versao?:string;anterior?:string}) {
  const endpoint = '/produtos/'+encodeURIComponent(produtoId)+'/reservas'+(reservaId?'?reservaId='+encodeURIComponent(reservaId):'');
  const {dados:d,erro,recarregar} = usarDados(()=>chamar<Agenda>('GET',endpoint),[endpoint]);
  const [v,selecionar] = useState(variacao || undefined);
  const [data,definirDia] = useState('');
  const [horario,definirHora] = useState('');
  const [confirmar,exibir] = useState(false);
  const [ocupado,enviando] = useState(false);
  const [falha,avisar] = useState('');
  // Mesma chave no retry do mesmo pedido, inclusive se a resposta se perder.
  const pedido = useRef({escolha:'',chave:''});
  if (!d) return erro ? <ErroCarregar mensagem={erro} tentar={recarregar}/> : <ListaEsqueleto comFoto={false}/>;
  if (!d.elegivel) return <View style={s.area}><Text style={s.nota}>Esta peça não está disponível para reserva agora.</Text><Botao titulo="Minhas reservas" aoTocar={()=>router.replace('/reservas')}/></View>;
  const opcao = d.opcoes.length === 1 ? d.opcoes[0] : d.opcoes.find(o=>o.variacao===v);
  const horas = d.horarios.filter(x=>x!==anterior);
  const dias = [...new Set(horas.map(dia))];
  const diaAtivo = dias.includes(data) ? data : dias[0];
  const inicio = horas.find(x=>x===horario && dia(x)===diaAtivo);
  async function enviar() {
    exibir(false);
    if (!opcao || !inicio || ocupado) return;
    enviando(true); avisar('');
    const escolha = JSON.stringify([opcao,inicio]);
    if (escolha!==pedido.current.escolha) pedido.current = { escolha, chave:`visita-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    try {
      const r = reservaId
        ? await chamar<{id:string}>('POST','/reservas/'+encodeURIComponent(reservaId)+'/acao',{acao:'REAGENDAR',versao:Number(versao),inicio})
        : await chamar<{id:string}>('POST','/reservas',{produtoId,...opcao,inicio,chave:pedido.current.chave});
      sucesso();
      void tocarSom('cli_reserva_confirmada');
      router.replace({ pathname:'/reservas',params:{reservaId:r.id} });
    } catch (e) { avisar(mensagemDeErro(e)); }
    finally { enviando(false); }
  }
  return <ScrollView style={s.tela} contentContainerStyle={s.area}>
    <Stack.Screen options={{title:reservaId?'Reagendar visita':'Reservar para experimentar'}}/>
    <Destaque titulo={d.produto} texto={d.loja+' · '+d.endereco}/>
    <Surgir estilo={s.card}>
      <Text style={s.secao}>Tamanho e cor</Text>
      <View style={s.linha}>{d.opcoes.map(o=><Escolha key={o.variacao??'unica'} texto={o.tamanho+' · '+o.cor} ativa={opcao===o} tocar={()=>selecionar(o.variacao??undefined)}/>)}</View>
      <Text style={s.nota}>Uma unidade reservada. Experimente na loja e decida se quer comprar.</Text>
    </Surgir>
    <Surgir ordem={1} estilo={s.card}>
      <Text style={s.secao}>Escolha sua visita</Text>
      <Text style={s.nota}>{d.duracao} minutos · Horário de Brasília</Text>
      {dias.length ? <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
          {dias.map(x=><Escolha key={x} ativa={x===diaAtivo} texto={x} tocar={()=>{definirDia(x);definirHora('');}}/>)}
        </ScrollView>
        <View style={s.linha}>{horas.filter(x=>dia(x)===diaAtivo).map(x=><Escolha key={x} ativa={inicio===x} texto={hora(x)} tocar={()=>definirHora(x)}/>)}</View>
      </> : <Text style={s.nota}>Sem outros horários disponíveis nos próximos sete dias.</Text>}
      <Botao titulo="Atualizar horários" variante="texto" aoTocar={()=>{avisar('');void recarregar();}}/>
    </Surgir>
    <View style={s.faixa}>
      <Text style={s.forte}>{d.automatica?'Confirmação automática':'A loja vai analisar sua solicitação'}</Text>
      <Text style={s.nota}>A reserva é gratuita. {reservaId?'O código anterior perderá a validade.':'Acompanhe em Minhas reservas.'}</Text>
    </View>
    {!!(erro||falha) && <Text accessibilityRole="alert" style={s.erro}>{erro||falha}</Text>}
    <Botao titulo={reservaId?'Reagendar visita':'Confirmar reserva'} carregando={ocupado} desativado={!inicio || !opcao} aoTocar={()=>exibir(true)}/>
    <Botao titulo="Minhas reservas" variante="texto" aoTocar={()=>router.replace('/reservas')}/>
    <Confirmacao visivel={confirmar} titulo={reservaId?'Alterar horário?':'Confirmar sua visita?'}
      mensagem={inicio && opcao ? `${d.produto} · ${opcao.tamanho} · ${opcao.cor}\n${d.loja}\n${dia(inicio)} às ${hora(inicio)} (Brasília)` : ''}
      confirmar="Confirmar" aoCancelar={()=>exibir(false)} aoConfirmar={enviar}/>
  </ScrollView>;
}
