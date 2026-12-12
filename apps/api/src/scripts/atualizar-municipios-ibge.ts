import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = 'https://servicodados.ibge.gov.br/api/v1/localidades';
type UfIbge = { id: number; sigla: string; nome: string; regiao: { nome: string } };
type MunicipioIbge = {
  id: number;
  nome: string;
  microrregiao?: { mesorregiao?: { UF?: UfIbge } };
  'regiao-imediata'?: { 'regiao-intermediaria'?: { UF?: UfIbge } };
};

async function buscar<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`IBGE respondeu HTTP ${r.status} em ${url}`);
  return r.json() as Promise<T>;
}

const estados = await buscar<UfIbge[]>(`${BASE}/estados?orderBy=nome`);
const municipios = await buscar<MunicipioIbge[]>(`${BASE}/municipios?orderBy=nome`);
if (estados.length !== 27 || municipios.length < 5_000) {
  throw new Error(`Resposta incompleta do IBGE: ${estados.length} estados e ${municipios.length} municípios.`);
}

const lista = municipios.map((m) => {
  const uf = m['regiao-imediata']?.['regiao-intermediaria']?.UF ?? m.microrregiao?.mesorregiao?.UF;
  if (!uf || !/^\d{7}$/.test(String(m.id))) throw new Error(`Município sem código/UF válido: ${m.nome}`);
  return { codigo: String(m.id), nome: m.nome, uf: uf.sigla, estado: uf.nome, regiao: uf.regiao.nome };
});
if (new Set(lista.map((m) => m.codigo)).size !== lista.length) throw new Error('A resposta do IBGE contém códigos de município duplicados.');

const arquivo = fileURLToPath(new URL('../dados/municipios-ibge.json', import.meta.url));
await mkdir(new URL('../dados/', import.meta.url), { recursive: true });
await writeFile(arquivo, JSON.stringify({
  fonte: 'IBGE API de Localidades',
  url: `${BASE}/municipios`,
  atualizadoEm: new Date().toISOString().slice(0, 10),
  estados: estados.map((e) => ({ codigo: String(e.id), sigla: e.sigla, nome: e.nome, regiao: e.regiao.nome })),
  municipios: lista,
}), 'utf8');
console.info(`Base atualizada: ${estados.length} UFs e ${lista.length} municípios (${arquivo}).`);
