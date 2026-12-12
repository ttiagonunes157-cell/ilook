import { somenteDigitos, todosIguais } from '../texto';
import { falha, ok, type Resultado } from './resultado';

/** Os 67 DDDs em uso no Brasil. */
export const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46,
  47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85,
  86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/** Tira o +55 do começo, quando houver. */
export function telefoneNacional(valor: string): string {
  const d = somenteDigitos(valor);
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d.slice(2);
  return d;
}

export function validarTelefone(valor: string, opcoes: { exigirCelular?: boolean } = {}): Resultado {
  const exigirCelular = opcoes.exigirCelular ?? true;
  const d = telefoneNacional(valor);
  if (!d) return falha('Informe o telefone com DDD.');
  if (d.length !== 10 && d.length !== 11) return falha('Use DDD + número. Ex.: (37) 99999-9999.');
  if (!DDDS.has(Number(d.slice(0, 2)))) return falha('DDD inválido.');
  if (todosIguais(d.slice(2))) return falha('Número de telefone inválido.');
  if (exigirCelular && !(d.length === 11 && d[2] === '9')) return falha('Informe um celular (começa com 9).');
  return ok();
}

/** Formato internacional, usado em chave Pix: +5537999999999. */
export function telefoneE164(valor: string): string {
  return `+55${telefoneNacional(valor)}`;
}

export function validarEmail(valor: string): Resultado {
  const v = (valor ?? '').trim();
  if (!v) return falha('Informe o e-mail.');
  if (v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(v) || v.includes('..')) {
    return falha('E-mail inválido. Ex.: nome@email.com');
  }
  return ok();
}
