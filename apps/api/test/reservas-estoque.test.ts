import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin, cliente, ENDERECO, lojaAberta, subirApi } from './ajuda';
import { rotinaReservas } from '../src/servicos/reservas';

const opcao = { variacao:'P azul', tamanho:'P', cor:'Azul' };
const estoque = { estoqueControlado:true, variacoes:[opcao.variacao], estoqueVariacoes:{[opcao.variacao]:1}, disponivel:true };
const config = '/minha-loja/reservas/config';

async function cenario(t:{after:(fn:()=>Promise<void>)=>void}) {
  // Ponto de sincronização local para mudar o catálogo após o cálculo do
  // subtotal e antes de o checkout travar os produtos. Nenhuma chamada externa.
  let aoCotar:(()=>Promise<void>)|undefined;
  const api = await subirApi({ mapas:{
    nome:'TESTE',
    geocodificar:async () => {
      const acao = aoCotar;
      aoCotar = undefined;
      await acao?.();
      return null;
    },
    distancia:async () => ({metros:0,estimada:true}),
  }});
  t.after(api.fechar);
  const {chamar,banco} = api;
  const {lojaId,tokenLoja,produtoId} = await lojaAberta(api,await admin(api));
  const a = (await chamar('POST','/contas/cliente',undefined,cliente(771))).json.token;
  const b = (await chamar('POST','/contas/cliente',undefined,cliente(772))).json.token;
  const item = '/minha-loja/produtos/'+produtoId;
  const atualizar = (corpo:object) => chamar('PATCH',item,tokenLoja,corpo);
  const regras = {ativa:true,automatica:true,reagendar:true,capacidade:2,duracao:30,
    agenda:Object.fromEntries(['dom','seg','ter','qua','qui','sex','sab'].map(d=>[d,{abre:'09:00',fecha:'18:00'}]))};
  assert.equal((await atualizar(estoque)).status,200);
  assert.equal((await chamar('PUT',config,tokenLoja,regras)).status,200);
  assert.equal((await chamar('PUT',config,tokenLoja,{produtoId,opcoes:[opcao]})).status,200);
  const agenda = '/produtos/'+produtoId+'/reservas';
  const [inicio,outro] = (await chamar('GET',agenda)).json.horarios.slice(-3);
  const reservar = (chave=randomUUID(),extra={}) => chamar('POST','/reservas',a,{produtoId,inicio,...opcao,chave,...extra});
  const acao = (id:string,acao:string,extra={}) => chamar('POST','/reservas/'+id+'/acao',a,{acao,versao:1,...extra});
  const pedido = (linhas=1) => chamar('POST','/pedidos',b,{lojaId,pagamento:'PIX',endereco:ENDERECO,
    itens:Array.from({length:linhas},()=>({produtoId,variacao:opcao.variacao,quantidade:1}))});
  const saldo = async () => (await banco.query(
    'select estoque_variacoes,estoque,estoque_controlado,disponivel,pausado_por_estoque from produtos where id=$1',[produtoId]))[0];
  return {api,produtoId,lojaId,tokenLoja,a,b,atualizar,reservar,acao,agenda,inicio,outro,saldo,pedido,regras,
    duranteFrete:(fn:()=>Promise<void>)=>{aoCotar=fn;}};
}

test('Checkout × checkout • dois consumidores distintos, uma unidade e um só pedido',async t=>{
  const {api,a,b,lojaId,produtoId,saldo}=await cenario(t);
  const comprar=(token:string)=>api.chamar('POST','/pedidos',token,{
    lojaId,pagamento:'PIX',endereco:ENDERECO,itens:[{produtoId,variacao:opcao.variacao,quantidade:1}]
  });
  assert.notEqual(a,b);
  const respostas=await Promise.all([comprar(a),comprar(b)]);
  assert.deepEqual(respostas.map(r=>r.status).sort(),[201,409]);
  assert.equal((await saldo()).estoque_variacoes[opcao.variacao],0);
  assert.equal((await api.banco.query('select id from pedidos where not teste')).length,1);
});

