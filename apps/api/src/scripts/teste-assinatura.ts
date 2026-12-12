/**
 * Teste da MENSALIDADE RECORRENTE no ambiente de TESTE do Mercado Pago (nada é cobrado de verdade).
 * Antes: npm run mp:preparar-loja-assinatura (servidor desligado). Depois, com o servidor ligado:
 *   npm run mp:teste-assinatura -- iniciar      cria a assinatura e grava o link do checkout em .teste-mp/checkout-assinatura.txt
 *   npm run mp:teste-assinatura -- acompanhar   espera os avisos do Mercado Pago até a loja ficar ATIVA
 *
 * Só funciona com a "Loja Teste Assinatura" (fictícia) criada pelo preparo: nunca mexe numa loja real.
 * Não mostra tokens nem chaves.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = (process.env.URL_API_LOCAL ?? 'http://localhost:3333').replace(/\/+$/, '');
const PASTA = join(process.cwd(), '.teste-mp');
const ARQ_SESSAO = join(PASTA, 'sessao-loja-assinatura.txt');
const ARQ_CHECKOUT = join(PASTA, 'checkout-assinatura.txt');
const MINUTOS = Number(process.env.MINUTOS_ESPERA_ASSINATURA ?? 15);
// Só para conferir este script sem credenciais: aprova pela rota de teste do servidor fictício.
const ficticio = process.env.ILOOK_TESTE_FICTICIO === '1';
const modo = process.argv[2] ?? 'iniciar';

function parar(texto: string, codigo = 1): never {
  console.log(`\n  FALHA ${texto}`);
  process.exit(codigo);
}

if (!existsSync(ARQ_SESSAO)) parar('falta a sessão da loja de teste. Rode antes "npm run mp:preparar-loja-assinatura" com o servidor desligado.');
const token = readFileSync(ARQ_SESSAO, 'utf8').trim();

async function chamar(metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
}

const hora = () => new Date().toLocaleTimeString('pt-BR');
const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;

const saude = (await fetch(`${BASE}/saude`).then((r) => r.json()).catch(() => null)) as { ok?: boolean; mercadoPago?: string } | null;
if (!saude?.ok) parar(`o servidor não respondeu em ${BASE}.`);
if (saude.mercadoPago !== 'REAL' && !ficticio) parar('o servidor está com o Mercado Pago FICTÍCIO. Preencha o MERCADOPAGO_ACCESS_TOKEN de TESTE no .env.');

const loja = await chamar('GET', '/minha-loja');
if (loja.status === 401) parar('a sessão da loja de teste venceu. Rode de novo "npm run mp:preparar-loja-assinatura" com o servidor desligado.');
if (loja.status !== 200) parar(`não deu para abrir a loja de teste (${loja.status}).`);
// Trava de segurança: só a loja fictícia criada pelo preparo.
if (!loja.json.ficticia || loja.json.nome !== 'Loja Teste Assinatura') parar('a sessão não é da "Loja Teste Assinatura" fictícia. Nada foi feito.');

// Trava de segurança: a assinatura só é criada se o token do .env for de uma conta de TESTE brasileira.
// Pergunta ao Mercado Pago (users/me) e nunca mostra o token.
async function exigirContaDeTeste() {
  try {
    process.loadEnvFile();
  } catch {
    // sem .env: usa só as variáveis do sistema
  }
  const tokenMp = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!tokenMp) parar('MERCADOPAGO_ACCESS_TOKEN está vazio em apps/api/.env.');
  const r = await fetch('https://api.mercadopago.com/users/me', { headers: { Authorization: `Bearer ${tokenMp}` } }).catch(() => null);
  const d = r?.ok ? ((await r.json().catch(() => null)) as Record<string, any> | null) : null;
  if (!d) parar(`não deu para confirmar a conta no Mercado Pago (${r?.status ?? 'sem internet'}). Nada foi feito.`);
  const tags: string[] = Array.isArray(d.tags) ? d.tags : [];
  if (!tags.includes('test_user')) {
    parar('o token do .env NÃO é de uma conta de TESTE do Mercado Pago. Por segurança, nenhuma assinatura foi criada. Use as credenciais de teste.');
  }
  if (d.site_id !== 'MLB') parar('a conta de teste não é do Brasil (MLB). Nada foi feito.');
  console.log('  OK    token de uma conta de TESTE do Brasil (nada é cobrado de verdade).');
  return tokenMp;
}

/** Status da assinatura de teste mais recente (não cancelada) desta loja, direto no Mercado Pago. */
async function statusNoMercadoPago(tokenMp: string, lojaId: string): Promise<string | null> {
  const r = await fetch(`https://api.mercadopago.com/preapproval/search?external_reference=${encodeURIComponent(lojaId)}`, {
    headers: { Authorization: `Bearer ${tokenMp}` },
  }).catch(() => null);
  if (!r?.ok) return null;
  const d = (await r.json().catch(() => null)) as { results?: any[] } | null;
  const lista = (d?.results ?? [])
    .filter((a) => String(a.external_reference ?? '') === lojaId && a.status !== 'cancelled')
    .sort((x, y) => String(y.date_created).localeCompare(String(x.date_created)));
  return lista[0]?.status ?? null;
}

