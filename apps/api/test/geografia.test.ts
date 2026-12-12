import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLIENTE, ENDERECO, LOJISTA, admin, lojaAberta, subirApi } from './ajuda';

test('base do IBGE, busca por município e preferência de localidade do cliente', async () => {
  const api = await subirApi();
  try {
    const estados = await api.chamar('GET', '/geografia/estados');
    assert.equal(estados.status, 200);
    assert.equal(estados.json.length, 27);
    const municipios = await api.chamar('GET', '/geografia/municipios?uf=MG&q=divinopolis');
    assert.equal(municipios.status, 200);
    assert.equal(municipios.json[0].codigo, '3122306');
    assert.equal(municipios.json[0].nome, 'Divinópolis');
    assert.equal((await api.chamar('GET', '/localizacao')).status, 401);

    const conta = await api.chamar('POST', '/contas/cliente', undefined, CLIENTE);
    assert.equal(conta.status, 201);
    const salvar = await api.chamar('PUT', '/localizacao', conta.json.token, { municipioIbge: '3122306', modoBusca: 'NACIONAL' });
    assert.equal(salvar.status, 200);
    assert.equal(salvar.json.municipio.codigo, '3122306');
    assert.equal(salvar.json.modoBusca, 'NACIONAL');
    const leitura = await api.chamar('GET', '/localizacao', conta.json.token);
    assert.equal(leitura.json.municipio.uf, 'MG');
  } finally { await api.fechar(); }
});

test('cadastro de loja exige município real e guarda o código oficial', async () => {
  const api = await subirApi();
  try {
    const semCorrespondencia = await api.chamar('POST', '/contas/lojista', undefined, { ...LOJISTA, cidade: 'Cidade Inventada' });
    assert.equal(semCorrespondencia.status, 400);
    assert.match(semCorrespondencia.json.campos.cidade, /IBGE/);
    const cadastro = await api.chamar('POST', '/contas/lojista', undefined, { ...LOJISTA, cidade: 'DIVINOPOLIS' });
    assert.equal(cadastro.status, 201);
    const lojaId = cadastro.json.usuario.loja.id;
    const [linha] = await api.banco.query('select municipio_ibge,endereco from lojas where id=$1', [lojaId]);
    assert.equal(linha.municipio_ibge, '3122306');
    assert.equal(linha.endereco.cidade, 'Divinópolis');
  } finally { await api.fechar(); }
});

test('busca nacional separa descoberta de entrega e bloqueia pedido fora do município', async () => {
  const api = await subirApi();
  try {
    const tokenAdmin = await admin(api);
    const local = await lojaAberta(api, tokenAdmin);
    const cliente = await api.chamar('POST', '/contas/cliente', undefined, { ...CLIENTE, email: 'compra@teste.com' });
    assert.equal(cliente.status, 201);
    const cidade = await api.chamar('GET', '/lojas?municipioIbge=3122306&modoBusca=LOCAL');
    assert.equal(cidade.status, 200);
    assert.equal(cidade.json.length, 1);
    assert.equal(cidade.json[0].municipioIbge, '3122306');
    assert.equal(cidade.json[0].entregaNaCidade, true);

    const pedido = await api.chamar('POST', '/pedidos', cliente.json.token, {
      lojaId: local.lojaId, pagamento: 'PIX', itens: [{ produtoId: local.produtoId, quantidade: 1 }],
      endereco: { ...ENDERECO, cep: '01001-000', cidade: 'São Paulo', uf: 'SP' },
    });
    assert.equal(pedido.status, 409);
    assert.match(pedido.json.erro, /interestadual/);

    await api.banco.query(`update lojas set municipio_ibge='3550308', endereco=jsonb_set(jsonb_set(endereco,'{cidade}','"São Paulo"'::jsonb),'{uf}','"SP"'::jsonb) where id=$1`, [local.lojaId]);
    const nacional = await api.chamar('GET', '/lojas?municipioIbge=3122306&modoBusca=NACIONAL');
    assert.equal(nacional.json.length, 1);
    assert.equal(nacional.json[0].entregaNaCidade, false);
    const resultadoNacional = await api.chamar('GET', '/busca?q=Bon%C3%A9&municipioIbge=3122306&modoBusca=NACIONAL');
    assert.equal(resultadoNacional.json.produtos.length, 1);
    assert.equal(resultadoNacional.json.produtos[0].lojaMunicipioIbge, '3550308');
    assert.equal(resultadoNacional.json.produtos[0].entregaNaCidade, false);
    const localAposMudanca = await api.chamar('GET', '/lojas?municipioIbge=3122306&modoBusca=LOCAL');
    assert.equal(localAposMudanca.json.length, 0);
  } finally { await api.fechar(); }
});
