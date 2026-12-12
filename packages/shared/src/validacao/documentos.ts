import { somenteAlfanumericos, somenteDigitos, todosIguais } from '../texto';
import { falha, ok, type Resultado } from './resultado';

// ---------------------------------------------------------------- CPF

function digitoCPF(base: string): number {
  const pesoInicial = base.length + 1;
  let soma = 0;
  for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

/** Confere os dois dígitos verificadores do CPF. */
export function cpfValido(valor: string): boolean {
  const cpf = somenteDigitos(valor);
  if (cpf.length !== 11 || todosIguais(cpf)) return false;
  const d1 = digitoCPF(cpf.slice(0, 9));
  const d2 = digitoCPF(cpf.slice(0, 10));
  return d1 === Number(cpf[9]) && d2 === Number(cpf[10]);
}

export function validarCPF(valor: string): Resultado {
  const cpf = somenteDigitos(valor);
  if (!cpf) return falha('Informe o CPF.');
  if (cpf.length !== 11) return falha('O CPF tem 11 números.');
  if (!cpfValido(cpf)) return falha('CPF inválido. Confira os números.');
  return ok();
}

// ---------------------------------------------------------------- CNPJ (numérico e alfanumérico)

/**
 * Desde julho de 2026 o CNPJ pode ter letras nas 12 primeiras posições.
 * O cálculo continua no módulo 11, com o valor de cada caractere = código ASCII - 48
 * (0 a 9 valem 0 a 9; A vale 17 e Z vale 42). Os dois dígitos verificadores seguem numéricos.
 */
function valorCaractere(c: string): number {
  return c.charCodeAt(0) - 48;
}

function digitoCNPJ(base: string): number {
  const pesos =
    base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let soma = 0;
  for (let i = 0; i < base.length; i++) soma += valorCaractere(base[i]) * pesos[i];
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cnpjValido(valor: string): boolean {
  const cnpj = somenteAlfanumericos(valor);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  if (todosIguais(cnpj)) return false;
  const d1 = digitoCNPJ(cnpj.slice(0, 12));
  const d2 = digitoCNPJ(cnpj.slice(0, 12) + d1);
  return cnpj.endsWith(`${d1}${d2}`);
}

export function validarCNPJ(valor: string): Resultado {
  const cnpj = somenteAlfanumericos(valor);
  if (!cnpj) return falha('Informe o CNPJ.');
  if (cnpj.length !== 14) return falha('O CNPJ tem 14 caracteres.');
  if (!/^[0-9]{2}$/.test(cnpj.slice(12))) return falha('Os dois últimos números do CNPJ são sempre números.');
  if (!cnpjValido(cnpj)) return falha('CNPJ inválido. Confira os caracteres.');
  return ok();
}

// ---------------------------------------------------------------- CPF ou CNPJ

export type TipoDocumento = 'CPF' | 'CNPJ';

/** Descobre se o valor digitado é CPF ou CNPJ válido. */
export function identificarDocumento(valor: string): TipoDocumento | null {
  const limpo = somenteAlfanumericos(valor);
  if (/^\d{11}$/.test(limpo) && cpfValido(limpo)) return 'CPF';
  if (limpo.length === 14 && cnpjValido(limpo)) return 'CNPJ';
  return null;
}

export function validarDocumento(valor: string, tipo: TipoDocumento): Resultado {
  return tipo === 'CPF' ? validarCPF(valor) : validarCNPJ(valor);
}

/** Forma única de guardar e comparar documentos (sem pontuação, letras maiúsculas). */
export function normalizarDocumento(valor: string): string {
  return somenteAlfanumericos(valor);
}

/** O titular de uma conta ou chave Pix tem que ser o mesmo da loja ou do entregador. */
export function mesmoTitular(documentoA: string, documentoB: string): boolean {
  const a = normalizarDocumento(documentoA);
  return a.length > 0 && a === normalizarDocumento(documentoB);
}
