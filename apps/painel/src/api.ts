/**
 * Conversa com o servidor do Ilook (modo com servidor). O login fica só nesta aba do navegador
 * (sessionStorage): fechou a aba, precisa entrar de novo. Nunca guarda senha.
 */
const BASE = String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const CHAVE = 'ilook.painel.sessao';

let token: string | null = null;

export function lerTokenGuardado(): string | null {
  if (token) return token;
  try {
    token = sessionStorage.getItem(CHAVE);
  } catch {
    token = null;
  }
  return token;
}

export function guardarToken(novo: string | null) {
  token = novo;
  try {
    if (novo) sessionStorage.setItem(CHAVE, novo);
    else sessionStorage.removeItem(CHAVE);
  } catch {
    // navegador sem armazenamento: vale enquanto a página estiver aberta
  }
}

export class ErroApi extends Error {
  constructor(
    public status: number,
    mensagem: string,
    public campos?: Record<string, string>,
  ) {
    super(mensagem);
  }
}

export async function api<T = unknown>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const t = lerTokenGuardado();
  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers: { ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  const dados = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new ErroApi(r.status, (dados as any)?.erro ?? 'Não deu certo. Tente de novo.', (dados as any)?.campos);
  return dados as T;
}

export async function baixarTextoAutenticado(caminho: string): Promise<string> {
  const t = lerTokenGuardado();
  const r = await fetch(`${BASE}${caminho}`, {
    method: 'GET',
    headers: t ? { Authorization: `Bearer ${t}` } : undefined,
  });
  const texto = await r.text();
  if (!r.ok) {
    let msg = 'Não foi possível exportar o extrato.';
    try { msg = JSON.parse(texto)?.erro ?? msg; } catch {}
    throw new ErroApi(r.status, msg);
  }
  return texto;
}
