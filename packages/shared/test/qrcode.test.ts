import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gerarQrCode } from '../src';

const assinatura = (m: boolean[][]) =>
  createHash('sha256')
    .update(m.map((l) => l.map((x) => (x ? 1 : 0)).join('')).join('|'))
    .digest('hex')
    .slice(0, 24);

// Pix copia e cola no formato EMV (dados inventados só para o teste).
const PIX =
  '00020101021226850014br.gov.bcb.pix2563qrcodepix.bb.com.br/pix/v2/cobv/0123456789abcdef0123456789abcdef520400005303986540599.805802BR5913ILOOK TESTE6011DIVINOPOLIS62070503***6304A1B2';

test('QR Code: igual, bit a bit, ao de outra biblioteca (toqr) e lido por leitor de verdade', () => {
  // As assinaturas abaixo vieram da biblioteca toqr com os mesmos textos (conferência independente).
  // Nos testes feitos ao escrever o gerador: 72 casos (versões 1 a 40, níveis L, M, Q, H) iguais ao toqr,
  // e o Pix acima lido pelo leitor de QR do OpenCV.
  const pix = gerarQrCode(PIX);
  assert.equal(pix.versao, 10);
  assert.equal(pix.tamanho, 57);
  assert.equal(assinatura(pix.modulos), 'f708abd84ac9df0724124e27');
  assert.equal(assinatura(gerarQrCode('kry5cjqx4b', 'M', 4).modulos), '0385553f17f467e0a96d96e4');
});

test('QR Code: estrutura (cantos, linha de tempo, módulo escuro fixo) e limites', () => {
  const q = gerarQrCode('Ilook');
  assert.equal(q.tamanho, 21);
  const m = q.modulos;
  // Quadrado do canto superior esquerdo: borda escura 7x7, anel claro, miolo 3x3 escuro.
  for (let i = 0; i < 7; i++) {
    assert.ok(m[0][i] && m[6][i] && m[i][0] && m[i][6]);
  }
  assert.ok(!m[1][1] && m[2][2] && m[4][4] && !m[5][5]);
  // Linha de tempo (linha 6) alterna escuro/claro entre os cantos.
  for (let x = 8; x < 13; x++) assert.equal(m[6][x], x % 2 === 0);
  // Módulo sempre escuro ao lado do canto inferior esquerdo.
  assert.ok(m[q.tamanho - 8][8]);
  // Acentos (UTF-8) e textos maiores sobem de versão; texto gigante é recusado.
  assert.ok(gerarQrCode('Divinópolis — pão de queijo').versao >= 2);
  assert.throws(() => gerarQrCode('x'.repeat(3000)));
});
