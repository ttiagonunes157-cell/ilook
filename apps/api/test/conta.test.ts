import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aceitesAtuais, DOCUMENTOS } from '@ilook/shared';
import { LOJISTA, admin, cliente, entrar, lojaAberta, pedidoPago, subirApi } from './ajuda';

test('aceites: cadastro só passa com a versão atual dos termos e da privacidade, e o aceite fica guardado', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;

  // Sem aceite, com versão velha ou com documento inventado: recusado.
  const { aceites: _, ...semAceite } = cliente(1);
  const r1 = await chamar('POST', '/contas/cliente', undefined, semAceite);
  assert.equal(r1.status, 400);
  assert.match(r1.json.erro, /Termos de Uso/);
  const velho = await chamar('POST', '/contas/cliente', undefined, { ...cliente(1), aceites: { TERMOS_USO: '2020-01-01', PRIVACIDADE: '2020-01-01' } });
  assert.equal(velho.status, 400);
  const inventado = await chamar('POST', '/contas/cliente', undefined, { ...cliente(1), aceites: { ...aceitesAtuais('CLIENTE'), OUTRO: 'x' } });
  assert.equal(inventado.status, 201, 'documento desconhecido é ignorado, o que importa são os exigidos');

  const [linha] = await banco.query("select id from usuarios where email = 'cliente1@teste.com'");
  const guardados = await banco.query('select documento, versao, origem from aceites where usuario_id = $1 order by documento', [linha.id]);
  assert.deepEqual(
    guardados.map((g: any) => [g.documento, g.versao, g.origem]),
    [
      ['PRIVACIDADE', DOCUMENTOS.PRIVACIDADE.versao, 'app'],
      ['TERMOS_USO', DOCUMENTOS.TERMOS_USO.versao, 'app'],
    ],
  );
  assert.deepEqual(inventado.json.usuario.aceitesPendentes, []);

  // Lojista: precisa dos termos do lojista e da declaração de que os dados são verdadeiros.
  const semDeclaracao = await chamar('POST', '/contas/lojista', undefined, { ...LOJISTA, declaracao: false });
  assert.equal(semDeclaracao.status, 400);
  assert.ok(semDeclaracao.json.campos?.aceite);
  const soCliente = await chamar('POST', '/contas/lojista', undefined, { ...LOJISTA, aceites: aceitesAtuais('CLIENTE') });
  assert.equal(soCliente.status, 400, 'sem os Termos do Lojista não passa');
  const ok = await chamar('POST', '/contas/lojista', undefined, { ...LOJISTA, origem: 'painel' });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  const [dono] = await banco.query('select id from usuarios where email = $1', [LOJISTA.respEmail]);
  const docs = await banco.query('select documento, origem from aceites where usuario_id = $1', [dono.id]);
  assert.equal(docs.length, 3);
  assert.ok(docs.every((d: any) => d.origem === 'painel'));
});

test('aceites: conta antiga (ou texto novo) aparece como pendente até aceitar a versão atual', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const conta = (await chamar('POST', '/contas/cliente', undefined, cliente(2))).json;
  // Simula uma conta de antes dos aceites (ou uma versão nova dos textos).
  await banco.query('delete from aceites where usuario_id = $1', [conta.usuario.id]);
  const eu = await chamar('GET', '/eu', conta.token);
  assert.deepEqual([...eu.json.aceitesPendentes].sort(), ['PRIVACIDADE', 'TERMOS_USO']);
  const login = await entrar(api, 'cliente2@teste.com', 'abc12345');
  assert.equal(login.json.usuario.aceitesPendentes.length, 2, 'o login também avisa');

  assert.equal((await chamar('POST', '/contas/aceites', undefined, { aceites: aceitesAtuais('CLIENTE') })).status, 401);
  assert.equal((await chamar('POST', '/contas/aceites', conta.token, { aceites: { TERMOS_USO: '1999-01-01' } })).status, 400);
  const parcial = await chamar('POST', '/contas/aceites', conta.token, { aceites: { TERMOS_USO: DOCUMENTOS.TERMOS_USO.versao } });
  assert.deepEqual(parcial.json.aceitesPendentes, ['PRIVACIDADE']);
  const tudo = await chamar('POST', '/contas/aceites', conta.token, { aceites: aceitesAtuais('CLIENTE') });
  assert.equal(tudo.status, 200);
  assert.deepEqual(tudo.json.aceitesPendentes, []);
});

test('excluir conta: pede a senha, recusa com pedido ou dinheiro em andamento, apaga os dados e libera e-mail e CPF', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const dados = cliente(3);
  const conta = (await chamar('POST', '/contas/cliente', undefined, dados)).json;

  assert.equal((await chamar('POST', '/contas/excluir', undefined, { senha: 'abc12345' })).status, 401);
  assert.equal((await chamar('POST', '/contas/excluir', conta.token, { senha: 'errada123' })).status, 403);

  // Pedido pago e ainda não entregue: não deixa excluir.
  const pedido = await pedidoPago(api, conta.token, loja.lojaId, loja.produtoId);
  const comPedido = await chamar('POST', '/contas/excluir', conta.token, { senha: 'abc12345' });
  assert.equal(comPedido.status, 409);
  assert.match(comPedido.json.erro, /pedido em andamento/);
  // A loja recusa (dinheiro volta ao cliente): agora pode.
  assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para: 'RECUSADO' })).status, 200);
  assert.equal((await chamar('POST', '/contas/excluir', conta.token, { senha: 'abc12345' })).status, 204);

  // Sessão derrubada, login impossível, dados pessoais apagados, pedido guardado.
  assert.equal((await chamar('GET', '/eu', conta.token)).status, 401);
  assert.equal((await entrar(api, dados.email, 'abc12345')).status, 401);
  const [u] = await banco.query('select * from usuarios where id = $1', [conta.usuario.id]);
  assert.equal(u.nome, 'Conta excluída');
  assert.equal(u.cpf, null);
  assert.ok(u.excluido_em);
  assert.ok(!u.email.includes('cliente3'));
  const [p] = await banco.query('select status from pedidos where id = $1', [pedido.id]);
  assert.equal(p.status, 'RECUSADO');
  // Mesmo e-mail e CPF podem criar uma conta nova.
  assert.equal((await chamar('POST', '/contas/cliente', undefined, dados)).status, 201);

  // Loja com repasse a receber: não deixa excluir o dono.
  await banco.query(
    `insert into repasses (loja_id, pedido_id, valor_centavos, comissao_centavos, status, previsto_para)
     values ($1, $2, 1000, 100, 'A_PAGAR', current_date)`,
    [loja.lojaId, pedido.id],
  );
  const lojista = await chamar('POST', '/contas/excluir', loja.tokenLoja, { senha: 'abc12345' });
  assert.equal(lojista.status, 409);
  assert.match(lojista.json.erro, /repasses/);
});
