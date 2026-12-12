/**
 * Teste de ponta a ponta com o Mercado Pago de TESTE (nada é cobrado de verdade):
 *   npm run mp:teste-pix
 *
 * Com o servidor ligado (Mercado Pago real, credenciais de teste) e o webhook configurado:
 * 1. entra (ou cria) o cliente de teste "Apro Teste" — no modo de teste o Mercado Pago aprova sozinho o Pix de "APRO";
 * 2. faz um pedido com Pix numa loja aberta;
 * 3. espera o aviso do Mercado Pago (webhook) mudar o pedido para PAGO.
 * Se o pedido ficar PAGO, o caminho inteiro funcionou: Pix → Mercado Pago → webhook assinado → pedido pago.
 */
import { aceitesAtuais } from '@ilook/shared';

const BASE = (process.env.URL_API_LOCAL ?? 'http://localhost:3333').replace(/\/+$/, '');
if (!/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(BASE)) {
  parar('este teste usa uma conta de demonstração local. Use a API em localhost.');
}
const CLIENTE = {
  nome: 'Apro Teste',
  cpf: '529.982.247-25',
  nascimento: '01/01/1990',
  celular: '(37) 99999-1234',
  email: 'apro.teste@testuser.com',
  senha: 'teste12345',
  confirmacao: 'teste12345',
  aceites: aceitesAtuais('CLIENTE'),
};
const ENDERECO = { cep: '35500-001', logradouro: 'Rua Goiás', numero: '500', complemento: 'Teste', bairro: 'Centro', cidade: 'Divinópolis', uf: 'MG' };

async function chamar(metodo: string, caminho: string, token?: string, corpo?: unknown) {
  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    redirect: 'error',
    headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
}

function parar(texto: string): never {
  console.log(`\n  FALHA ${texto}`);
  process.exit(1);
}

console.log('Teste do Pix com o Mercado Pago de teste\n');

const saude = await chamar('GET', '/saude').catch(() => null);
if (!saude?.json?.ok) parar(`o servidor não respondeu em ${BASE}. Ligue com "npm run dev".`);
// Só para conferir este script sem credenciais: ILOOK_TESTE_FICTICIO=1 aprova pelo botão de teste do servidor.
const ficticio = process.env.ILOOK_TESTE_FICTICIO === '1';
if (saude.json.mercadoPago !== (ficticio ? 'FICTICIO' : 'REAL')) parar('o modo de pagamento do servidor local não corresponde ao teste solicitado.');
console.log(ficticio ? '  AVISO servidor com o Mercado Pago FICTÍCIO (só conferindo o script)' : '  OK    servidor ligado com o Mercado Pago de verdade (credenciais de teste)');

let token: string;
const entrar = await chamar('POST', '/sessoes', undefined, { email: CLIENTE.email, senha: CLIENTE.senha });
if (entrar.status === 200 || entrar.status === 201) token = entrar.json.token;
else {
  const novo = await chamar('POST', '/contas/cliente', undefined, CLIENTE);
  if (novo.status !== 201) parar(`não deu para criar o cliente de teste (HTTP ${novo.status}).`);
  token = novo.json.token;
}
console.log('  OK    cliente de teste autenticado.');

const lojas = (await chamar('GET', '/lojas')).json as any[];
let escolhida: { loja: any; produto: any } | null = null;
for (const l of lojas ?? []) {
  if (!l.ficticia || !l.abertaAgora) continue;
  const det = (await chamar('GET', `/lojas/${l.id}`)).json;
  const produto = det?.produtos?.find((p: any) => p.disponivel);
  if (produto) {
    escolhida = { loja: det.loja ?? l, produto };
    break;
  }
}
if (!escolhida) parar('nenhuma loja fictícia aberta com produto. Rode "npm run semear" com o servidor local desligado.');
console.log(`  OK    loja "${escolhida.loja.nome}", produto "${escolhida.produto.nome}"`);

const pedido = await chamar('POST', '/pedidos', token, {
  lojaId: escolhida.loja.id,
  pagamento: 'PIX',
  endereco: ENDERECO,
  itens: [{ produtoId: escolhida.produto.id, quantidade: 1, ...(escolhida.produto.variacoes?.length ? { variacao: escolhida.produto.variacoes[0] } : {}) }],
});
if (pedido.status !== 201) parar(`o pedido não foi criado (${pedido.status}). Veja o terminal do servidor.`);
const p = pedido.json;
const reais = (c: number) => (c / 100).toFixed(2).replace('.', ',');
console.log(`  OK    pedido nº ${p.numero} criado: R$ ${reais(p.totalCentavos)}`);
if (p.pagamento?.pixCopiaECola) {
  console.log(ficticio ? '  OK    Pix fictício criado.' : '  OK    o Mercado Pago gerou o Pix de teste.');
} else {
  console.log('  AVISO o Mercado Pago não devolveu o Pix copia e cola nesta resposta; vou continuar aguardando o webhook.');
}

if (ficticio) {
  const simulacao = await chamar('POST', `/dev/pagar/${p.id}`, token);
  if (simulacao.status !== 200) parar(`a simulação local falhou (HTTP ${simulacao.status}).`);
} else {
  console.log('\n  Esperando o Mercado Pago aprovar o Pix de teste e avisar o servidor (até 2 minutos)…');
}
const inicio = Date.now();
let status = p.status;
while (Date.now() - inicio < 120_000) {
  if (!ficticio) await new Promise((r) => setTimeout(r, 3000));
  status = (await chamar('GET', `/pedidos/${p.id}`, token)).json?.status ?? status;
  if (ficticio || status !== 'AGUARDANDO_PAGAMENTO') break;
  process.stdout.write('.');
}
console.log('');
if (status === 'PAGO' && ficticio) {
  console.log('  OK    Fluxo local fictício concluído. O Mercado Pago não foi consultado.');
  process.exit(0);
}
if (status === 'PAGO') {
  console.log(`\n  OK    PEDIDO PAGO em ${Math.round((Date.now() - inicio) / 1000)} s: o webhook do Mercado Pago chegou, a assinatura conferiu e o valor bateu.`);
  process.exit(0);
}
parar(
  `o pedido ficou "${status}". Confira: o endereço do túnel no painel (Webhooks > modo de teste), o evento "Order (Mercado Pago)" marcado, ` +
    'a assinatura secreta no .env, e se o terminal do servidor mostra "assinatura inválida".',
);

export {};
