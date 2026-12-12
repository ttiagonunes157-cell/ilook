/** Dinheiro sempre em centavos (número inteiro). R$ 12,34 = 1234. */

export function formatarReais(centavos: number): string {
  const negativo = centavos < 0;
  const absoluto = Math.abs(Math.round(centavos));
  const reais = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const resto = (absoluto % 100).toString().padStart(2, '0');
  return `${negativo ? '-' : ''}R$ ${reais},${resto}`;
}

/** Lê "1.234,56", "1234,56" ou "R$ 12" e devolve centavos; null se não for um valor. */
export function lerReais(texto: string): number | null {
  const limpo = (texto ?? '').replace(/R\$\s?/i, '').trim().replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  return Math.round(Number(limpo) * 100);
}

/** Aplica um percentual em pontos-base (500 = 5%) e arredonda para o centavo. */
export function aplicarPercentual(centavos: number, pontosBase: number): number {
  return Math.round((centavos * pontosBase) / 10000);
}

export function formatarPercentual(pontosBase: number): string {
  return `${(pontosBase / 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}%`;
}

export function formatarDistancia(metros: number): string {
  return metros < 1000 ? `${Math.round(metros)} m` : `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}
