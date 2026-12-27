import { setTimeout as aguardar } from 'node:timers/promises';

/** Registro de prioridades técnicas. Nenhum provedor está autorizado a gravar estoque. */
export const sistemas = {
  microvix: 'Linx Microvix',
  millennium: 'Linx e-Millennium',
  sga: 'SGA Soft',
  bling: 'Bling',
  tiny: 'Olist Tiny',
  nuvemshop: 'Nuvemshop',
  shopify: 'Shopify',
  totvsModa: 'TOTVS Moda',
} as const;
export type Sistema = keyof typeof sistemas;
export type Origem = Readonly<{ sistema: Sistema; lojaId: string; filialId: string; conta: string; empresa: string }>;
export type SaldoExterno = Readonly<{
  origem: Origem;
  produtoExterno: string;
  revisao: string;
  fisico: number;
  precoCentavos: number;
}>;
export type Pagina<T> = { itens: readonly T[]; proxima: string | null };
export interface LeitorCatalogo {
  readonly origem: Origem;
  lerSaldos(cursor: string | null, sinal: AbortSignal): Promise<Pagina<SaldoExterno>>;
}

// Somente o adaptador de leitura pode classificar falhas de transporte como transitórias.
// Não reexecutar alterações de pedido, falhas de autorização ou validação de dados.
export class FalhaLeitura extends Error {
  constructor(readonly motivo: 'conexao' | 'timeout' | number, readonly esperarMs?: number) {
    super('Falha na leitura do catálogo.');
  }
}

/** Mantém o mesmo cursor até receber a página inteira da filial selecionada. */
export async function lerPaginaComRecuperacao(leitor: LeitorCatalogo, cursor: string | null, sinal: AbortSignal) {
  const origem = { ...leitor.origem };
  const confere = (o: Origem) => o.sistema === origem.sistema && o.lojaId === origem.lojaId &&
    o.filialId === origem.filialId && o.conta === origem.conta && o.empresa === origem.empresa;
  for (let tentativa = 0; ; tentativa++) {
    sinal.throwIfAborted();
    if (!confere(leitor.origem)) throw new Error('A origem da leitura mudou.');
    try {
      const pagina = await leitor.lerSaldos(cursor, sinal);
      sinal.throwIfAborted();
      if (!confere(leitor.origem) || pagina.itens.some(item => !confere(item.origem))) {
        throw new Error('Página de outra origem.');
      }
      if (cursor !== null && pagina.proxima === cursor) throw new Error('Cursor de leitura repetido.');
      return pagina;
    } catch (e) {
      sinal.throwIfAborted();
      if (!(e instanceof FalhaLeitura) || tentativa >= 2) throw e;
      if (typeof e.motivo === 'number' && ![408,429,502,503,504].includes(e.motivo)) throw e;
      // Sem instrução de espera do ERP, interromper ao atingir a cota.
      if (e.motivo === 429 && e.esperarMs === undefined) throw e;
      const espera = e.esperarMs ?? 0;
      if (!Number.isSafeInteger(espera) || espera < 0 || espera > 30_000) throw e;
      await aguardar(Math.max(espera, 250 * 2 ** tentativa), undefined, {signal: sinal});
    }
  }
}

/** Planejamento de reconciliação. Saldo observado não é autorização para vender. */
export function compararSaldo(anterior: SaldoExterno, recebido: SaldoExterno) {
  const a=anterior.origem, b=recebido.origem;
  if (a.sistema!==b.sistema || a.lojaId!==b.lojaId || a.filialId!==b.filialId ||
      a.conta!==b.conta || a.empresa!==b.empresa || anterior.produtoExterno!==recebido.produtoExterno) {
    throw new Error('Saldos de origens diferentes.');
  }
  if (anterior.revisao===recebido.revisao) {
    return anterior.fisico===recebido.fisico && anterior.precoCentavos===recebido.precoCentavos ? 'REPETIDO' : 'CONFLITO';
  }
  // Somente revisões inteiras monotônicas podem ser ordenadas aqui.
  if (!/^\d{1,20}$/.test(anterior.revisao) || !/^\d{1,20}$/.test(recebido.revisao)) return 'CONFERIR';
  const atual=BigInt(anterior.revisao), nova=BigInt(recebido.revisao);
  return nova>atual ? 'NOVA' : nova<atual ? 'ANTIGA' : 'CONFERIR';
}
