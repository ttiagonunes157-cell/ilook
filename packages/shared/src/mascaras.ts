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

/** Mascara a chave Pix para exibição segura em extratos, telas e auditorias (nunca expõe dados completos). */
export function mascararChavePix(chave: string, tipo?: string | null): string {
  const c = (chave ?? '').trim();
  if (!c) return '••••';
  if (tipo === 'EMAIL' || c.includes('@')) {
    const [usr, dom] = c.split('@');
    if (!dom) return '••••';
    return `${usr.slice(0, 2)}***@${dom}`;
  }
  const d = somenteDigitos(c);
  if (tipo === 'CPF' || (d.length === 11 && !c.includes('+'))) {
    return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  }
  if (tipo === 'CNPJ' || d.length === 14) {
    return `${d.slice(0, 2)}.***.***/****-${d.slice(-2)}`;
  }
  if (tipo === 'TELEFONE' || c.startsWith('+')) {
    return `(**) *****-${d.slice(-4)}`;
  }
  return c.length > 8 ? `${c.slice(0, 4)}••••${c.slice(-4)}` : '••••';
}
