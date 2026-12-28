import { createContext, useContext, useMemo, useState, useEffect, useRef, type ReactNode } from 'react';
import { Platform, Text, Pressable, View } from 'react-native';
import { obterProduto } from '../api';
import { tocarSom } from '../sons';
import { useSessao } from './sessao';
import { Carregando } from '../componentes/Carregando';
import { cores } from '@ilook/ui';
import type { ItemCarrinho } from '../api/tipos';

/** Carrinho do cliente. Regra da v1: um pedido = uma loja. */
type Carrinho = {
  lojaId: string | null;
  lojaNome: string | null;
  itens: ItemCarrinho[];
  quantidadeTotal: number;
  subtotalCentavos: number;
  /** Devolve 'OUTRA_LOJA' quando o carrinho já tem itens de outra loja. */
  adicionar: (item: ItemCarrinho, lojaNome: string) => 'OK' | 'OUTRA_LOJA';
  /** Esvazia o carrinho e começa de novo com este item (troca de loja). */
  recomecarCom: (item: ItemCarrinho, lojaNome: string) => void;
  alterarQuantidade: (indice: number, quantidade: number) => void;
  remover: (indice: number) => void;
  limpar: () => void;
};

const Contexto = createContext<Carrinho | null>(null);

const mesmaLinha = (a: ItemCarrinho, b: ItemCarrinho) =>
  a.produto.id === b.produto.id && a.variacao === b.variacao && a.videoId === b.videoId && (a.observacao ?? '') === (b.observacao ?? '');

