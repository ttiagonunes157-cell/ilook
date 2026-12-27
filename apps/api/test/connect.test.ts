import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compararSaldo, FalhaLeitura, lerPaginaComRecuperacao, type LeitorCatalogo } from '../src/connect/catalogo';
import { lerDetalheMicrovix } from '../src/connect/microvix';

const vinculo={sistema:'microvix',lojaId:'loja-teste',filialId:'filial-teste',empresa:'2',conta:'1',documentoEmpresa:'0'.repeat(14)} as const;
const linha={portal:'1',empresa:'2',cnpj_emp:vinculo.documentoEmpresa,cod_produto:'9007199254740993',
  quantidade:'0.0000',preco_venda:'59,9000',timestamp:'9007199254740995',preco_custo:'privado'};

test('Connect • retoma o mesmo cursor somente em falha transitória de leitura e limita tentativas', async () => {
  const saldo = lerDetalheMicrovix(vinculo,linha);
  const sinal = new AbortController().signal;
  const cursores: (string|null)[] = [];
  const leitor: LeitorCatalogo = { origem: saldo.origem, async lerSaldos(cursor) {
    cursores.push(cursor);
    if (cursores.length === 1) throw new FalhaLeitura('conexao');
    if (cursores.length === 2) throw new FalhaLeitura(503);
    return { itens: [saldo], proxima:'b' };
  }};
  assert.deepEqual(await lerPaginaComRecuperacao(leitor,'a',sinal),{ itens:[saldo], proxima:'b' });
  assert.deepEqual(cursores,['a','a','a']);
  for (const motivo of [401,403,429,503]) {
    let chamadas = 0;
    leitor.lerSaldos = async () => { chamadas++; throw new FalhaLeitura(motivo); };
    await assert.rejects(lerPaginaComRecuperacao(leitor,null,sinal),FalhaLeitura);
    assert.equal(chamadas,motivo === 503 ? 3 : 1);
  }
});

test('Connect • não entrega saldos cruzados, não avança em ciclo e respeita cancelamento', async () => {
  const saldo = lerDetalheMicrovix(vinculo,linha);
  const c = new AbortController();
  const leitor: LeitorCatalogo = {origem: saldo.origem, async lerSaldos() {
    return { itens:[{...saldo, origem:{...saldo.origem,filialId:'outra'}}], proxima:null };
  }};
  await assert.rejects(lerPaginaComRecuperacao(leitor,null,c.signal), /outra origem/);
  leitor.lerSaldos = async cursor => ({ itens:[saldo], proxima:cursor });
  await assert.rejects(lerPaginaComRecuperacao(leitor,'a',c.signal),/repetido/);
  let chamadas = 0;
  leitor.lerSaldos = async () => { chamadas++; c.abort(); throw new FalhaLeitura('timeout'); };
  await assert.rejects(lerPaginaComRecuperacao(leitor,null,c.signal),{ name:'AbortError' });
  assert.equal(chamadas,1);
});

test('Microvix • saldo zero, precisão de BIGINT e centavos, sem propagar dados fiscais ou custo',()=>{
  const s=lerDetalheMicrovix(vinculo,linha);
  assert.equal(s.produtoExterno,linha.cod_produto);
  assert.equal(s.fisico,0);
  assert.equal(s.precoCentavos,5990);
  assert.ok(!JSON.stringify(s).includes('privado') && !JSON.stringify(s).includes(vinculo.documentoEmpresa));
  assert.equal(compararSaldo(s,s),'REPETIDO');
  assert.equal(compararSaldo(s,{...s,fisico:1}),'CONFLITO');
  assert.equal(compararSaldo(s,{...s,revisao:'9007199254740994'}),'ANTIGA');
  assert.equal(compararSaldo(s,{...s,revisao:'9007199254740996'}),'NOVA');
  assert.throws(()=>compararSaldo(s,{...s,origem:{...s.origem,lojaId:'outra'}}));
});

test('Microvix • rejeita troca de filial, CNPJ, portal, quantidade inválida e truncamento',()=>{
  for (const mudanca of [{portal:'3'},{empresa:'4'},{cnpj_emp:'1'.repeat(14)},{quantidade:'-1'},
    {quantidade:'1.5'},{quantidade:''},{preco_venda:'1.234'},{timestamp:9007199254740993},{cod_produto:'1e3'}]) {
    assert.throws(()=>lerDetalheMicrovix(vinculo,{...linha,...mudanca}));
  }
});