if (modo === 'iniciar') {
  console.log(`Teste da mensalidade (ambiente de TESTE do Mercado Pago) — ${hora()}\n`);
  rmSync(ARQ_CHECKOUT, { force: true }); // nunca reabrir um checkout de outra vez
  const tokenMp = ficticio ? null : await exigirContaDeTeste();
  // Pede ao servidor para conferir no Mercado Pago antes de decidir (avisos de assinatura podem não chegar).
  await chamar('POST', '/minha-loja/assinatura/conferir', {});
  const antes = (await chamar('GET', '/minha-loja/assinatura')).json;
  console.log(`  OK    loja "${loja.json.nome}" (fictícia), mensalidade ${antes.status}, ${reais(antes.mensalidadeCentavos)}/mês`);
  if (antes.status === 'ATIVA') {
    rmSync(ARQ_CHECKOUT, { force: true });
    console.log('  OK    a mensalidade já está ATIVA. Nada a autorizar.');
    process.exit(0);
  }
  // Já autorizada no checkout (o Mercado Pago cobra sozinho): não cancela, só espera o Ilook conferir.
  const noMp = tokenMp ? await statusNoMercadoPago(tokenMp, loja.json.id) : null;
  if (antes.status === 'AGUARDANDO_PAGAMENTO' || noMp === 'authorized') {
    console.log('  OK    a assinatura de teste já foi AUTORIZADA no Mercado Pago. Nada novo foi criado;');
    console.log('        o servidor confere a cobrança no Mercado Pago e ativa a loja.');
    process.exit(0);
  }
  // Teste refeito: a assinatura de teste anterior que não foi autorizada (checkout abandonado, cartão recusado)
  // é cancelada no Mercado Pago de teste, e uma nova é criada. Só na "Loja Teste Assinatura" fictícia (trava acima).
  const cancelar = await chamar('POST', '/minha-loja/assinatura/cancelar', {});
  if (cancelar.status !== 204) parar(`não deu para cancelar a assinatura de teste anterior (${cancelar.status}). Nada novo foi criado.`);
  if ((await chamar('GET', '/minha-loja/assinatura')).json.status === 'CANCELADA') {
    console.log('  OK    assinatura de teste anterior (não autorizada) cancelada no Mercado Pago de teste; criando uma nova');
  }
  const inicio = await chamar('POST', '/minha-loja/assinatura', {});
  if (inicio.status !== 200) {
    parar(`o servidor não criou a assinatura (${inicio.status}): ${inicio.json?.erro ?? ''} ${inicio.json?.detalhe ? `[${inicio.json.detalhe}]` : ''}`);
  }
  const url: string | null = inicio.json.checkoutUrl;
  if (ficticio) {
    const r = await chamar('POST', `/dev/assinatura/${loja.json.id}`, {});
    console.log(`  AVISO Mercado Pago FICTÍCIO: aprovação simulada pelos webhooks (${r.status}).`);
    rmSync(ARQ_CHECKOUT, { force: true });
    process.exit(0);
  }
  if (!url || !/^https:\/\/(www\.)?mercadopago\.com\.br\//.test(url) || /['"\s]/.test(url)) parar('o link de checkout devolvido não é do Mercado Pago. Nada foi aberto.');
  writeFileSync(ARQ_CHECKOUT, url);
  console.log('  OK    assinatura criada no Mercado Pago, aguardando a autorização no checkout');
  console.log(`\n  Link do checkout (ambiente de teste):\n  ${url}`);
  process.exit(0);
}

// ---------------- acompanhar
console.log(`\n  Esperando os avisos do Mercado Pago (até ${MINUTOS} min). Status a cada mudança:`);
let ultimo = '';
const fim = Date.now() + MINUTOS * 60_000;
let volta = 0;
while (Date.now() < fim) {
  // A cada ~30 s pede ao servidor para conferir no Mercado Pago (além da rotina do servidor e dos webhooks).
  const e = (volta++ % 6 === 0 ? await chamar('POST', '/minha-loja/assinatura/conferir', {}) : await chamar('GET', '/minha-loja/assinatura')).json;
  if (e?.status && e.status !== ultimo) {
    ultimo = e.status;
    const extra = e.status === 'EM_TOLERANCIA' && e.toleranciaAte ? ` (regularizar até ${String(e.toleranciaAte).slice(0, 10)})` : '';
    console.log(`  ${hora()}  ${e.status}${extra}`);
  }
  if (ultimo === 'ATIVA') {
    const l = (await chamar('GET', '/minha-loja')).json;
    console.log(`\n  OK    MENSALIDADE ATIVA: a cobrança aprovada foi confirmada com o Mercado Pago e a loja ficou ${l.assinaturaStatus}.`);
    rmSync(ARQ_CHECKOUT, { force: true });
    process.exit(0);
  }
  if (ultimo === 'EM_TOLERANCIA') {
    parar('a cobrança foi RECUSADA: a loja entrou na tolerância de 7 dias. Use o cartão de teste com o titular APRO para aprovar.', 3);
  }
  await new Promise((r) => setTimeout(r, 5000));
}
parar(
  `depois de ${MINUTOS} min a mensalidade ficou "${ultimo || 'sem resposta'}". Confira: a autorização foi concluída no checkout com a conta ` +
    'COMPRADORA de teste e o cartão de teste com titular APRO. Rode o conferir-assinatura.bat para ver o que o ' +
    'Mercado Pago sabe. O servidor continua conferindo sozinho a cada 2 minutos enquanto estiver ligado.',
  2,
);
