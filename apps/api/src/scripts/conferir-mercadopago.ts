/**
 * Confere a ligação com o Mercado Pago, sem cobrar nada:
 *   npm run mp:conferir
 *   npm run mp:conferir -- https://seu-endereco.trycloudflare.com
 *
 * 1. O Access Token do .env funciona? De qual conta é?
 * 2. A assinatura secreta do webhook está no .env?
 * 3. (Com o endereço público) A internet chega neste servidor, e o webhook recusa aviso sem assinatura?
 *
 * Nunca mostra o token nem a assinatura secreta.
 */
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só as variáveis do sistema
}

const ok = (t: string) => console.log(`  OK    ${t}`);
const falha = (t: string) => console.log(`  FALHA ${t}`);
const aviso = (t: string) => console.log(`  AVISO ${t}`);
let problemas = 0;

async function conferirToken() {
  console.log('\n1. Access Token do Mercado Pago');
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!token) {
    falha('MERCADOPAGO_ACCESS_TOKEN está vazio em apps/api/.env. Sem ele o servidor usa o Mercado Pago fictício.');
    problemas++;
    return;
  }
  try {
    const r = await fetch('https://api.mercadopago.com/users/me', { headers: { Authorization: `Bearer ${token}` } });
    const d = (await r.json().catch(() => null)) as Record<string, any> | null;
    if (r.status === 401 || r.status === 403) {
      falha('o Mercado Pago recusou o token. Copie de novo em Suas integrações > sua aplicação > Credenciais.');
      problemas++;
      return;
    }
    if (!r.ok || !d) {
      falha(`o Mercado Pago respondeu ${r.status}. Tente de novo em instantes.`);
      problemas++;
      return;
    }
    ok(`token aceito. Conta ${d.id} (${d.nickname ?? 'sem apelido'}), país ${d.site_id ?? '?'}.`);
    if (d.site_id && d.site_id !== 'MLB') {
      aviso('esta conta não é do Brasil (MLB). Pix só funciona em conta brasileira.');
    }
    const tags: string[] = Array.isArray(d.tags) ? d.tags : [];
    if (tags.includes('test_user')) ok('é uma conta de TESTE: nada é cobrado de verdade.');
    else aviso('não parece conta de teste. Confira se copiou as credenciais de TESTE (o token de teste também começa com APP_USR).');
  } catch (erro) {
    falha(`não foi possível falar com o Mercado Pago (${(erro as Error).message}). Confira a internet.`);
    problemas++;
  }
}

function conferirSegredo() {
  console.log('\n2. Assinatura secreta do webhook');
  const segredo = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
  if (!segredo) {
    falha('MERCADOPAGO_WEBHOOK_SECRET está vazio. Sem ela o servidor recusa todos os avisos do Mercado Pago (401).');
    console.log('        Copie em Suas integrações > sua aplicação > Webhooks > Assinatura secreta.');
    problemas++;
    return;
  }
  ok(`assinatura secreta preenchida (${segredo.length} caracteres).`);
}

async function conferirEndereco(endereco: string) {
  console.log('\n3. Endereço público (túnel ou servidor publicado)');
  const base = endereco.replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) {
    falha('o endereço precisa começar com https:// (o Mercado Pago só manda aviso para HTTPS).');
    problemas++;
    return;
  }
  try {
    const r = await fetch(`${base}/saude`);
    const d = (await r.json().catch(() => null)) as Record<string, any> | null;
    if (!r.ok || !d?.ok) {
      falha(`${base}/saude não respondeu como o servidor do Ilook (status ${r.status}). O servidor e o túnel estão ligados?`);
      problemas++;
      return;
    }
    ok(`a internet chega no servidor do Ilook (Mercado Pago ${d.mercadoPago === 'REAL' ? 'de verdade' : 'FICTÍCIO'}).`);
    if (d.mercadoPago !== 'REAL') {
      aviso('o servidor ligado está com o Mercado Pago fictício. Pare (Ctrl+C) e ligue de novo depois de preencher o .env.');
    }
    const w = await fetch(`${base}/webhooks/mercadopago?data.id=1&type=payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'payment', data: { id: '1' } }),
    });
    if (w.status === 401) ok('o webhook recusa aviso sem assinatura (como deve ser).');
    else {
      falha(`o webhook respondeu ${w.status} para um aviso sem assinatura; o esperado era 401.`);
      problemas++;
    }
    console.log(`\n  Cole este endereço no painel do Mercado Pago (Webhooks > modo de teste):\n  ${base}/webhooks/mercadopago`);
  } catch (erro) {
    falha(`não foi possível abrir ${base} (${(erro as Error).message}). O túnel está ligado?`);
    problemas++;
  }
}

console.log('Conferindo a ligação com o Mercado Pago (nada é cobrado)…');
await conferirToken();
conferirSegredo();
const endereco = process.argv[2] ?? process.env.URL_PUBLICA_API;
if (endereco) await conferirEndereco(endereco);
else console.log('\n3. Endereço público: pulado. Rode de novo com o endereço do túnel: npm run mp:conferir -- https://…');

console.log(problemas ? `\n${problemas} problema(s) para resolver.` : '\nTudo certo.');
process.exit(problemas ? 1 : 0);

export {};
