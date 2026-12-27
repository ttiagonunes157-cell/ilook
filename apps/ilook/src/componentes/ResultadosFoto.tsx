import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { formatarDistancia, formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from './Vidro';
import { mensagemDeErro, obterProduto } from '../api';
import { modos, type Resultado } from '../buscaFoto';
import type { ItemCarrinho } from '../api/tipos';
import { useCarrinho } from '../estado/carrinho';
import { Tocavel, Surgir } from '../animacao';
import { Foto } from './Foto';
import { Confirmacao } from './Confirmacao';

export function ResultadosFoto({itens,tamanho}: {itens:Resultado[]; tamanho?:string}) {
  const carrinho = useCarrinho();
  const [troca, setTroca] = useState<{item:ItemCarrinho;nome:string} | null>(null);
  const [variacoes, setVariacoes] = useState<Record<string,string>>({});
  const [ocupado, setOcupado] = useState('');
  const [aviso, setAviso] = useState<{id:string; texto:string; sucesso?:boolean}>();
  const trava = useRef(false);

  async function adicionar(r: Resultado, variacao?: string) {
    if (trava.current) return;
    const id = r.produto.id;
    if (r.opcoes.length && !variacao) { setAviso({id,texto:'Escolha uma opção.'}); return; }
    trava.current = true;
    setOcupado(id);
    setAviso(undefined);
    try {
      const {produto,loja} = await obterProduto(id);
      if (!produto.disponivel || !(loja.abertaAgora ?? loja.aberta) || produto.precoCentavos !== r.produto.precoCentavos ||
          (produto.variacoes.length ? !variacao || !produto.variacoes.includes(variacao) : !!variacao)) {
        throw new Error('A oferta mudou. Abra a peça para conferir.');
      }
      if (produto.estoqueControlado) {
        const mapa = produto.estoqueVariacoes ?? {};
        const porOpcao = !!(variacao && Object.prototype.hasOwnProperty.call(mapa,variacao));
        const saldo = porOpcao ? mapa[variacao!] : produto.estoque;
        const noCarrinho = carrinho.itens.filter(i => i.produto.id===id && (!porOpcao || i.variacao===variacao))
          .reduce((total,i) => total+i.quantidade, 0);
        if (noCarrinho >= (saldo ?? 0)) throw new Error('Sem mais unidades disponíveis.');
      }
      const item: ItemCarrinho = {produto, variacao, quantidade:1};
      if (carrinho.adicionar(item,loja.nome)==='OUTRA_LOJA') setTroca({item,nome:loja.nome});
      else setAviso({id,texto:'No carrinho',sucesso:true});
    } catch (e) {
      setAviso({id,texto:mensagemDeErro(e)});
    } finally { trava.current = false; setOcupado(''); }
  }

  return <Surgir>
    <View style={s.grade}>{itens.map((r) => {
      const {produto:p,opcoes} = r;
      const opcao = variacoes[p.id] ?? opcoes.find(o => o.toLowerCase() === tamanho?.trim().toLowerCase()) ??
        (opcoes.length===1 ? opcoes[0] : undefined);
      const abrir = () => router.push('/produto/'+p.id);
      return <View key={p.id} style={s.card}>
        <Tocavel accessibilityRole="button" accessibilityLabel={'Ver '+p.nome} onPress={abrir} estilo={s.dados}>
          <Foto caminho={p.fotoUrl} rotulo={p.nome} estilo={s.imagem}/>
          <Text style={s.loja} numberOfLines={2}>{r.lojaNome}{r.distanciaMetros!==null ? ' · '+formatarDistancia(r.distanciaMetros) : ''}</Text>
          <Text style={s.nome} numberOfLines={2}>{p.nome}</Text>
          <Text style={s.preco}>{formatarReais(p.precoCentavos)}</Text>
          <Text style={s.loja}>{r.aberta ? r.modalidades.map(m => modos[m]).join(' · ') : 'Fechada agora'}</Text>
        </Tocavel>
        {opcoes.length>0 && <View style={s.opcoes}>{opcoes.map(o =>
          <Tocavel key={o} accessibilityRole="button" accessibilityState={{selected:o===opcao}} onPress={() => {
            setVariacoes({...variacoes,[p.id]:o}); setAviso(undefined);
          }} estilo={[s.opcao,o===opcao && vidro.escuro]}>
            <Text style={[s.nome,o===opcao && {color:cores.branco}]}>{o}</Text>
          </Tocavel>)}</View>}
        {aviso?.id===p.id && <Text accessibilityLiveRegion="polite" style={[s.loja,{color:aviso.sucesso ? cores.sucesso : cores.erro}]}>{aviso.texto}</Text>}
        <View style={s.acoes}>
          <Tocavel accessibilityRole="button" onPress={abrir} estilo={s.abrir}><Text style={s.nome}>Ver peça</Text></Tocavel>
          <Tocavel accessibilityRole="button" accessibilityLabel={'Adicionar '+p.nome+' ao carrinho'} disabled={!r.aberta || !!ocupado}
            onPress={() => void adicionar(r,opcao)} estilo={[s.carrinho, (!r.aberta || !!ocupado) && {opacity:.45}]}>
            <Ionicons name={ocupado===p.id ? 'time-outline' : 'cart-outline'} size={22} color={cores.branco}/>
          </Tocavel>
        </View>
      </View>;
    })}</View>
    <Confirmacao visivel={!!troca} titulo="Trocar de loja?" mensagem={'Esvaziar seu carrinho e começar outro com '+troca?.nome+'?'}
      confirmar="Esvaziar e adicionar" perigo aoCancelar={() => setTroca(null)} aoConfirmar={() => {
        if (troca) {
          carrinho.recomecarCom(troca.item,troca.nome);
          setAviso({id:troca.item.produto.id,texto:'No carrinho',sucesso:true});
        }
        setTroca(null);
      }}/>
  </Surgir>;
}

const s = StyleSheet.create({
  grade:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:20},
  card:{width:'48%',gap:8},
  dados:{flexGrow:1,gap:4},
  imagem:{width:'100%',aspectRatio:.9,borderRadius:raio.md,backgroundColor:cores.fundoSecundario,marginBottom:5},
  loja:{color:cores.textoSuave,fontSize:fonte.pequena},
  nome:{fontSize:fonte.pequena,color:cores.azul,fontWeight:'700'},
  preco:{color:cores.azulEletrico,fontSize:fonte.normal,fontWeight:'800'},
  opcoes:{flexDirection:'row',flexWrap:'wrap',gap:4},
  opcao:{ ...vidro.claro, paddingHorizontal:10, paddingVertical:9, borderRadius:raio.sm, maxWidth:'100%' },
  acoes:{flexDirection:'row',gap:6},
  abrir:{ ...vidro.claro, flex:1, alignItems:'center', justifyContent:'center', borderRadius:raio.pilula },
  carrinho:{ ...vidro.escuro, height:44, width:44, borderRadius:22, alignItems:'center', justifyContent:'center' },
});
