/**
 * COFRE: criptografia dos dados pessoais e bancários no banco.
 *
 * - Cifra: AES-256-GCM (confidencial e à prova de adulteração), com um IV aleatório por valor.
 *   Formato guardado: "v1.<iv>.<tag>.<dados>" (base64url). Sem a chave, o banco vazado não revela nada.
 * - Índice cego: HMAC-SHA256 do valor (ex.: CPF), para continuar barrando cadastro repetido sem guardar o CPF.
 * - As duas chaves saem de UMA chave mestra (CHAVE_DADOS, 32 bytes em base64) por HKDF.
 *
 * A chave mestra NUNCA fica no banco nem no Git. Em produção vem da hospedagem (variável secreta).
 * No computador de desenvolvimento, é criada uma vez e guardada ao lado do banco local.
 * Perder a chave = perder os dados cifrados. Guarde uma cópia em local seguro (cofre de senhas).
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config';

const PREFIXO = 'v1.';
let chaveCifra: Buffer | null = null;
let chaveIndice: Buffer | null = null;

export function configurarCofre(mestra: Buffer) {
  if (mestra.length !== 32) throw new Error('A chave de dados (CHAVE_DADOS) precisa ter 32 bytes (base64 de 32 bytes).');
  chaveCifra = Buffer.from(hkdfSync('sha256', mestra, Buffer.alloc(0), 'ilook:cifra:v1', 32));
  chaveIndice = Buffer.from(hkdfSync('sha256', mestra, Buffer.alloc(0), 'ilook:indice:v1', 32));
}

/**
 * Liga o cofre com a chave certa para o ambiente:
 * homologação/produção = CHAVE_DADOS (obrigatória); testes = chave aleatória; desenvolvimento = arquivo ao lado do banco local.
 */
export function prepararCofre(config: Config) {
  if (config.chaveDados) return configurarCofre(config.chaveDados);
  if (config.ambiente === 'production' || config.ambiente === 'staging') {
    throw new Error(`Em ${config.ambiente === 'staging' ? 'homologação' : 'produção'}, defina CHAVE_DADOS.`);
  }
  if (config.ambiente === 'test') return configurarCofre(randomBytes(32));
  mkdirSync(config.pastaDadosLocais, { recursive: true });
  const arquivo = join(config.pastaDadosLocais, 'chave-dados.txt');
  if (!existsSync(arquivo)) writeFileSync(arquivo, randomBytes(32).toString('base64'), { mode: 0o600 });
  configurarCofre(Buffer.from(readFileSync(arquivo, 'utf8').trim(), 'base64'));
}

function exigirCofre(): { cifra: Buffer; indice: Buffer } {
  if (!chaveCifra || !chaveIndice) throw new Error('Cofre de dados não configurado (prepararCofre).');
  return { cifra: chaveCifra, indice: chaveIndice };
}

export const cofrePronto = () => !!chaveCifra && !!chaveIndice;

export const estaCifrado = (v: unknown): v is string => typeof v === 'string' && v.startsWith(PREFIXO);

export function cifrar(texto: string): string {
  const { cifra } = exigirCofre();
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cifra, iv);
  const dados = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return `${PREFIXO}${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${dados.toString('base64url')}`;
}

/** Abre um valor cifrado. Texto antigo (ainda sem cifra) volta como está; null/undefined também. */
export function decifrar<T>(v: T): T | string {
  if (!estaCifrado(v)) return v;
  const { cifra } = exigirCofre();
  const [iv, tag, dados] = v.slice(PREFIXO.length).split('.');
  const d = createDecipheriv('aes-256-gcm', cifra, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
}

/** Índice cego: mesmo valor → mesmo índice, sem dar para voltar ao valor sem a chave. */
export function indiceCego(texto: string): string {
  const { indice } = exigirCofre();
  return createHmac('sha256', indice).update(String(texto)).digest('hex');
}

/** Objeto inteiro cifrado dentro de um campo jsonb: { "c": "v1...." }. */
export const cifrarJson = (obj: unknown) => ({ c: cifrar(JSON.stringify(obj)) });

export function decifrarJson<T = any>(v: unknown): T {
  if (v && typeof v === 'object' && estaCifrado((v as { c?: unknown }).c)) return JSON.parse(decifrar((v as { c: string }).c) as string);
  return v as T;
}

/** Dados de recebimento da loja: tipo legível (as rotinas filtram por ele), chave e conta cifradas. */
const CAMPOS_RECEBIMENTO = ['chave', 'banco', 'agencia', 'conta'] as const;

export function cifrarRecebimento<T extends Record<string, unknown>>(r: T): T {
  const saida: Record<string, unknown> = { ...r };
  for (const k of CAMPOS_RECEBIMENTO) if (typeof saida[k] === 'string' && !estaCifrado(saida[k])) saida[k] = cifrar(saida[k] as string);
  return saida as T;
}

export function decifrarRecebimento<T = Record<string, any>>(r: unknown): T {
  if (!r || typeof r !== 'object') return r as T;
  const saida: Record<string, unknown> = { ...(r as Record<string, unknown>) };
  for (const k of CAMPOS_RECEBIMENTO) if (estaCifrado(saida[k])) saida[k] = decifrar(saida[k]);
  return saida as T;
}