// Recuperação após recarga da mesma aba. Nunca persiste token, observações,
// nome, preço, frete ou descontos. O catálogo é relido antes de exibir o preço.
const chave = 'ilook.sacola.recarga.v1';
type Referencia = {id:string;quantidade:number;variacao?:string;videoId?:string};
function recuperar(dono?:string):Referencia[]{
  if(Platform.OS!=='web')return [];
  try{
    const bruto=sessionStorage.getItem(chave);
    if(!bruto)return [];
    sessionStorage.removeItem(chave);
    const r=JSON.parse(bruto);
    if(!dono||r.dono!==dono||!Number.isFinite(r.hora)||Math.abs(Date.now()-r.hora)>600000||
      !Array.isArray(r.itens)||r.itens.length>30)return [];
    return r.itens.filter((v:Referencia)=>typeof v?.id==='string'&&/^[a-f0-9-]{36}$/i.test(v.id)&&
      Number.isSafeInteger(v.quantidade)&&v.quantidade>0&&v.quantidade<=99&&
      (v.variacao===undefined||typeof v.variacao==='string')&&
      (v.videoId===undefined||typeof v.videoId==='string'&&/^[a-f0-9-]{36}$/i.test(v.videoId)));
  }catch{return [];}
}
export function CarrinhoProvider({ children }: { children: ReactNode }) {
  const {usuario}=useSessao();
  const dono=usuario?.id;
  const anterior=useRef(dono);
  const [pendentes]=useState(()=>recuperar(dono));
  const [recuperando,definirRecuperando]=useState(pendentes.length>0);
  const [aviso,avisar]=useState('');
  const [lojaId, setLojaId] = useState<string | null>(null);
  const [lojaNome, setLojaNome] = useState<string | null>(null);
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  useEffect(()=>{
    if(anterior.current && anterior.current!==dono){
      setItens([]);setLojaId(null);setLojaNome(null);avisar('');
    }
    anterior.current=dono;
  },[dono]);
  useEffect(()=>{
    if(!pendentes.length)return;
    let ativo=true;
    async function restaurar(){
      const lista:ItemCarrinho[]=[];
      let nome='';
      for(const linha of pendentes){
        if(!ativo)return;
        try{
          const {produto,loja}=await obterProduto(linha.id);
          if(!produto.disponivel||produto.id!==linha.id||lista.length&&lista[0].produto.lojaId!==produto.lojaId)continue;
          if(produto.variacoes.length&&!produto.variacoes.includes(linha.variacao??''))continue;
          const saldo=produto.estoqueVariacoes?.[linha.variacao??'']??produto.estoque;
          if(produto.estoqueControlado&&saldo!=null&&saldo<linha.quantidade)continue;
          nome=loja.nome;
          lista.push({produto,quantidade:linha.quantidade,variacao:linha.variacao,videoId:linha.videoId});
        }catch{ /* O aviso abaixo informa que a sacola ficou incompleta. */ }
      }
      if(!ativo)return;
      if(lista.length){setLojaId(lista[0].produto.lojaId);setLojaNome(nome);setItens(lista);}
      avisar(lista.length===pendentes.length?'Carrinho recuperado. Confira os preços e refaça as observações.':'Não foi possível recuperar todos os itens. Confira o estoque e sua conexão.');
      definirRecuperando(false);
    }
    void restaurar();
    return ()=>{ativo=false;};
  },[pendentes]);
  useEffect(()=>{
    if(Platform.OS!=='web'||!dono||!itens.length)return;
    const guardar=()=>{
      try{
        sessionStorage.setItem(chave,JSON.stringify({dono,hora:Date.now(),itens:itens.map(({produto,quantidade,variacao,videoId})=>({id:produto.id,quantidade,variacao,videoId}))}));
      }catch{ /* Navegação privada pode impedir a recuperação na recarga. */ }
    };
    window.addEventListener('pagehide',guardar);
    return ()=>window.removeEventListener('pagehide',guardar);
  },[dono,itens]);

  const valor = useMemo<Carrinho>(() => {
    const limpar = () => {
      setItens([]);
      setLojaId(null);
      setLojaNome(null);
    };
    return {
      lojaId,
      lojaNome,
      itens,
      quantidadeTotal: itens.reduce((s, i) => s + i.quantidade, 0),
      subtotalCentavos: itens.reduce((s, i) => s + i.produto.precoCentavos * i.quantidade, 0),
      adicionar(item, nome) {
        if (lojaId && lojaId !== item.produto.lojaId && itens.length > 0) return 'OUTRA_LOJA';
        setLojaId(item.produto.lojaId);
        setLojaNome(nome);
        setItens((atual) => {
          const i = atual.findIndex((x) => mesmaLinha(x, item));
          if (i < 0) return [...atual, item];
          const copia = [...atual];
          copia[i] = { ...copia[i], quantidade: copia[i].quantidade + item.quantidade };
          return copia;
        });
        void tocarSom('cli_carrinho');
        return 'OK';
      },
      recomecarCom(item, nome) {
        setLojaId(item.produto.lojaId);
        setLojaNome(nome);
        setItens([item]);
        void tocarSom('cli_carrinho');
      },
      alterarQuantidade(indice, quantidade) {
        if (quantidade <= 0) {
          const restantes = itens.filter((_, i) => i !== indice);
          if (restantes.length === 0) limpar();
          else setItens(restantes);
          return;
        }
        setItens((atual) => atual.map((it, i) => (i === indice ? { ...it, quantidade } : it)));
      },
      remover(indice) {
        const restantes = itens.filter((_, i) => i !== indice);
        if (restantes.length === 0) limpar();
        else setItens(restantes);
      },
      limpar,
    };
  }, [lojaId, lojaNome, itens]);

  if(recuperando)return <Carregando/>;
  return <Contexto.Provider value={valor}>
    {!!aviso&&<View style={{padding:12,backgroundColor:cores.azul}}>
      <Pressable accessibilityRole="button" onPress={()=>avisar('')}><Text style={{color:cores.branco}}>{aviso}   Fechar</Text></Pressable>
    </View>}
    {children}
  </Contexto.Provider>;
}

export function useCarrinho(): Carrinho {
  const c = useContext(Contexto);
  if (!c) throw new Error('useCarrinho precisa do CarrinhoProvider');
  return c;
}
