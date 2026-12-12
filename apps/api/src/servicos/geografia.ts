import { readFileSync } from 'node:fs';
import type { Banco, Linha } from '../banco';
import { conflito, pedidoInvalido } from '../erros';

type Estado = { codigo: string; sigla: string; nome: string; regiao: string };
export type Municipio = { codigo: string; nome: string; uf: string; estado: string; regiao: string };
type BaseGeografica = { fonte: string; url: string; atualizadoEm: string; estados: Estado[]; municipios: Municipio[] };

const base = JSON.parse(readFileSync(new URL('../dados/municipios-ibge.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')) as BaseGeografica;
const porCodigo = new Map(base.municipios.map((m) => [m.codigo, m]));
const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g, '');

export function listarEstados() {
  return base.estados;
}

export function buscarMunicipios(uf: string | undefined, termo: string | undefined) {
  const sigla = (uf ?? '').trim().toUpperCase();
  if (sigla && !base.estados.some((e) => e.sigla === sigla)) throw pedidoInvalido('Selecione uma UF válida.');
  const busca = (termo ?? '').trim();
  if (!sigla && busca.length < 2) return [];
  const alvo = chave(busca);
  return base.municipios
    .filter((m) => (!sigla || m.uf === sigla) && (!alvo || chave(m.nome).includes(alvo)))
    .slice(0, sigla ? 50 : 30);
}

export function municipioPorCodigo(codigo: unknown): Municipio | null {
  return typeof codigo === 'string' ? porCodigo.get(codigo) ?? null : null;
}

export function municipioPorNomeUF(nome: unknown, uf: unknown): Municipio | null {
  if (typeof nome !== 'string' || typeof uf !== 'string') return null;
  const n = chave(nome.trim());
  const u = uf.trim().toUpperCase();
  if (!n || !u) return null;
  return base.municipios.find((m) => m.uf === u && chave(m.nome) === n) ?? null;
}

export async function salvarPreferenciaLocalizacao(banco: Banco, usuarioId: string, municipioIbge: unknown, modoBusca: unknown) {
  const municipio = municipioPorCodigo(municipioIbge);
  if (!municipio) throw pedidoInvalido('Escolha uma cidade da lista oficial do IBGE.');
  if (modoBusca !== 'LOCAL' && modoBusca !== 'NACIONAL') throw pedidoInvalido('Escolha o modo de busca local ou nacional.');
  await banco.query(
    `insert into preferencias_localizacao (usuario_id, municipio_ibge, modo_busca, atualizado_em)
     values ($1,$2,$3,now())
     on conflict (usuario_id) do update set municipio_ibge=excluded.municipio_ibge, modo_busca=excluded.modo_busca, atualizado_em=now()`,
    [usuarioId, municipio.codigo, modoBusca],
  );
  return { municipio, modoBusca };
}

export async function obterPreferenciaLocalizacao(banco: Banco, usuarioId: string) {
  const [p] = await banco.query('select municipio_ibge,modo_busca from preferencias_localizacao where usuario_id=$1', [usuarioId]);
  const municipio = p ? municipioPorCodigo(p.municipio_ibge) : null;
  return municipio ? { municipio, modoBusca: p.modo_busca as 'LOCAL' | 'NACIONAL' } : null;
}

/** Liga cadastros antigos de loja ao código IBGE quando cidade e UF identificam município sem ambiguidade. */
export async function preencherMunicipiosDeLojas(banco: Banco) {
  const lojas = await banco.query<{ id: string; endereco: Record<string, unknown> }>('select id,endereco from lojas where municipio_ibge is null');
  let atualizadas = 0;
  for (const loja of lojas) {
    const endereco = loja.endereco && typeof loja.endereco === 'object' ? loja.endereco : {};
    const municipio = municipioPorNomeUF(endereco.cidade, endereco.uf);
    if (!municipio) continue;
    const resultado = await banco.query('update lojas set municipio_ibge=$2 where id=$1 and municipio_ibge is null returning id', [loja.id, municipio.codigo]);
    atualizadas += resultado.length;
  }
  return atualizadas;
}

/** Enquanto os Correios/transportadora não estiverem integrados, o frete local não pode aceitar outro município. */
export function validarDestinoLocal(loja: Linha, endereco: { cidade?: unknown; uf?: unknown }) {
  const destino = municipioPorNomeUF(endereco.cidade, endereco.uf);
  const origem = municipioPorCodigo(loja.municipio_ibge) ?? municipioPorNomeUF(loja.endereco?.cidade, loja.endereco?.uf);
  if (!destino) throw pedidoInvalido('Escolha um município brasileiro válido para o endereço de entrega.');
  if (origem && destino.codigo !== origem.codigo) {
    throw conflito('Esta loja ainda não tem entrega para outra cidade. O envio interestadual será liberado quando uma transportadora estiver integrada.');
  }
  return destino;
}

export const metadadosGeograficos = { fonte: base.fonte, url: base.url, atualizadoEm: base.atualizadoEm, estados: base.estados.length, municipios: base.municipios.length };
