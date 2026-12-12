/**
 * SOMENTE DESENVOLVIMENTO: cria lojas e produtos FICTÍCIOS para testar o app sem cadastrar lojas.
 * Todas ficam marcadas como fictícias (o app mostra o aviso). Recusa rodar em produção.
 *   npm run semear
 */
import { randomBytes } from 'node:crypto';
import { conectarBanco } from '../banco';
import { migrar } from '../banco/migrar';
import { lerConfig } from '../config';
import { cifrar, cifrarRecebimento, indiceCego, prepararCofre } from '../cofre';
import { gerarHashSenha } from '../seguranca';

// Lê o arquivo .env desta pasta, se existir (Node 22).
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só as variáveis do sistema
}
const config = lerConfig();
if (config.ambiente === 'production') {
  console.error('Não rode dados fictícios em produção.');
  process.exit(1);
}
prepararCofre(config);
const banco = await conectarBanco(config);
await migrar(banco);

const [{ n }] = await banco.query('select count(*)::int as n from lojas where ficticia');
if (n > 0) {
  // Lojas fictícias não passam pelo checkout de mensalidade; deixe-as ativas
  // para os testes locais de pedidos e pagamentos.
  await banco.query(`update lojas set assinatura_status = 'ATIVA' where ficticia and situacao = 'APROVADA'`);
  console.log('As lojas fictícias já existem; plano de demonstração ativo para os testes locais.');
  await banco.fechar();
  process.exit(0);
}

// CPFs e CNPJs abaixo são números de teste (válidos pelo cálculo), sem dono real conhecido.
const LOJAS = [
  { nome: 'Moda Exemplo', categoria: 'Moda', bairro: 'Centro', cpf: '00000000191', cnpj: '00000000000191', produtos: [['Camiseta básica', 4990, ['P', 'M', 'G']], ['Calça jeans', 12990, ['38', '40', '42']], ['Boné', 3990, []]] },
  { nome: 'Pet Exemplo', categoria: 'Pet', bairro: 'Bom Pastor', cpf: '00000000272', cnpj: '11222333000181', produtos: [['Ração 3 kg', 6990, []], ['Petisco 500 g', 1890, []], ['Coleira', 2990, ['P', 'M', 'G']]] },
  { nome: 'Presentes Exemplo', categoria: 'Presentes', bairro: 'Esplanada', cpf: '00000000353', cnpj: '12ABC34501DE35', produtos: [['Caneca', 3490, []], ['Caderno', 2790, []]] },
] as const;

for (const [i, l] of LOJAS.entries()) {
  const senha = await gerarHashSenha(randomBytes(24).toString('hex'));
  const [dono] = await banco.query(
    `insert into usuarios (nome, cpf, cpf_indice, email, celular, nascimento, senha_hash) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [`Dono Fictício ${i + 1}`, cifrar(l.cpf), indiceCego(l.cpf), `ficticio${i + 1}@exemplo.invalid`, cifrar('37999990000'), cifrar('1990-01-01'), senha],
  );
  const [loja] = await banco.query(
    `insert into lojas (dono_id, tipo_documento, documento, documento_indice, razao_social, nome_fantasia, categoria, telefone, descricao, endereco, plano,
       recebimento, situacao, ativada_em, aberta, ficticia, assinatura_status)
     values ($1, 'CNPJ', $2, $8, $3, $4, $5, '3732220000', 'Loja fictícia para testes.', $6, 'ESSENCIAL', $7, 'APROVADA', now(), true, true, 'ATIVA') returning id`,
    [
      dono.id,
      cifrar(l.cnpj),
      `${l.nome} Ltda (fictícia)`,
      l.nome,
      l.categoria,
      JSON.stringify({ cep: '35500001', logradouro: 'Rua Exemplo', numero: String(100 + i), complemento: '', bairro: l.bairro, cidade: 'Cidade Exemplo', uf: 'MG' }),
      JSON.stringify(cifrarRecebimento({ tipo: 'PIX', chave: l.cnpj, tipoChave: 'CNPJ' })),
      indiceCego(l.cnpj),
    ],
  );
  for (const [nome, preco, variacoes] of l.produtos) {
    await banco.query('insert into produtos (loja_id, nome, preco_centavos, variacoes) values ($1, $2, $3, $4)', [loja.id, nome, preco, [...variacoes]]);
  }
}
console.log(`Criadas ${LOJAS.length} lojas fictícias.`);
await banco.fechar();
