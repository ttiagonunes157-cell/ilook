import { somenteDigitos } from '../texto';
import { falha, ok, type Resultado } from './resultado';

/** Código do banco (COMPE): 3 números, ex.: 001, 104, 260, 341. */
export function validarCodigoBanco(valor: string): Resultado {
  const d = somenteDigitos(valor);
  if (!d) return falha('Informe o banco.');
  if (d.length !== 3) return falha('O código do banco tem 3 números. Ex.: 001.');
  return ok();
}

/** Agência: até 4 números, sem o dígito. */
export function validarAgencia(valor: string): Resultado {
  const d = somenteDigitos(valor);
  if (!d) return falha('Informe a agência.');
  if (d.length > 4) return falha('Informe a agência sem o dígito (até 4 números).');
  return ok();
}

/** Conta com dígito, ex.: 12345-6 ou 1234-X. */
export function validarConta(valor: string): Resultado {
  const v = (valor ?? '').toUpperCase().replace(/\s/g, '');
  if (!v) return falha('Informe a conta com o dígito.');
  if (!/^\d{1,13}-?[0-9X]$/.test(v) || somenteDigitos(v).length < 2) {
    return falha('Conta inválida. Use o número com o dígito, ex.: 12345-6.');
  }
  return ok();
}
