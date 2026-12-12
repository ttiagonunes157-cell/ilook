import { somenteDigitos } from '../texto';
import { falha, ok, type Resultado } from './resultado';

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

export function validarCEP(valor: string): Resultado {
  const cep = somenteDigitos(valor);
  if (!cep) return falha('Informe o CEP.');
  if (cep.length !== 8) return falha('O CEP tem 8 números.');
  if (/^0+$/.test(cep)) return falha('CEP inválido.');
  return ok();
}

export function validarUF(valor: string): Resultado {
  return (UFS as readonly string[]).includes((valor ?? '').toUpperCase()) ? ok() : falha('UF inválida.');
}

export function validarObrigatorio(valor: string, nomeCampo: string): Resultado {
  return (valor ?? '').trim() ? ok() : falha(`Informe ${nomeCampo}.`);
}

export type EnderecoDoCEP = {
  cep: string;
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
};

type Buscador = (url: string) => Promise<{ ok: boolean; json(): Promise<any> }>;

/**
 * Consulta o CEP no ViaCEP (gratuito, sem cadastro) para preencher rua, bairro, cidade e UF.
 * Devolve null quando o CEP não existe. A pessoa sempre confere e ajusta o pino no mapa depois.
 */
export async function buscarCEP(valor: string, buscador: Buscador = (url) => fetch(url)): Promise<EnderecoDoCEP | null> {
  const cep = somenteDigitos(valor);
  if (!validarCEP(cep).ok) return null;
  const resposta = await buscador(`https://viacep.com.br/ws/${cep}/json/`);
  if (!resposta.ok) throw new Error('Não foi possível consultar o CEP agora. Tente de novo.');
  const dados = await resposta.json();
  if (!dados || dados.erro === true || dados.erro === 'true') return null;
  return {
    cep,
    logradouro: dados.logradouro ?? '',
    bairro: dados.bairro ?? '',
    cidade: dados.localidade ?? '',
    uf: dados.uf ?? '',
  };
}
