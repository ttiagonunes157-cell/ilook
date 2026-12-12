import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const scrypt = (senha: string, sal: Buffer, tamanho: number, opcoes: ScryptOptions) =>
  new Promise<Buffer>((ok, falha) => scryptCb(senha, sal, tamanho, opcoes, (e, chave) => (e ? falha(e) : ok(chave))));

/** Custo do scrypt (2^15, recomendação atual). Senhas guardadas com custo menor são reforçadas no próximo login. */
const N = 32768;
const R = 8;
const P = 1;
/** Memória máxima do scrypt (o padrão do Node, 32 MB, fica no limite com N = 2^15). */
const MAXMEM = 64 * 1024 * 1024;
/** Senha muito longa só serve para gastar processador do servidor. */
export const SENHA_MAXIMA = 128;

export async function gerarHashSenhaComCusto(senha: string, n: number): Promise<string> {
  const sal = randomBytes(16);
  const chave = await scrypt(senha, sal, 64, { N: n, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${n}$${R}$${P}$${sal.toString('base64')}$${chave.toString('base64')}`;
}

/** Guarda a senha embaralhada (scrypt com sal). A senha em si nunca é gravada. */
export const gerarHashSenha = (senha: string) => gerarHashSenhaComCusto(senha, N);

export async function conferirSenha(senha: string, hash: string): Promise<boolean> {
  const [alg, n, r, p, sal64, chave64] = String(hash ?? '').split('$');
  if (alg !== 'scrypt' || !sal64 || !chave64) return false;
  const custo = { N: Number(n), r: Number(r), p: Number(p) };
  // Só aceita parâmetros que o próprio Ilook gera (um hash adulterado não vira ataque ao processador).
  if (![16384, 32768].includes(custo.N) || custo.r !== R || custo.p !== P) return false;
  const esperada = Buffer.from(chave64, 'base64');
  if (esperada.length !== 64) return false;
  const calculada = await scrypt(senha, Buffer.from(sal64, 'base64'), esperada.length, { ...custo, maxmem: MAXMEM });
  return timingSafeEqual(calculada, esperada);
}

/** A senha foi guardada com custo menor que o atual? (reforçar no próximo login) */
export const precisaReforcar = (hash: string) => !String(hash ?? '').startsWith(`scrypt$${N}$${R}$${P}$`);

/** Compara dois textos sem revelar, pelo tempo, quantos caracteres batem. */
export function iguaisSemVazarTempo(a: string, b: string): boolean {
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

/** Token de sessão aleatório. No banco fica só o hash dele. */
export function novoToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Código de entrega de 4 números, gerado com aleatoriedade segura. */
export const novoCodigoEntrega = () => String(randomInt(0, 10000)).padStart(4, '0');

/** Hash curto de um texto qualquer (usado em chaves de idempotência). */
export const resumo = (texto: string) => createHash('sha256').update(texto).digest('hex').slice(0, 32);
