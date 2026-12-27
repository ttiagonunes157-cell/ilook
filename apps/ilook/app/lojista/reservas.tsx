import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { cores } from '@ilook/ui';
import { chamar, mensagemDeErro } from '../../src/api';
import { ListaEsqueleto, Surgir } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { useSessao } from '../../src/estado/sessao';
import { useRecursos } from '../../src/recursos';
import { usarDados } from '../../src/usarDados';
import { ListaReservas } from '../../src/reservas/ListaReservas';
import { Destaque, s, sucesso, type Opcao } from '../../src/reservas/ui';

type Janela = { fechado:boolean; abre:string; fecha:string };
type Regras = { ativa:boolean; automatica:boolean; reagendar:boolean; capacidade:number; duracao:number; agenda:Record<string,Janela> };
type Produto = { id:string; nome:string; variantes:(string|null)[]; opcoes:Opcao[] };
type Config = { regras:Regras; produtos:Produto[] };
const url = '/minha-loja/reservas/config';
const dias:Record<string,string> = {seg:'Segunda',ter:'Terça',qua:'Quarta',qui:'Quinta',sex:'Sexta',sab:'Sábado',dom:'Domingo'};

export default function ReservasDaLoja() {
  const { usuario,carregando } = useSessao();
  const { reservas,pendenciaLoja } = useRecursos();
  const [editar,configurar] = useState(false);
  if (carregando) return <ListaEsqueleto comFoto={false}/>;
  if (!usuario?.loja || usuario.loja.membro || (!reservas&&!pendenciaLoja)) return <View style={s.area}>
    <Text style={s.nota}>Recurso disponível para o titular de uma loja com reservas habilitadas no iLook.</Text>
  </View>;
  return editar && reservas ? <Preferencias key={usuario.id} voltar={()=>configurar(false)}/> :
    <ListaReservas key={usuario.id} loja configurar={reservas?()=>configurar(true):undefined}/>;
}
function Preferencias({voltar}:{voltar:()=>void}) {
  const {dados,erro,recarregar} = usarDados(()=>chamar<Config>('GET',url),[]);
  if (!dados) return erro ? <ErroCarregar mensagem={erro} tentar={recarregar}/> : <ListaEsqueleto comFoto={false}/>;
  return <ScrollView style={s.tela} contentContainerStyle={s.area} keyboardShouldPersistTaps="handled">
    <Botao titulo="Voltar às reservas" variante="texto" aoTocar={voltar}/>
    <Destaque titulo="Seu provador" texto="Escolha os horários da semana e as peças para experimentar. Salve cada seção separadamente."/>
    <Agenda inicial={dados.regras}/>
    <Catalogo produtos={dados.produtos}/>
    <Botao titulo="Voltar às reservas" variante="secundario" aoTocar={voltar}/>
  </ScrollView>;
}
function Alternar({texto,ativo,mudar}:{texto:string;ativo:boolean;mudar:(v:boolean)=>void}) {
  return <View style={s.linha}>
    <Text style={[s.forte,{flex:1}]}>{texto}</Text>
    <Switch accessibilityLabel={texto} trackColor={{true:cores.azulEletrico}} value={ativo} onValueChange={mudar}/>
  </View>;
}
function Salvar({corpo,titulo,salvo}:{corpo:unknown;titulo:string;salvo?:()=>void}) {
  const [ocupado,enviando] = useState(false);
  const [erro,avisar] = useState('');
  const [ultima,lembrar] = useState('');
  async function enviar() {
    enviando(true); avisar('');
    try {
      await chamar('PUT',url,corpo);
      sucesso(); lembrar(JSON.stringify(corpo)); salvo?.();
    } catch (e) { avisar(mensagemDeErro(e)); }
    finally { enviando(false); }
  }
  return <>
    {!!erro && <Text accessibilityRole="alert" style={s.erro}>{erro}</Text>}
    {!erro && ultima===JSON.stringify(corpo) && <Text accessibilityLiveRegion="polite" style={s.azul}>Alterações salvas.</Text>}
    <Botao titulo={titulo} carregando={ocupado} aoTocar={enviar}/>
  </>;
}
function Agenda({inicial}:{inicial:Regras}) {
  const [r,definir] = useState(inicial);
  const mudar = (patch:Partial<Regras>)=>definir(atual=>({...atual,...patch}));
  const horario = (d:string,patch:Partial<Janela>)=>mudar({agenda:{...r.agenda,[d]:{...r.agenda[d],...patch}}});
  return <Surgir estilo={s.card}>
    <Text style={s.secao}>Agenda de visitas</Text>
    <Alternar texto="Aceitar novas reservas" ativo={r.ativa} mudar={ativa=>mudar({ativa})}/>
    <Alternar texto="Confirmar automaticamente" ativo={r.automatica} mudar={automatica=>mudar({automatica})}/>
    <Alternar texto="Permitir reagendamento" ativo={r.reagendar} mudar={reagendar=>mudar({reagendar})}/>
    <Text style={s.nota}>Desativar a agenda preserva as reservas existentes. Horários de Brasília, por sete dias a partir de hoje.</Text>
    <Campo rotulo="Duração em minutos (15 a 120)" valor={String(r.duracao||'')} aoMudar={v=>mudar({duracao:Number(v.replace(/\D/g,'').slice(0,3))})} teclado="number-pad"/>
    <Campo rotulo="Atendimentos simultâneos (1 a 30)" valor={String(r.capacidade||'')} aoMudar={v=>mudar({capacidade:Number(v.replace(/\D/g,'').slice(0,2))})} teclado="number-pad"/>
    {Object.entries(dias).map(([d,nome])=><View key={d} style={s.divisor}>
      <Alternar texto={nome} ativo={!r.agenda[d].fechado} mudar={v=>horario(d,{fechado:!v})}/>
      {!r.agenda[d].fechado && <View style={s.linha}>
        {(['abre','fecha'] as const).map(k=><View key={k} style={{flex:1}}>
          <Campo rotulo={k==='abre'?'Das':'Até'} valor={r.agenda[d][k]} teclado="number-pad" placeholder="00:00" aoMudar={v=>{
            const t=v.replace(/\D/g,'').slice(0,4);
            horario(d,{[k]:t.length>2?t.slice(0,2)+':'+t.slice(2):t});
          }}/>
        </View>)}
      </View>}
    </View>)}
    <Salvar titulo="Salvar agenda" corpo={r}/>
  </Surgir>;
}
function Catalogo({produtos}:{produtos:Produto[]}) {
  const [lista,atualizar] = useState(produtos);
  const [filtro,filtrar] = useState('');
  const [id,selecionar] = useState('');
  const [limite,exibir] = useState(12);
  const opcoes = lista.filter(p=>p.nome.toLocaleLowerCase().includes(filtro.trim().toLocaleLowerCase()));
  return <View style={s.card}>
    <Text style={s.secao}>Peças elegíveis</Text>
    <Text style={s.nota}>Ative cada opção de estoque e identifique o tamanho e a cor da peça. Desmarque todas para retirar um produto do provador.</Text>
    <Campo rotulo="Pesquisar produto" valor={filtro} aoMudar={filtrar}/>
    {!opcoes.length && <Text style={s.nota}>Nenhum produto encontrado.</Text>}
    {opcoes.slice(0,limite).map(p=><View key={p.id} style={s.divisor}>
      <Text style={s.forte}>{p.nome}</Text>
      {!p.variantes.length ? <Text style={s.nota}>Configure o controle de estoque no cadastro do produto. Se houver opções, informe a quantidade de cada uma.</Text> : <>
        <Botao titulo={id===p.id?'Fechar opções':`Escolher opções · ${p.opcoes.length} ativas`} variante="secundario" aoTocar={()=>selecionar(id===p.id?'':p.id)}/>
        {id===p.id && <Opcoes produto={p} salvar={novas=>atualizar(itens=>itens.map(i=>i.id===p.id?{...i,opcoes:novas}:i))}/>}
      </>}
    </View>)}
    {opcoes.length>limite && <Botao variante="texto" titulo="Ver mais produtos" aoTocar={()=>exibir(limite+12)}/>}
  </View>;
}
function Opcoes({produto:p,salvar}:{produto:Produto;salvar:(o:Opcao[])=>void}) {
  const [itens,definir] = useState(p.opcoes);
  function ajustar(v:string|null,patch:Partial<Opcao>) {
    definir(atuais=>atuais.map(o=>o.variacao===v?{...o,...patch}:o));
  }
  return <Surgir estilo={{gap:12}}>
    {p.variantes.map(v=>{
      const o=itens.find(i=>i.variacao===v);
      return <View key={v??'unica'} style={s.faixa}>
        <Alternar texto={v??'Peça sem variações'} ativo={!!o} mudar={ativo=>definir(ativo?[...itens,{variacao:v,tamanho:'',cor:''}]:itens.filter(i=>i.variacao!==v))}/>
        {o && <>
          <Campo rotulo="Tamanho" valor={o.tamanho} aoMudar={tamanho=>ajustar(v,{tamanho:tamanho.slice(0,32)})}/>
          <Campo rotulo="Cor" valor={o.cor} aoMudar={cor=>ajustar(v,{cor:cor.slice(0,32)})}/>
        </>}
      </View>;
    })}
    <Salvar titulo="Salvar opções desta peça" corpo={{produtoId:p.id,opcoes:itens}} salvo={()=>salvar(itens)}/>
  </Surgir>;
}
