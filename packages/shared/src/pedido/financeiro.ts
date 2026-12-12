import { aplicarPercentual } from '../dinheiro';

/**
 * Planos da loja, como no planejamento. Confirmar valores antes de lançar.
 * Comissão em pontos-base: 500 = 5%.
 */
export const PLANOS = [
  {
    id: 'ESSENCIAL',
    nome: 'Essencial',
    mensalidadeCentavos: 7990,
    comissaoBps: 500,
    resumo: 'Vitrine no app, pedidos e entregadores sob demanda.',
  },
  {
    id: 'PROFISSIONAL',
    nome: 'Profissional',
    mensalidadeCentavos: 14990,
    comissaoBps: 300,
    resumo: 'Comissão menor e destaque: aparece antes na lista de lojas e na busca.',
  },
] as const;

export type IdPlano = (typeof PLANOS)[number]['id'];

export function planoPorId(id: IdPlano) {
  return PLANOS.find((p) => p.id === id)!;
}

export type DivisaoPagamento = {
  totalCentavos: number;
  lojaCentavos: number;
  entregadorCentavos: number;
  plataformaCentavos: number;
};

export const calcularComissaoCentavos = (subtotalCentavos: number, comissaoBps: number) => aplicarPercentual(subtotalCentavos, comissaoBps);
export const calcularTaxaPagamentoOnlineCentavos = (subtotalCentavos: number, taxaBps: number) => aplicarPercentual(subtotalCentavos, taxaBps);

/**
 * Como o valor pago pelo cliente é dividido (split). Os três valores somam o total.
 * - o entregador recebe a taxa de entrega + o acréscimo da rodada em que aceitou;
 * - o acréscimo sai da parte da loja;
 * - a plataforma fica com a comissão do plano e a tarifa online configurada.
 * A tarifa online é separada da comissão e, até o Ilook decidir o percentual, fica em 0 bps.
 */
export function calcularDivisao(entrada: {
  subtotalCentavos: number;
  taxaEntregaCentavos: number;
  /** No envio por transportadora, o frete é destinado à loja para pagar a etiqueta. */
  freteParaLoja?: boolean;
  acrescimoEntregadorCentavos?: number;
  comissaoBps: number;
  taxaPagamentoOnlineBps?: number;
}): DivisaoPagamento {
  const acrescimo = entrada.acrescimoEntregadorCentavos ?? 0;
  const comissao = calcularComissaoCentavos(entrada.subtotalCentavos, entrada.comissaoBps);
  const taxaPagamentoOnline = calcularTaxaPagamentoOnlineCentavos(entrada.subtotalCentavos, entrada.taxaPagamentoOnlineBps ?? 0);
  const total = entrada.subtotalCentavos + entrada.taxaEntregaCentavos;
  const entregador = entrada.freteParaLoja ? 0 : entrada.taxaEntregaCentavos + acrescimo;
  const loja = entrada.subtotalCentavos - comissao - taxaPagamentoOnline - acrescimo + (entrada.freteParaLoja ? entrada.taxaEntregaCentavos : 0);
  if (loja < 0) throw new Error('O acréscimo da entrega é maior que o valor da loja.');
  return {
    totalCentavos: total,
    lojaCentavos: loja,
    entregadorCentavos: entregador,
    plataformaCentavos: comissao + taxaPagamentoOnline,
  };
}

/**
 * Estimativa do custo de antecipar um valor que só cairia daqui a alguns dias.
 * A taxa é a do gateway (em pontos-base por mês). Valor final é o que o gateway mostrar.
 */
export function estimarAntecipacao(valorCentavos: number, diasAntecipados: number, taxaMensalBps: number) {
  const custo = Math.round((valorCentavos * taxaMensalBps * Math.max(0, diasAntecipados)) / (10000 * 30));
  return { custoCentavos: custo, liquidoCentavos: valorCentavos - custo };
}
