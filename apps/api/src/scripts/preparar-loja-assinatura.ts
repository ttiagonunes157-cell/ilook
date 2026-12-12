/**
 * SOMENTE DESENVOLVIMENTO E TESTE. Prepara uma loja de TESTE acessível para testar a mensalidade recorrente
 * no ambiente de teste do Mercado Pago:
 *   npm run mp:preparar-loja-assinatura      (com o servidor DESLIGADO: o banco embutido aceita um programa por vez)
 *
 * - O dono da loja usa o e-mail da CONTA COMPRADORA DE TESTE do Mercado Pago (MP_TESTE_EMAIL_COMPRADOR no .env).
 *   É esse e-mail que vai como pagador da assinatura, e é com essa conta que se entra no checkout.
 * - A loja fica aprovada, marcada como fictícia ("Loja Teste Assinatura") e com a mensalidade PENDENTE.
 * - Cria uma sessão de 1 dia e grava o token só em apps/api/.teste-mp/ (fora do Git). Nada é mostrado na tela.
 * Recusa rodar em produção.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { conectarBanco } from '../banco';
import { migrar } from '../banco/migrar';
import { lerConfig } from '../config';
import { cifrar, cifrarRecebimento, indiceCego, prepararCofre } from '../cofre';
import { gerarHashSenha, novoToken } from '../seguranca';

try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só as variáveis do sistema
}
const config = lerConfig();
if (config.ambiente === 'production') {
  console.error('Não rode isto em produção.');
  process.exit(1);
}
const email = (process.env.MP_TESTE_EMAIL_COMPRADOR ?? '').trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(
    'Falta MP_TESTE_EMAIL_COMPRADOR no apps/api/.env: o e-mail da conta COMPRADORA de teste do Mercado Pago\n' +
      '(painel do Mercado Pago > sua aplicação > Contas de teste). Não use o e-mail da sua conta real.',
  );
  process.exit(1);
}
const mascarado = (e: string) => e.replace(/^(.).*(@.*)$/, '$1***$2');

/** CPF e CNPJ de teste válidos pelo cálculo (números aleatórios, sem dono conhecido). */
function digito(base: number[], pesos: number[]) {
  const r = base.reduce((s, n, i) => s + n * pesos[i], 0) % 11;
  return r < 2 ? 0 : 11 - r;
}
function cpfDeTeste() {
  const b = Array.from({ length: 9 }, () => randomInt(0, 10));
  b[0] = 9;
  const d1 = digito(b, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digito([...b, d1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...b, d1, d2].join('');
}
function cnpjDeTeste() {
  const b = [...Array.from({ length: 8 }, () => randomInt(0, 10)), 0, 0, 0, 1];
  b[0] = 9;
  const d1 = digito(b, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digito([...b, d1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...b, d1, d2].join('');
}

prepararCofre(config);
const banco = await conectarBanco(config);
await migrar(banco);

let [usuario] = await banco.query('select id from usuarios where email = $1', [email]);
if (!usuario) {
  const senha = await gerarHashSenha(randomBytes(24).toString('hex')); // ninguém usa esta senha: o teste entra pela sessão
  for (let tentativa = 0; tentativa < 5 && !usuario; tentativa++) {
    const cpf = cpfDeTeste();
    [usuario] = await banco.query(
      `insert into usuarios (nome, cpf, cpf_indice, email, celular, nascimento, senha_hash)
       values ('Lojista Teste Assinatura', $1, $2, $3, $4, $5, $6)
       on conflict do nothing returning id`,
      [cifrar(cpf), indiceCego(cpf), email, cifrar('37999990000'), cifrar('1990-01-01'), senha],
    );
  }
}
if (!usuario) throw new Error('Não foi possível criar o lojista de teste.');

let [loja] = await banco.query('select id, ficticia, nome_fantasia from lojas where dono_id = $1', [usuario.id]);
if (loja && !loja.ficticia) {
  console.error('Este e-mail já é dono de uma loja que NÃO é de teste. Use o e-mail de uma conta compradora de teste.');
  process.exit(1);
}
if (!loja) {
  for (let tentativa = 0; tentativa < 5 && !loja; tentativa++) {
    const cnpj = cnpjDeTeste();
    [loja] = await banco.query(
      `insert into lojas (dono_id, tipo_documento, documento, documento_indice, razao_social, nome_fantasia, categoria, telefone, descricao, endereco,
         plano, recebimento, situacao, ativada_em, aberta, ficticia, assinatura_status)
       values ($1, 'CNPJ', $2, $5, 'Loja Teste Assinatura Ltda (fictícia)', 'Loja Teste Assinatura', 'Moda', '3732220000',
         'Loja fictícia só para testar a mensalidade no ambiente de teste do Mercado Pago.', $3, 'ESSENCIAL', $4,
         'APROVADA', now(), false, true, 'PENDENTE')
       on conflict do nothing returning id, ficticia, nome_fantasia`,
      [
        usuario.id,
        cifrar(cnpj),
        JSON.stringify({ cep: '35500001', logradouro: 'Rua Exemplo', numero: '900', complemento: '', bairro: 'Centro', cidade: 'Cidade Exemplo', uf: 'MG' }),
        JSON.stringify(cifrarRecebimento({ tipo: 'PIX', chave: cnpj, tipoChave: 'CNPJ' })),
        indiceCego(cnpj),
      ],
    );
  }
}
if (!loja) throw new Error('Não foi possível criar a loja de teste.');

// "npm run semear" marca lojas fictícias como ATIVAS. Esta loja segue o que o Mercado Pago confirmou:
// o status da assinatura mais recente dela, ou PENDENTE se ainda não assinou.
await banco.query(
  `update lojas set assinatura_status = coalesce(
     (select status from assinaturas_loja where loja_id = $1 order by criado_em desc limit 1), 'PENDENTE') where id = $1`,
  [loja.id],
);

const { token, hash } = novoToken();
await banco.query(`insert into sessoes (token_hash, usuario_id, expira_em) values ($1, $2, now() + interval '1 day')`, [hash, usuario.id]);
const pasta = join(process.cwd(), '.teste-mp');
mkdirSync(pasta, { recursive: true });
writeFileSync(join(pasta, 'sessao-loja-assinatura.txt'), token, { mode: 0o600 });

const [estado] = await banco.query('select assinatura_status from lojas where id = $1', [loja.id]);
console.log(`  OK    loja de teste "${loja.nome_fantasia}" pronta (dono: ${mascarado(email)}), mensalidade ${estado.assinatura_status}`);
console.log('  OK    sessão de teste guardada em apps/api/.teste-mp (vale 1 dia, fica fora do Git)');
await banco.fechar();
