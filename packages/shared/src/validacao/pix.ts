import { somenteAlfanumericos } from '../texto';
import { validarEmail, validarTelefone } from './contato';
import { cnpjValido, cpfValido, mesmoTitular } from './documentos';
import { falha, ok, type Resultado } from './resultado';

export type TipoChavePix = 'CPF' | 'CNPJ' | 'EMAIL' | 'TELEFONE' | 'ALEATORIA';

export const ROTULO_CHAVE_PIX: Record<TipoChavePix, string> = {
  CPF: 'CPF',
  CNPJ: 'CNPJ',
  EMAIL: 'E-mail',
  TELEFONE: 'Celular',
  ALEATORIA: 'Chave aleatória',
};

/**
 * Descobre o tipo da chave Pix. Celular precisa vir com +55 (ex.: +5537999999999),
 * porque 11 números sem o + são lidos como CPF, como no próprio Pix.
 */
export function identificarChavePix(valor: string): TipoChavePix | null {
  const v = (valor ?? '').trim();
  if (!v) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return 'ALEATORIA';
  if (v.includes('@')) return validarEmail(v).ok && v.length <= 77 ? 'EMAIL' : null;
  if (v.startsWith('+')) return /^\+55\d{10,11}$/.test(v.replace(/[\s()-]/g, '')) && validarTelefone(v, { exigirCelular: false }).ok ? 'TELEFONE' : null;
  const limpo = somenteAlfanumericos(v);
  if (/^\d{11}$/.test(limpo) && cpfValido(limpo)) return 'CPF';
  if (limpo.length === 14 && cnpjValido(limpo)) return 'CNPJ';
  return null;
}

export function validarChavePix(valor: string): Resultado {
  if (!(valor ?? '').trim()) return falha('Informe a chave Pix.');
  return identificarChavePix(valor)
    ? ok()
    : falha('Chave Pix inválida. Use CPF, CNPJ, e-mail, celular com +55 ou chave aleatória.');
}

/**
 * Como no iFood, o dinheiro só vai para conta do mesmo titular da loja ou do entregador.
 * Chave CPF ou CNPJ é conferida aqui; e-mail, celular e aleatória são conferidos na aprovação.
 */
export function validarTitularidadeChavePix(chave: string, documentoTitular: string): Resultado {
  const tipo = identificarChavePix(chave);
  if (!tipo) return falha('Chave Pix inválida.');
  if ((tipo === 'CPF' || tipo === 'CNPJ') && !mesmoTitular(chave, documentoTitular)) {
    return falha('A chave Pix precisa estar no mesmo CPF ou CNPJ do cadastro.');
  }
  return ok();
}
