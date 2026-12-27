import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { admin, CLIENTE, lojaAberta, subirApi } from './ajuda';
import { buscarPorFoto, rotinaBuscaVisual, LIMIAR_VISUAL } from '../src/servicos/busca-visual';
import { extrairVisual, afinidade } from '../src/servicos/descritor-visual';
import { ErroHttp } from '../src/erros';

function foto(cor: string, segunda?: string) {
  const base = sharp({create:{width:96,height:96,channels:3,background:'#fff'}});
  const quadros = [cor, segunda].flatMap((fundo, i) => !fundo ? [] : [{
    input:{create:{width:52,height:34,channels:3 as const,background:fundo}}, left:22, top:8+i*45,
  }]);
  return base.composite(quadros).png().toBuffer();
}

test('visão local sugere duas áreas e aproxima uma imagem recomprimida', async () => {
  const conjunto = await extrairVisual(await foto('red', 'blue'), true);
  assert.equal(conjunto.regioes.length, 2);
  assert.notEqual(conjunto.regioes[0].cor, conjunto.regioes[1].cor);
  const azul = await foto('blue');
  const a = await extrairVisual(azul);
  const b = await extrairVisual(await sharp(azul).jpeg().toBuffer());
  const c = await extrairVisual(await foto('red'));
  assert.equal(a.vetor.length, 64);
  assert.ok(afinidade(a.vetor,b.vetor) > LIMIAR_VISUAL);
  assert.ok(afinidade(a.vetor,c.vetor) < LIMIAR_VISUAL);
});

test('roupas neutras • uma silhueta diferente não basta só pela cor', async () => {
  const criar = async (recorte:boolean) => {
    const dados = Buffer.alloc(96*96,255);
    for(let y=10;y<86;y++) for(let x=10;x<86;x++) {
      if (!recorte || y<28 || x<24 || x>=72) dados[96*y+x]=64;
    }
    return sharp(dados,{raw:{width:96,height:96,channels:1}}).png().toBuffer();
  };
  const original = await criar(true);
  const a = await extrairVisual(original);
  const b = await extrairVisual(await sharp(original).jpeg({quality:82}).toBuffer());
  const c = await extrairVisual(await criar(false));
  assert.equal(a.cor,c.cor);
  assert.ok(afinidade(a.vetor,b.vetor)>=LIMIAR_VISUAL);
  assert.ok(afinidade(a.vetor,c.vetor)<LIMIAR_VISUAL);
  assert.equal(afinidade(a.vetor,c.vetor),afinidade(c.vetor,a.vetor));
  assert.ok(afinidade(a.vetor,a.vetor)<=1);
});

test('busca privada, limitada ao catálogo local e ao estoque, com alternativas e reindexação', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const { tokenLoja, lojaId, produtoId } = await lojaAberta(api, await admin(api));
  const { token } = (await chamar('POST', '/contas/cliente', undefined, CLIENTE)).json;
  const azul = (await foto('blue')).toString('base64'), vermelho = (await foto('red')).toString('base64');
  const corpo = { municipioIbge: '3122306', imagemBase64: azul };
  const buscar = (outros: object = {}) => chamar('POST', '/busca/foto', token, {...corpo, ...outros});
  assert.equal((await chamar('POST', '/busca/foto', undefined, corpo)).status, 401);
  assert.equal((await buscar({municipioIbge:'abc'})).status, 400);
  assert.equal((await buscar({imagemBase64:'/9j/4AAQ'})).status, 400);
  assert.equal((await buscar({imagemBase64:Buffer.alloc(1_500_001).toString('base64')})).status, 400);
  assert.equal((await buscar({raioKm:2})).status, 400);
  await assert.rejects(() => buscarPorFoto(banco, corpo, async () => { throw new Error('Falha interna'); }),
    (e: unknown) => e instanceof ErroHttp && e.status === 503 && !e.message.includes('interna'));
  const vazio = await buscar();
  assert.equal(vazio.status, 200);
  assert.deepEqual(vazio.json.resultados, []);
  assert.deepEqual(vazio.json.alternativas, []);

  const produto = '/minha-loja/produtos/' + produtoId;
  await banco.query('update lojas set retirada_habilitada=true, lat=-20.15, lng=-44.89 where id=$1', [lojaId]);
  const cadastro = await chamar('PATCH', produto, tokenLoja, {
    nome:'Camiseta casual', variacoes:['P','M'], estoqueControlado:true, estoqueVariacoes:{P:0,M:2},
  });
  assert.equal(cadastro.status, 200);
  const atualizar = (imagemBase64:string) => chamar('PUT', produto+'/foto', tokenLoja, {imagemBase64});
  assert.equal((await atualizar(azul)).status, 200);
  const antes = await banco.query('select id from imagens');
  const local = await buscar({tamanho:'m',categoria:'Camisetas e blusas',modalidade:'RETIRADA',ponto:{lat:-20.15,lng:-44.89},raioKm:1});
  assert.equal(local.status, 200);
  assert.equal(local.json.resultados.length, 1);
  const [r] = local.json.resultados;
  assert.equal(r.produto.id, produtoId);
  assert.deepEqual(r.opcoes, ['M']);
  assert.equal(r.distanciaMetros, 0);
  assert.equal(local.json.caracteristicas.pista.estilo, 'casual');
  assert.ok(!JSON.stringify(local.json).includes(azul));
  for (const filtro of [{tamanho:'P'}, {categoria:'Calçados'}, {modalidade:'TRANSPORTADORA'}, {precoMaximoCentavos:3989},
    {ponto:{lat:-19,lng:-44},raioKm:10}, {municipioIbge:'3550308'}]) {
    const resp = await buscar(filtro);
    assert.equal(resp.status, 200);
    assert.deepEqual(resp.json.resultados, []);
    assert.deepEqual(resp.json.alternativas, []);
  }
  const diferente = (await buscar({imagemBase64:vermelho})).json;
  assert.deepEqual(diferente.resultados, []);
  assert.equal(diferente.alternativas[0].produto.id, produtoId);
  assert.deepEqual(await banco.query('select id from imagens'), antes);
  assert.equal((await atualizar(vermelho)).status, 200);
  assert.equal((await banco.query('select foto_id from indice_visual')).length, 0);
  await rotinaBuscaVisual(banco);
  assert.equal((await banco.query('select foto_id from indice_visual where octet_length(vetor)=64')).length, 1);
  assert.equal((await buscar({imagemBase64:vermelho})).json.resultados[0].produto.id, produtoId);
  const composto = await chamar('PATCH',produto,tokenLoja,{
    nome:'Pulôver de lã',variacoes:['M • Preto','G • Vermelho','P • Preto'],
    estoqueControlado:true,estoqueVariacoes:{'M • Preto':2,'G • Vermelho':1,'P • Preto':0},
  });
  assert.equal(composto.status,200);
  const m = await buscar({imagemBase64:vermelho,tamanho:'m',categoria:'Casacos'});
  assert.deepEqual(m.json.resultados[0].opcoes,['M • Preto']);
  assert.deepEqual((await buscar({imagemBase64:vermelho,tamanho:'P'})).json.resultados,[]);
  await banco.query('update lojas set ficticia=true where id=$1',[lojaId]);
  assert.deepEqual((await buscar({imagemBase64:vermelho})).json.resultados, []);
  assert.equal((await banco.query('select dia from buscas_visuais_diarias where sem_semelhantes>0')).length, 1);
  for (let n = 0; n < 3; n++) assert.equal((await buscar({imagemBase64:''})).status, 400);
  assert.equal((await buscar()).status, 429);
});
