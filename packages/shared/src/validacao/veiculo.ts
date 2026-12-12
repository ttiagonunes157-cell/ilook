import { somenteDigitos, todosIguais } from '../texto';
import { falha, ok, type Resultado } from './resultado';

export type TipoVeiculo = 'BICICLETA' | 'MOTO' | 'CARRO';

export const ROTULO_VEICULO: Record<TipoVeiculo, string> = {
  BICICLETA: 'Bicicleta',
  MOTO: 'Moto',
  CARRO: 'Carro',
};

// ---------------------------------------------------------------- Placa

export function normalizarPlaca(valor: string): string {
  return (valor ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Aceita placa antiga (ABC1234) e Mercosul (ABC1D23). */
export function validarPlaca(valor: string): Resultado {
  const placa = normalizarPlaca(valor);
  if (!placa) return falha('Informe a placa.');
  if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) return falha('Placa inválida. Ex.: ABC1D23 ou ABC-1234.');
  return ok();
}

// ---------------------------------------------------------------- CNH

/** Número de registro da CNH: 9 números + 2 dígitos verificadores (módulo 11). */
export function cnhValida(valor: string): boolean {
  const cnh = somenteDigitos(valor);
  if (cnh.length !== 11 || todosIguais(cnh)) return false;

  let soma = 0;
  for (let i = 0, peso = 9; i < 9; i++, peso--) soma += Number(cnh[i]) * peso;
  let desconto = 0;
  let d1 = soma % 11;
  if (d1 >= 10) {
    d1 = 0;
    desconto = 2;
  }

  soma = 0;
  for (let i = 0, peso = 1; i < 9; i++, peso++) soma += Number(cnh[i]) * peso;
  const resto = soma % 11;
  const d2 = resto >= 10 ? 0 : resto - desconto;

  return `${d1}${d2}` === cnh.slice(9);
}

export function validarCNH(valor: string): Resultado {
  const cnh = somenteDigitos(valor);
  if (!cnh) return falha('Informe o número de registro da CNH.');
  if (cnh.length !== 11) return falha('O registro da CNH tem 11 números.');
  if (!cnhValida(cnh)) return falha('Número da CNH inválido. Confira o campo "Nº registro".');
  return ok();
}

/** Categorias aceitas: A, B, C, D, E e combinações como AB, AC, AD, AE. */
export function validarCategoriaCNH(valor: string): Resultado {
  const c = (valor ?? '').toUpperCase().replace(/\s/g, '');
  if (!c) return falha('Informe a categoria da CNH.');
  if (!/^(A|B|C|D|E|AB|AC|AD|AE)$/.test(c)) return falha('Categoria inválida. Ex.: A, B ou AB.');
  return ok();
}

/** Moto exige categoria A. Carro exige B, C, D ou E. Bicicleta não exige CNH. */
export function categoriaPermite(categoria: string, veiculo: TipoVeiculo): boolean {
  const c = (categoria ?? '').toUpperCase();
  if (veiculo === 'BICICLETA') return true;
  if (veiculo === 'MOTO') return c.includes('A');
  return /[BCDE]/.test(c);
}
