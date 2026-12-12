import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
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
  a.produto.id === b.produto.id && a.variacao === b.variacao && (a.observacao ?? '') === (b.observacao ?? '');

export function CarrinhoProvider({ children }: { children: ReactNode }) {
  const [lojaId, setLojaId] = useState<string | null>(null);
  const [lojaNome, setLojaNome] = useState<string | null>(null);
  const [itens, setItens] = useState<ItemCarrinho[]>([]);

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
        return 'OK';
      },
      recomecarCom(item, nome) {
        setLojaId(item.produto.lojaId);
        setLojaNome(nome);
        setItens([item]);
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

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useCarrinho(): Carrinho {
  const c = useContext(Contexto);
  if (!c) throw new Error('useCarrinho precisa do CarrinhoProvider');
  return c;
}
