/**
 * Chamado de entregador, no estilo Uber: a loja chama, o aplicativo oferece a corrida
 * aos entregadores próximos e, se ninguém aceitar a tempo, a oferta sobe ("sinal maior")
 * e o raio aumenta, até um limite.
 */

export type ConfigDespacho = {
  segundosPorRodada: number;
  acrescimoPorRodadaCentavos: number;
  acrescimoMaximoCentavos: number;
  raioInicialMetros: number;
  aumentoRaioMetros: number;
  raioMaximoMetros: number;
  rodadasMaximas: number;
};

/** Valores iniciais. Quem paga o acréscimo é a loja, até o limite que ela aceitar. */
export const DESPACHO_PADRAO: ConfigDespacho = {
  segundosPorRodada: 30,
  acrescimoPorRodadaCentavos: 200,
  acrescimoMaximoCentavos: 1000,
  raioInicialMetros: 3000,
  aumentoRaioMetros: 1500,
  raioMaximoMetros: 8000,
  rodadasMaximas: 6,
};

export type Rodada = {
  numero: number;
  valorCentavos: number;
  acrescimoCentavos: number;
  raioMetros: number;
  segundos: number;
};

/** Oferta da rodada (a primeira rodada é a 1). */
export function rodada(valorBaseCentavos: number, numero: number, config: ConfigDespacho = DESPACHO_PADRAO): Rodada {
  const passos = Math.max(0, numero - 1);
  const acrescimo = Math.min(passos * config.acrescimoPorRodadaCentavos, config.acrescimoMaximoCentavos);
  const raio = Math.min(config.raioInicialMetros + passos * config.aumentoRaioMetros, config.raioMaximoMetros);
  return {
    numero,
    valorCentavos: valorBaseCentavos + acrescimo,
    acrescimoCentavos: acrescimo,
    raioMetros: raio,
    segundos: config.segundosPorRodada,
  };
}

/** Todas as rodadas de um chamado, para mostrar à loja quanto pode custar no máximo. */
export function planoDoChamado(valorBaseCentavos: number, config: ConfigDespacho = DESPACHO_PADRAO): Rodada[] {
  return Array.from({ length: config.rodadasMaximas }, (_, i) => rodada(valorBaseCentavos, i + 1, config));
}

// ---------------------------------------------------------------- Taxa de entrega

export type TabelaFrete = {
  baseCentavos: number;
  kmIncluidos: number;
  porKmCentavos: number;
  minimoCentavos: number;
};

export const FRETE_PADRAO: TabelaFrete = {
  baseCentavos: 600,
  kmIncluidos: 2,
  porKmCentavos: 150,
  minimoCentavos: 600,
};

/** Taxa de entrega pela distância de rota, arredondada para cima em R$ 0,50. */
export function calcularTaxaEntrega(distanciaMetros: number, tabela: TabelaFrete = FRETE_PADRAO): number {
  const km = Math.max(0, distanciaMetros) / 1000;
  const extra = Math.max(0, km - tabela.kmIncluidos) * tabela.porKmCentavos;
  const bruto = Math.max(tabela.minimoCentavos, tabela.baseCentavos + extra);
  return Math.ceil(bruto / 50) * 50;
}