test('Reserva × checkout • última unidade, cancelamento concorrente e rollback integral', async t => {
  const {api,tokenLoja,b,reservar,pedido,acao,saldo} = await cenario(t);
  const {banco,chamar} = api;
  const unidades = async () => (await saldo()).estoque_variacoes[opcao.variacao];
  const contar = async (sql:string)=>Number((await banco.query(sql))[0].n);
  const pedidos = () => contar('select count(*) n from pedidos where not teste');
  const reservas = () => contar('select count(*) n from reservas where ativa');

  // Duas linhas válidas quando vistas separadamente precisam falhar juntas.
  assert.equal((await pedido(2)).status,409);
  assert.equal(await pedidos(),0);
  assert.equal(await unidades(),1);
  assert.equal((await saldo()).disponivel,true);

  const [r,p] = await Promise.all([reservar(),pedido()]);
  assert.equal(Number(r.status===200)+Number(p.status===201),1,JSON.stringify([r.status,p.status]));
  assert.equal(await reservas()+await pedidos(),1);
  assert.equal(await unidades(),0);
  assert.equal((await saldo()).pausado_por_estoque,true);
  if (r.status===200) {
    assert.equal(p.status,409);
    const respostas = await Promise.all([acao(r.json.id,'CANCELAR'),acao(r.json.id,'CANCELAR')]);
    assert.deepEqual(respostas.map(res=>res.status).sort(),[200,409]);
  } else {
    assert.equal(r.status,409);
    assert.equal((await chamar('POST','/pedidos/'+p.json.id+'/cancelar',b,{})).status,200);
  }
  assert.equal(await unidades(),1);
  assert.equal((await saldo()).disponivel,true);

  // Enquanto a unidade está separada, o arquivo inteiro deve ser revertido.
  const retida = await reservar();
  assert.equal(retida.status,200);
  const importar = await chamar('POST','/minha-loja/produtos/importar',tokenLoja,{produtos:[
    {nome:'Novo item',precoCentavos:3000},{nome:'Boné',precoCentavos:1000,...estoque},
  ]});
  assert.equal(importar.status,409);
  assert.equal(await contar('select count(*) n from produtos'),1);
  assert.equal(await unidades(),0);
  await banco.query(`update reservas set inicio=now()-interval '31 minutes', fim=now()-interval '1 minute' where id=$1`,[retida.json.id]);
  const ctx = {...api,log:api.app.log};
  const [cancelar] = await Promise.all([acao(retida.json.id,'CANCELAR'),rotinaReservas(ctx),rotinaReservas(ctx)]);
  assert.equal(cancelar.status,409);
  const [depois] = await banco.query('select estado,versao,codigo_cifrado from reservas where id=$1',[retida.json.id]);
  assert.deepEqual(depois,{estado:'NAO_COMPARECEU',versao:2,codigo_cifrado:null});
  assert.equal(await unidades(),1);
  assert.equal(await reservas(),0);
  assert.equal((await banco.query('select 1 from reservas_historico where reserva_id=$1',[retida.json.id])).length,2);
});

test('Checkout • mudança de grade ou controle durante o frete não cria pedido com o saldo errado', async t => {
  const {api,atualizar,duranteFrete,pedido,saldo} = await cenario(t);
  for (const mudanca of [
    {variacoes:['G preto'],estoqueControlado:true,estoque:3,estoqueVariacoes:{}},
    {estoqueControlado:false},
    {estoqueControlado:true,estoque:3},
  ]) {
    let alteracao = 0;
    duranteFrete(async () => { alteracao=(await atualizar(mudanca)).status; });
    const resposta = await pedido();
    assert.equal(alteracao,200);
    assert.equal(resposta.status,409,JSON.stringify(resposta.json));
    assert.match(resposta.json.erro,/controle de estoque mudaram/);
    assert.equal((await api.banco.query('select id from pedidos where not teste')).length,0);
    assert.deepEqual((await saldo()).estoque_variacoes,{});
    assert.equal((await atualizar(estoque)).status,200);
  }
});

test('Reserva • reenvio, indisponibilidade manual, limite do código e reagendamento sem nova retenção', async t => {
  const {api,produtoId,a,b,tokenLoja,atualizar,reservar,acao,agenda,outro,regras,saldo} = await cenario(t);
  const {banco,chamar} = api;
  const invalida = {...regras,agenda:{...regras.agenda,seg:{abre:['09:00'],fecha:'16:00'}}};
  assert.equal((await chamar('PUT',config,tokenLoja,invalida)).status,400);
  const chave = randomUUID();
  const [r,reenvio] = await Promise.all([reservar(chave),reservar(chave)]);
  assert.equal(r.status,200);
  assert.deepEqual(r,reenvio);
  assert.equal((await reservar(chave,{cor:'Verde'})).status,409);
  const id = r.json.id;
  const consultar = (token:string)=>chamar('GET',agenda+'?reservaId='+id,token);
  const atual = async () => (await chamar('GET','/reservas',a)).json.itens.find((i:any)=>i.id===id);
  assert.equal((await consultar(b)).status,409);
  assert.equal((await consultar(a)).json.elegivel,true,'última unidade continua disponível para o titular');
  assert.equal((await atual()).reagendar,true);
  assert.equal((await atualizar({disponivel:true})).status,409);
  assert.equal((await atualizar({disponivel:false})).status,200);
  assert.equal((await atual()).reagendar,false);
  assert.equal((await consultar(a)).status,409);
  assert.equal((await acao(id,'REAGENDAR',{inicio:outro})).status,409);
  assert.equal((await acao(id,'CANCELAR')).status,200);
  assert.equal((await saldo()).estoque_variacoes[opcao.variacao],1);
  assert.equal((await saldo()).disponivel,false,'respeita a pausa intencional após a devolução');

  assert.equal((await atualizar({disponivel:true})).status,200);
  const segunda = (await reservar()).json.id;
  await banco.query('update reservas set tentativas=5 where id=$1',[segunda]);
  assert.equal((await acao(segunda,'REAGENDAR',{inicio:outro})).status,409);
  assert.equal((await acao(segunda,'CANCELAR')).status,200);
  const terceira = (await reservar()).json.id;
  await chamar('PUT',config,tokenLoja,{produtoId,opcoes:[]});
  assert.equal((await acao(terceira,'REAGENDAR',{inicio:outro})).status,409);
  await chamar('PUT',config,tokenLoja,{produtoId,opcoes:[opcao]});
  assert.equal((await acao(terceira,'REAGENDAR',{inicio:outro})).status,200);
  assert.equal((await saldo()).estoque_variacoes[opcao.variacao],0);
  assert.equal((await acao(terceira,'CANCELAR',{versao:2})).status,200);
  assert.equal((await saldo()).estoque_variacoes[opcao.variacao],1);
});
