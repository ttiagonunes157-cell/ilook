/**
 * Conferência SÓ DE LEITURA da mensalidade de teste: pergunta ao Mercado Pago em que estado estão as assinaturas
 * da "Loja Teste Assinatura" e as cobranças delas, e compara com o que o Ilook sabe.
 *   npm run mp:conferir-assinatura        (com o servidor ligado; ou dois cliques em conferir-assinatura.bat)
 *
 * Não grava nada, não ativa a loja, não muda nada no Mercado Pago. Não mostra tokens nem e-mails.
 * Serve para separar "o Mercado Pago não cobrou" de "cobrou, mas o aviso (webhook) não chegou".
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só as variáveis do sistema
}

const BASE = (process.env.URL_API_LOCAL ?? 'http://localhost:3333').replace(/\/+$/, '');
const MP = 'https://api.mercadopago.com';
const ARQ_SESSAO = join(process.cwd(), '.teste-mp', 'sessao-loja-assinatura.txt');

function parar(texto: string): never {
  console.log(`\n  FALHA ${texto}`);
  process.exit(1);
}
const hora = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' }) : '-';
const curto = (id: unknown) => {
  const s = String(id ?? '');
  return s.length > 12 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s;
};

const tokenMp = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
if (!tokenMp) parar('MERCADOPAGO_ACCESS_TOKEN está vazio em apps/api/.env.');
async function mp(caminho: string): Promise<{ status: number; json: any }> {
  const r = await fetch(`${MP}${caminho}`, { headers: { Authorization: `Bearer ${tokenMp}` } }).catch(() => null);
  if (!r) parar('não foi possível falar com o Mercado Pago. Confira a internet.');
  return { status: r.status, json: await r.json().catch(() => null) };
}

console.log('Conferência da mensalidade de teste (só leitura: nada é gravado nem ativado)\n');

// 1. Só com conta de TESTE do Brasil.
const eu = await mp('/users/me');
if (eu.status !== 200) parar(`o Mercado Pago recusou o token (${eu.status}).`);
if (!(Array.isArray(eu.json?.tags) && eu.json.tags.includes('test_user'))) parar('o token do .env não é de uma conta de TESTE. Nada foi consultado.');
console.log('  OK    token de uma conta de TESTE do Mercado Pago');

// 2. A loja de teste, pelo servidor local (mesma trava do teste: só a loja fictícia).
if (!existsSync(ARQ_SESSAO)) parar('falta a sessão da loja de teste (.teste-mp). Rode antes o testar-assinatura.bat.');
const sessao = readFileSync(ARQ_SESSAO, 'utf8').trim();
const local = async (caminho: string) => {
  const r = await fetch(`${BASE}${caminho}`, { headers: { Authorization: `Bearer ${sessao}` } }).catch(() => null);
  if (!r) parar(`o servidor do Ilook não respondeu em ${BASE}. Deixe a janela do testar-assinatura.bat aberta.`);
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const loja = await local('/minha-loja');
if (loja.status !== 200) parar(`não deu para abrir a loja de teste (${loja.status}).`);
if (!loja.json.ficticia || loja.json.nome !== 'Loja Teste Assinatura') parar('a sessão não é da "Loja Teste Assinatura" fictícia.');
const noIlook = (await local('/minha-loja/assinatura')).json;
console.log(`  OK    no Ilook: loja "${loja.json.nome}" com mensalidade ${noIlook?.status ?? '?'}`);

// 3. O que o Mercado Pago sabe das assinaturas desta loja (external_reference = id da loja).
const busca = await mp(`/preapproval/search?external_reference=${encodeURIComponent(loja.json.id)}&limit=50`);
if (busca.status !== 200) parar(`o Mercado Pago não deixou buscar as assinaturas (${busca.status}: ${busca.json?.message ?? ''}).`);
const assinaturas: any[] = (busca.json?.results ?? [])
  .filter((a: any) => String(a.external_reference ?? '') === loja.json.id)
  .sort((a: any, b: any) => String(b.date_created).localeCompare(String(a.date_created)));
if (!assinaturas.length) parar('o Mercado Pago não tem assinatura desta loja de teste.');

console.log(`\n  No Mercado Pago (${assinaturas.length} assinatura(s) desta loja, mais recente primeiro):`);
let cobradaAprovada = false;
for (const [i, a] of assinaturas.slice(0, 4).entries()) {
  console.log(
    `\n  ${i === 0 ? '>' : ' '} assinatura ${curto(a.id)}: ${a.status} | criada ${hora(a.date_created)} | ` +
      `R$ ${Number(a.auto_recurring?.transaction_amount ?? 0).toFixed(2).replace('.', ',')} ${a.auto_recurring?.currency_id ?? ''} | ` +
      `próxima cobrança ${hora(a.next_payment_date)}`,
  );
  const faturas = await mp(`/authorized_payments/search?preapproval_id=${encodeURIComponent(a.id)}`);
  if (faturas.status !== 200) {
    console.log(`      (não deu para ver as cobranças: ${faturas.status} ${faturas.json?.message ?? ''})`);
    continue;
  }
  const lista: any[] = faturas.json?.results ?? [];
  if (!lista.length) console.log('      nenhuma cobrança ainda');
  for (const f of lista) {
    const pago = f.payment?.status ?? '-';
    console.log(
      `      cobrança ${curto(f.id)}: ${f.status ?? '-'} | pagamento ${pago}${f.payment?.status_detail ? ` (${f.payment.status_detail})` : ''} | ` +
        `R$ ${Number(f.transaction_amount ?? 0).toFixed(2).replace('.', ',')} | ${hora(f.date_created)}`,
    );
    if (i === 0 && (pago === 'approved' || f.summarized === 'approved')) cobradaAprovada = true;
  }
}

// 4. Conclusão.
const maisRecente = assinaturas[0];
console.log('\n  Conclusão:');
if (noIlook?.status === 'ATIVA') {
  console.log('  OK    o Ilook já recebeu os avisos e a loja está ATIVA.');
} else if (cobradaAprovada) {
  console.log('  AVISO o Mercado Pago COBROU e APROVOU a mensalidade, mas o aviso (webhook) não chegou ao Ilook.');
  console.log('        O problema é só a entrega dos avisos. Confira "Notificações enviadas" no painel.');
} else if (maisRecente.status === 'authorized') {
  console.log('  AVISO a assinatura foi AUTORIZADA, mas a primeira cobrança ainda não aparece como aprovada no Mercado Pago.');
} else {
  console.log(`  AVISO a assinatura mais recente está "${maisRecente.status}" no Mercado Pago (ainda não autorizada no checkout).`);
}
