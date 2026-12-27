// Ensaio independente. Banco em memória, rotas reais, sem chamadas de pagamento externas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admin, lojaAberta, subirApi } from './ajuda';
import { migrar } from '../src/banco/migrar';

test('10 mil códigos de produto em lotes, repetição e atualização de preço', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { tokenLoja, lojaId } = await lojaAberta(api, await admin(api));
  assert.deepEqual(await migrar(api.banco), []);
  const total = 10000;
  for (const etapa of ['criar','repetir','atualizar']) {
    const inicio = performance.now();
    const precoCentavos = etapa === 'atualizar' ? 7040 : 6570;
    for (let base = 0; base < total; base += 1000) {
      const produtos = Array.from({length:1000}, (_,i) => ({
        codigo: 'ESC-' + (base+i), nome: 'Camiseta ' + (base+i),
        precoCentavos, estoqueControlado: true, estoque: 3,
      }));
      const r = await api.chamar('POST','/minha-loja/produtos/importar',tokenLoja,{produtos});
      assert.equal(r.status,200, r.json?.erro);
      assert.equal(r.json.erros.length,0,r.json.erros[0]?.erro);
      assert.equal(r.json.criar,etapa==='criar'?1000:0);
      assert.equal(r.json.atualizar,etapa==='criar'?0:1000);
    }
    const [s] = await api.banco.query(`select count(*)::int n, count(distinct lower(codigo))::int codigos,
      count(*) filter(where estoque_controlado and estoque=3 and preco_centavos=$2)::int corretos
      from produtos where loja_id=$1 and codigo like 'ESC-%'`, [lojaId,precoCentavos]);
    assert.deepEqual(s,{n:total,codigos:total,corretos:total});
    t.diagnostic(JSON.stringify({etapa,...s,ms:Math.round(performance.now()-inicio),rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
  }
});
