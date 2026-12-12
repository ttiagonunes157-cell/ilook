import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Confere se a notificação veio mesmo do Mercado Pago.
 * O header x-signature traz "ts=...,v1=...". O v1 é um HMAC-SHA256 (hexadecimal), feito com a
 * assinatura secreta da aplicação, sobre o texto "id:[data.id];request-id:[x-request-id];ts:[ts];".
 * Valores que não vieram na notificação ficam fora do texto.
 */
export function montarManifesto(dataId: string | undefined, xRequestId: string | undefined, ts: string, minusculas = true): string {
  let manifesto = '';
  if (dataId) manifesto += `id:${minusculas && /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (xRequestId) manifesto += `request-id:${xRequestId};`;
  return `${manifesto}ts:${ts};`;
}

export function lerXSignature(valor: string | undefined): { ts?: string; v1?: string } {
  const partes: Record<string, string> = {};
  for (const parte of (valor ?? '').split(',')) {
    const [chave, ...resto] = parte.split('=');
    if (chave && resto.length) partes[chave.trim()] = resto.join('=').trim();
  }
  return { ts: partes.ts, v1: partes.v1 };
}

export function assinar(manifesto: string, segredo: string): string {
  return createHmac('sha256', segredo).update(manifesto).digest('hex');
}

export function assinaturaValida(e: {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string | undefined;
  segredo: string;
}): boolean {
  if (!e.segredo) return false;
  const { ts, v1 } = lerXSignature(e.xSignature);
  if (!ts || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  const recebido = Buffer.from(v1.toLowerCase());
  // Ids com letras (ex.: ORD01…) entram em minúsculas, segundo o Mercado Pago. Por garantia, aceita também como chegou.
  return [true, false].some((minusculas) =>
    timingSafeEqual(recebido, Buffer.from(assinar(montarManifesto(e.dataId, e.xRequestId, ts, minusculas), e.segredo))),
  );
}

/** Monta um x-signature válido (usado só nos testes e no Mercado Pago fictício de desenvolvimento). */
export function gerarXSignature(dataId: string, xRequestId: string, segredo: string, ts = String(Date.now())): string {
  return `ts=${ts},v1=${assinar(montarManifesto(dataId, xRequestId, ts), segredo)}`;
}
