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
const BASE = (process.env.URL_API_LOCAL ?? 'http://localhost:3333').replace(/\/+$/, '');
const CLIENTE = {
  nome: 'Apro Teste',
  cpf: '529.982.247-25',
  nascimento: '01/01/1990',
  celular: '(37) 99999-1234',
  email: 'apro.teste@testuser.com',
  senha: 'teste12345',
  confirmacao: 'teste12345',
};
const ENDERECO = { cep: '35500-001', logradouro: 'Rua Goiás', numero: '500', complemento: 'Teste', bairro: 'Centro', cidade: 'Divinópolis', uf: 'MG' };

async function chamar(metodo: string, caminho: string, token?: string, corpo?: unknown) {
  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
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
if (saude.json.mercadoPago !== 'REAL' && !ficticio) parar('o servidor está com o Mercado Pago FICTÍCIO. Preencha MERCADOPAGO_ACCESS_TOKEN no .env e ligue o servidor de novo.');
console.log(ficticio ? '  AVISO servidor com o Mercado Pago FICTÍCIO (só conferindo o script)' : '  OK    servidor ligado com o Mercado Pago de verdade (credenciais de teste)');

let token: string;
const entrar = await chamar('POST', '/sessoes', undefined, { email: CLIENTE.email, senha: CLIENTE.senha });
if (entrar.status === 200 || entrar.status === 201) token = entrar.json.token;
else {
  const novo = await chamar('POST', '/contas/cliente', undefined, CLIENTE);
  if (novo.status !== 201) parar(`não deu para criar o cliente de teste: ${JSON.stringify(novo.json)}`);
  token = novo.json.token;
}
console.log(`  OK    cliente de teste "${CLIENTE.nome}" (${CLIENTE.email})`);

const lojas = (await chamar('GET', '/lojas')).json as any[];
let escolhida: { loja: any; produto: any } | null = null;
for (const l of lojas ?? []) {
  if (!l.aberta) continue;
  const det = (await chamar('GET', `/lojas/${l.id}`)).json;
  const produto = det?.produtos?.find((p: any) => p.disponivel);
  if (produto) {
    escolhida = { loja: det.loja ?? l, produto };
    break;
  }
}
if (!escolhida) parar('nenhuma loja aberta com produto. Rode "npm run semear" com o servidor desligado, ou abra uma loja pelo app.');
console.log(`  OK    loja "${escolhida.loja.nome}", produto "${escolhida.produto.nome}"`);

const pedido = await chamar('POST', '/pedidos', token, {
  lojaId: escolhida.loja.id,
  pagamento: 'PIX',
  endereco: ENDERECO,
  itens: [{ produtoId: escolhida.produto.id, quantidade: 1, ...(escolhida.produto.variacoes?.length ? { variacao: escolhida.produto.variacoes[0] } : {}) }],
});
if (pedido.status !== 201) parar(`o pedido não foi criado (${pedido.status}): ${JSON.stringify(pedido.json)}. Veja o terminal do servidor.`);
const p = pedido.json;
const reais = (c: number) => (c / 100).toFixed(2).replace('.', ',');
console.log(`  OK    pedido nº ${p.numero} criado: R$ ${reais(p.totalCentavos)}`);
if (p.pagamento?.pixCopiaECola) {
  console.log(`  OK    o Mercado Pago gerou o Pix (copia e cola com ${p.pagamento.pixCopiaECola.length} caracteres)`);
} else {
  console.log('  AVISO o Mercado Pago não devolveu o Pix copia e cola nesta resposta; vou continuar aguardando o webhook.');
}

if (ficticio) await chamar('POST', `/dev/pagar/${p.id}`);
console.log('\n  Esperando o Mercado Pago aprovar o Pix de teste e avisar o servidor (até 2 minutos)…');
const inicio = Date.now();
let status = p.status;
while (Date.now() - inicio < 120_000) {
  await new Promise((r) => setTimeout(r, 3000));
  status = (await chamar('GET', `/pedidos/${p.id}`, token)).json?.status ?? status;
  if (status !== 'AGUARDANDO_PAGAMENTO') break;
  process.stdout.write('.');
}
console.log('');
if (status === 'PAGO') {
  console.log(`\n  OK    PEDIDO PAGO em ${Math.round((Date.now() - inicio) / 1000)} s: o webhook do Mercado Pago chegou, a assinatura conferiu e o valor bateu.`);
  process.exit(0);
}
parar(
  `o pedido ficou "${status}". Confira: o endereço do túnel no painel (Webhooks > modo de teste), o evento "Order (Mercado Pago)" marcado, ` +
    'a assinatura secreta no .env, e se o terminal do servidor mostra "assinatura inválida".',
);

export {};
