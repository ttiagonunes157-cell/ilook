import { somenteAlfanumericos, somenteDigitos } from './texto';

/**
 * Aplica um padrão em que # é um caractere aceito e o resto é pontuação.
 * Para de escrever pontuação quando acabam os caracteres (assim "123" vira "123", não "123.").
 */
function aplicar(caracteres: string, padrao: string): string {
  let i = 0;
  let saida = '';
  for (const p of padrao) {
    if (i >= caracteres.length) break;
    saida += p === '#' ? caracteres[i++] : p;
  }
  return saida;
}

export const mascararCPF = (valor: string) => aplicar(somenteDigitos(valor).slice(0, 11), '###.###.###-##');

/** CNPJ numérico ou alfanumérico, ex.: 12.ABC.345/01DE-35. */
export const mascararCNPJ = (valor: string) => aplicar(somenteAlfanumericos(valor).slice(0, 14), '##.###.###/####-##');

/** Escolhe a máscara de CPF ou de CNPJ pelo tamanho e pelas letras. */
export function mascararDocumento(valor: string): string {
  const limpo = somenteAlfanumericos(valor);
  return limpo.length <= 11 && /^\d*$/.test(limpo) ? mascararCPF(limpo) : mascararCNPJ(limpo);
}

export const mascararCEP = (valor: string) => aplicar(somenteDigitos(valor).slice(0, 8), '#####-###');

export function mascararTelefone(valor: string): string {
  let d = somenteDigitos(valor);
  if (d.startsWith('55') && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  return aplicar(d, d.length <= 10 ? '(##) ####-####' : '(##) #####-####');
}

export const mascararData = (valor: string) => aplicar(somenteDigitos(valor).slice(0, 8), '##/##/####');

export const mascararCNH = (valor: string) => somenteDigitos(valor).slice(0, 11);

export const mascararPlaca = (valor: string) => (valor ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);

/** Código de entrega de 4 números. */
export const mascararCodigo = (valor: string) => somenteDigitos(valor).slice(0, 4);

/** Dinheiro digitado: "1234" vira "12,34". */
export function mascararDinheiro(valor: string): string {
  const d = somenteDigitos(valor).replace(/^0+/, '');
  if (!d) return '';
  const centavos = d.padStart(3, '0');
  const reais = centavos.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${reais},${centavos.slice(-2)}`;
}
