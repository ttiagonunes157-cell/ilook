import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveDeArquivo, chaveDeProduto, lerPlanilhaProdutos, lerPreco, modeloPlanilhaProdutos } from '../src';

test('planilha: preços em vários formatos, colado do Excel, CSV com aspas e sem cabeçalho', () => {
  assert.deepEqual(
    ['R$ 1.234,56', '49,90', '49.90', '1.234', '1,234.50', '12', 'abc', ''].map(lerPreco),
    [123456, 4990, 4990, 123400, 123450, 1200, null, null],
  );
  const colado = 'Produto\tPreço de venda\tSKU\tEstoque\nBoné preto\tR$ 39,90\tBON-1\t3\nMochila\t129\tMOC-2\t0\n"Calça ""slim"""\t\tCAL-3\t2';
  const r = lerPlanilhaProdutos(colado);
  assert.deepEqual(r.colunas, { codigo: 'SKU', nome: 'Produto', preco: 'Preço de venda', disponivel: 'Estoque' });
  assert.deepEqual(
    r.produtos.map((p) => [p.codigo, p.nome, p.precoCentavos, p.disponivel, p.erro ?? '']),
    [
      ['BON-1', 'Boné preto', 3990, true, ''],
      ['MOC-2', 'Mochila', 12900, false, ''],
      ['CAL-3', 'Calça "slim"', null, true, 'Sem preço.'],
    ],
  );
  const semCabecalho = lerPlanilhaProdutos('Caneca;25,00\nPrato;30');
  assert.equal(semCabecalho.produtos.length, 2);
  assert.match(semCabecalho.avisos[0], /cabeçalho/);
});

test('planilha: linhas da mesma peça em tamanhos viram um produto (grade), sem os tamanhos esgotados', () => {
  const r = lerPlanilhaProdutos(modeloPlanilhaProdutos());
  assert.equal(r.produtos.length, 2);
  assert.deepEqual(r.produtos[0].variacoes, ['P', 'M']);
  assert.deepEqual(r.produtos[0].linhas, [1, 2, 3]);
  assert.deepEqual(r.produtos[1].variacoes, ['38', '39', '40', '41']);
  assert.match(r.avisos[0], /juntadas/);
  // Fotos casam pelo nome do arquivo, sem ligar para extensão, maiúsculas, acentos ou "(1)".
  assert.equal(chaveDeArquivo('CAM-001.JPG'), chaveDeProduto('cam-001'));
  assert.equal(chaveDeArquivo('Camiseta Básica Azul (1).png'), chaveDeProduto('camiseta basica azul'));
});
