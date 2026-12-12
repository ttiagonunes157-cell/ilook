import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerPlanilhaProdutos, modeloPlanilhaProdutos } from '@ilook/shared';
import { admin, lojaAberta, subirApi } from './ajuda';

const paraEnviar = (texto: string) =>
  lerPlanilhaProdutos(texto).produtos.map((p) => ({
    codigo: p.codigo,
    nome: p.nome,
    precoCentavos: p.precoCentavos ?? 0,
    descricao: p.descricao,
    variacoes: p.variacoes,
    disponivel: p.disponivel,
  }));

test('importação: prévia não grava, importa válidos, mostra erros por linha e atualiza pelo código sem duplicar', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar } = api;
  const loja = await lojaAberta(api, await admin(api));
  const tok = loja.tokenLoja;

  assert.equal((await chamar('POST', '/minha-loja/produtos/importar', undefined, { produtos: [] })).status, 401);
  assert.equal((await chamar('POST', '/minha-loja/produtos/importar', tok, { produtos: [] })).status, 400);

  const produtos = [
    ...paraEnviar(modeloPlanilhaProdutos()), // camiseta (grade P/M) e tênis
    { codigo: 'ERR-1', nome: 'Sem preço', precoCentavos: 0 },
    { codigo: 'MAL<script>', nome: 'Código esquisito', precoCentavos: 1000 },
    { codigo: 'TEN-010', nome: 'Tênis repetido', precoCentavos: 1000 },
  ];
  const previa = await chamar('POST', '/minha-loja/produtos/importar', tok, { produtos, simular: true });
  assert.equal(previa.status, 200, JSON.stringify(previa.json));
  assert.deepEqual([previa.json.criar, previa.json.atualizar, previa.json.erros.length], [2, 0, 3]);
  assert.deepEqual(previa.json.acoes, ['CRIAR', 'CRIAR', 'ERRO', 'ERRO', 'ERRO']);
  assert.match(previa.json.erros.find((e: any) => e.indice === 4).erro, /repetido/);
  const antes = (await chamar('GET', '/minha-loja/produtos', tok)).json.length;
  assert.equal(antes, 1, 'a prévia não grava nada');

  const feito = await chamar('POST', '/minha-loja/produtos/importar', tok, { produtos });
  assert.deepEqual([feito.json.criar, feito.json.erros.length], [2, 3]);
  const lista = (await chamar('GET', '/minha-loja/produtos', tok)).json;
  const camiseta = lista.find((p: any) => p.codigo === 'CAM-001');
  assert.deepEqual(camiseta.variacoes, ['P', 'M'], 'grade numa peça só, sem o tamanho sem estoque');
  assert.equal(camiseta.precoCentavos, 4990);

  // De novo, com preço novo: atualiza (pelo código, sem ligar para maiúsculas), não duplica.
  const novaVersao = produtos.slice(0, 2).map((p) => ({ ...p, codigo: p.codigo.toLowerCase(), precoCentavos: p.precoCentavos + 1000 }));
  const de_novo = await chamar('POST', '/minha-loja/produtos/importar', tok, { produtos: novaVersao });
  assert.deepEqual([de_novo.json.criar, de_novo.json.atualizar], [0, 2]);
  const depois = (await chamar('GET', '/minha-loja/produtos', tok)).json;
  assert.equal(depois.length, 3);
  assert.equal(depois.find((p: any) => p.nome === 'Camiseta básica azul').precoCentavos, 5990);
  // A vitrine pública não mostra o código interno.
  const publico = (await chamar('GET', `/lojas/${loja.lojaId}`)).json.produtos;
  assert.ok(publico.every((p: any) => p.codigo === undefined));

  // Código repetido no cadastro um a um também é recusado.
  assert.equal((await chamar('POST', '/minha-loja/produtos', tok, { nome: 'Outro', precoCentavos: 500, codigo: 'cam-001' })).status, 409);
  // Planilha grande demais.
  const muitos = Array.from({ length: 1001 }, (_, i) => ({ nome: `Produto ${i}`, precoCentavos: 100 }));
  assert.equal((await chamar('POST', '/minha-loja/produtos/importar', tok, { produtos: muitos })).status, 400);
});
