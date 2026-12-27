import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { formatarReais } from '@ilook/shared';
import { obterProduto } from '../api';
import { useCarrinho } from '../estado/carrinho';
import { useSessao } from '../estado/sessao';
import { useLocalizacao } from '../estado/localizacao';
import { Esqueleto, Surgir } from '../animacao';
import { Foto } from '../componentes/Foto';
import { Botao } from '../componentes/Botao';
import { BotaoReserva } from '../reservas/BotaoReserva';
import { usarDados } from '../usarDados';
import { metrica, s, type Video } from './base';

export function Compra({v,fechar}:{v:Video; fechar:()=>void}) {
  const [id,escolher] = useState(v.produtos.find(p=>p.disponivel)?.id ?? v.produtos[0]?.id);
  const {usuario} = useSessao();
  return <>
    {v.produtos.length>1 && <View style={s.opcoes}>{v.produtos.map(p=>
      <Pressable accessibilityRole="button" accessibilityState={{selected:id===p.id}} key={p.id}
        onPress={()=>{escolher(p.id); if(usuario)metrica(v.id,'CLICAR');}} style={[s.chip,id===p.id && s.ativo]}>
        <Text style={[s.nome,id===p.id && {color:'white'}]}>{p.nome}</Text>
      </Pressable>)}</View>}
    {id && <Detalhe key={id} id={id} videoId={v.id} fechar={fechar}/>}
  </>;
}

function Detalhe({id,videoId,fechar}:{id:string;videoId:string;fechar:()=>void}) {
  const {dados,erro,recarregar} = usarDados(()=>obterProduto(id),[id]);
  const {preferencia} = useLocalizacao();
  const {usuario} = useSessao();
  const carrinho=useCarrinho();
  const [variacao,selecionar]=useState<string>();
  const [aviso,avisar]=useState('');
  const [incluiu,incluir]=useState(false);
  if(erro)return <><Text style={s.erro}>{erro}</Text><Botao titulo="Consultar preço novamente" aoTocar={recarregar}/></>;
  if(!dados)return <Esqueleto altura={110}/>;
  const {produto:p,loja:l}=dados;
  const local=!preferencia||!l.municipioIbge||l.municipioIbge===preferencia.municipio.codigo;
  const aberta=l.abertaAgora??l.aberta;
  const estoque=(op?:string)=>op && Object.hasOwn(p.estoqueVariacoes??{},op) ? p.estoqueVariacoes?.[op] : p.estoque;
  const livre=(op?:string)=>!p.estoqueControlado || Number(estoque(op))>0;
  const definido=!p.variacoes.length||!!variacao;
  const disponivel=aberta && p.disponivel && definido && livre(variacao) && (local||!!l.entregaNacionalDisponivel);
  function adicionar(){
    const noCarrinho=carrinho.itens.filter(i=>i.produto.id===id && (!Object.keys(p.estoqueVariacoes??{}).length || i.variacao===variacao))
      .reduce((n,i)=>n+i.quantidade,0);
    if(p.estoqueControlado && noCarrinho>=Number(estoque(variacao)))return avisar('Seu carrinho já tem todo o estoque dessa opção.');
    if(carrinho.adicionar({produto:p,quantidade:1,variacao,videoId},l.nome)==='OUTRA_LOJA')
      return avisar('Seu carrinho tem itens de outra loja. Finalize ou esvazie o carrinho para continuar.');
    if(usuario)metrica(videoId,'ADICIONAR');
    incluir(true); avisar('');
  }
  return <Surgir>
    <View style={{gap:14}}>
      <View style={s.linha}>
        <Foto caminho={p.fotoUrl} rotulo={p.nome} estilo={{...s.foto,width:94,height:112}}/>
        <View style={{flex:1,gap:5}}>
          <Text style={s.nome}>{p.nome}</Text><Text style={s.titulo}>{formatarReais(p.precoCentavos)}</Text>
          <Text style={s.miudo}>{!p.disponivel?'Indisponível':!aberta?'Loja fechada':!definido?'Selecione uma opção':p.estoqueControlado?(estoque(variacao)??0)+' em estoque':'Disponível'}</Text>
        </View>
      </View>
      {!!p.variacoes.length && <><Text style={s.nome}>Tamanho e cor</Text><View style={s.opcoes}>
        {p.variacoes.map(op=><Pressable key={op} accessibilityRole="button" accessibilityState={{disabled:!livre(op),selected:variacao===op}}
          disabled={!livre(op)} onPress={()=>{selecionar(op);avisar('');incluir(false);}}
          style={[s.chip,variacao===op&&s.ativo,!livre(op)&&{opacity:.45}]}>
          <Text style={[s.nome,variacao===op&&{color:'white'}]}>{op}{!livre(op)?' · esgotado':''}</Text></Pressable>)}
      </View></>}
      <Text style={s.miudo}>{local?'Entrega em '+l.cidade+(l.retiradaHabilitada?' ou retirada na loja':'')+'. Valor e prazo no checkout.':
        l.entregaNacionalDisponivel?'Envio nacional sujeito à cotação do CEP no checkout.':'Sem envio para a sua cidade.'}</Text>
      {!!aviso && <Text accessibilityRole="alert" style={s.erro}>{aviso}</Text>}
      {!incluiu && <Botao titulo="Adicionar ao carrinho" desativado={!disponivel} aoTocar={adicionar}/>}
      {(incluiu||!!aviso) && <Botao titulo={incluiu?'Adicionado · ver carrinho':'Abrir carrinho'} aoTocar={()=>{fechar();router.push('/(tabs)/carrinho');}}/>}
      <BotaoReserva produtoId={id} variacao={variacao} aoAbrir={fechar}/>
      <Botao titulo="Ver detalhes da peça" variante="texto" aoTocar={()=>{fechar();router.push('/produto/'+id as `/produto/${string}`);}}/>
    </View>
  </Surgir>;
}
