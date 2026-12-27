import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admin, cliente, ENDERECO, lojaAberta, subirApi, LOJISTA, cpf } from './ajuda';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { MapasGoogle } from '../src/mapas';
import { ErroMercadoPago } from '../src/mercadopago/cliente';

test('Pix • recusa imediata libera estoque uma vez e aprovação tardia não reabre o pedido', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, mp, banco } = api;
  const a = await lojaAberta(api, await admin(api));
  const token = (await chamar('POST', '/contas/cliente', undefined, cliente(529))).json.token;
  const produto = '/minha-loja/produtos/' + a.produtoId;
  assert.equal((await chamar('PATCH', produto, a.tokenLoja, { estoqueControlado:true, estoque:1 })).status, 200);
  const comprar = () => chamar('POST', '/pedidos', token, {
    lojaId:a.lojaId, pagamento:'PIX', itens:[{produtoId:a.produtoId,quantidade:1}], endereco:ENDERECO,
  });
  const avisar = (id:string, evento:string) => chamar('POST','/webhooks/mercadopago?data.id='+id+'&type=order',undefined,
    {id:evento,data:{id}}, {'x-request-id':evento, 'x-signature':gerarXSignature(id,evento,api.config.mpWebhookSecret)});
  const criar = mp.criarPix.bind(mp);
  const estoque = async () => (await banco.query('select estoque from produtos where id=$1',[a.produtoId]))[0].estoque;
  let id = '', ref = '';
  mp.criarPix = async entrada => {
    id = (await criar(entrada)).id;
    ref = entrada.referencia;
    throw new ErroMercadoPago(402, { status_detail:'high_risk', message:'conteudo-privado' });
  };
  const r = await comprar();
  assert.equal(r.status, 402);
  assert.match(JSON.stringify(r.json), /recusou o Pix/);
  assert.doesNotMatch(JSON.stringify(r.json), /high_risk|conteudo-privado/);
  assert.equal(await estoque(), 1);
  mp.mudarStatus(id,'rejected');
  await avisar(id,'recusa');
  await avisar(id,'recusa');
  mp.mudarStatus(id,'pending');
  await avisar(id,'anterior');
  mp.mudarStatus(id,'approved');
  await avisar(id,'tardio');
  await avisar(id,'tardio-2');
  assert.equal(await estoque(), 1);
  assert.equal((await banco.query('select status from pedidos where id=$1',[ref]))[0].status,'PAGAMENTO_RECUSADO');
  assert.equal((await banco.query("select 1 from historico_pedido where pedido_id=$1 and para='PAGAMENTO_RECUSADO'",[ref])).length,1);
  assert.equal((await banco.query("select 1 from estornos where pedido_id=$1 and status='FEITO'",[ref])).length,1);
  assert.equal((await banco.query('select 1 from repasses where pedido_id=$1',[ref])).length,0);

  // A confirmação assinada venceu a corrida com a falha de rede do checkout.
  mp.criarPix = async entrada => {
    const pix = await criar(entrada);
    mp.mudarStatus(pix.id,'approved');
    await avisar(pix.id,'aprovado-primeiro');
    throw new Error('conexão perdida depois da confirmação');
  };
  const pago = await comprar();
  assert.equal(pago.status,201);
  assert.equal(pago.json.status,'PAGO');
  assert.equal(await estoque(), 0);
});

test('V3 • saldo comprometido, perda de rede, lojas isoladas, grade parcial e conciliação sem movimentação', async t=>{
  const api=await subirApi(); t.after(api.fechar);
  const {banco,chamar,mp}=api, adm=await admin(api);
  const a=await lojaAberta(api,adm);
  const b=await lojaAberta(api,adm,{...LOJISTA,documento:'11.222.333/0001-81',chavePix:'11.222.333/0001-81',respCpf:cpf(45),respEmail:'v3-b@exemplo.com',nomeFantasia:'Outra loja'});
  const token=(await chamar('POST','/contas/cliente',undefined,cliente(521))).json.token;
  const item={codigo:'A13',nome:'Camisa',precoCentavos:3990,estoqueControlado:true};
  const importar=(p:object)=>chamar('POST','/minha-loja/produtos/importar',a.tokenLoja,{produtos:[{...item,...p}]});
  assert.equal((await importar({variacoes:['P','M','G'],estoqueVariacoes:{P:1,M:0,G:2}})).json.criar,1);
  assert.equal((await importar({variacoes:['P','M'],estoqueVariacoes:{P:1,M:0}})).json.erros.length,1);
  const [p]=await banco.query("select * from produtos where codigo='A13'");
  assert.deepEqual(p.estoque_variacoes,{P:1,M:0,G:2});
  const produto='/minha-loja/produtos/'+a.produtoId;
  const saldo=(estoque:number)=>chamar('PATCH',produto,a.tokenLoja,{estoque,estoqueControlado:true});
  const estoque=async()=>(await banco.query('select estoque from produtos where id=$1',[a.produtoId]))[0].estoque;
  assert.equal((await saldo(1)).status,200);
  const comprar=(lojaId=a.lojaId,produtoId=a.produtoId)=>chamar('POST','/pedidos',token,{lojaId,pagamento:'PIX',itens:[{produtoId,quantidade:1}],endereco:ENDERECO});
  assert.ok([400,404,409].includes((await comprar(a.lojaId,b.produtoId)).status));
  assert.equal((await comprar(b.lojaId,b.produtoId)).status,201);
  const criar=mp.criarPix.bind(mp);
  mp.criarPix=async()=>{throw Error('Interrupção sintética');};
  assert.equal((await comprar()).status,502);
  assert.equal(await estoque(),1);
  mp.criarPix=criar;
  const compra=await comprar();
  assert.equal(compra.status,201);
  assert.equal(await estoque(),0);
  assert.equal((await saldo(1)).status,409);
  assert.equal((await saldo(0)).status,409);
  const {id,numero}=compra.json;
  const rota='/admin/conciliacao/'+numero;
  assert.equal((await chamar('GET',rota,token)).status,403);
  assert.equal((await chamar('GET',rota,a.tokenLoja)).status,403);
  const c=mp.cobrancaDoPedido(id)!;
  const evento=(evento:string)=>chamar('POST','/webhooks/mercadopago?data.id='+c.id+'&type=order',undefined,{id:evento,data:{id:c.id}},
     {'x-request-id':evento,'x-signature':gerarXSignature(c.id,evento,api.config.mpWebhookSecret)});
  mp.mudarStatus(c.id,'approved');
  const local=async()=>(await banco.query('select status from pedidos where id=$1',[id]))[0].status;
  const leitura=await chamar('GET',rota,adm);
  assert.equal(leitura.status,200);
  assert.ok(leitura.json.alertas.some((s:string)=>s.includes('divergente')));
  assert.equal(await local(),'AGUARDANDO_PAGAMENTO');
  await Promise.all([evento('pago'),evento('pago')]);
  assert.equal(await local(),'PAGO');
  assert.equal((await evento('pago')).json.resultado,'duplicada');
  mp.mudarStatus(c.id,'pending');
  await evento('antigo');
  assert.equal(await local(),'PAGO');
  assert.equal(await estoque(),0);
  const [h]=await banco.query("select count(*)::int n from historico_pedido where pedido_id=$1 and para='PAGO'",[id]);
  assert.equal(h.n,1);
  assert.equal((await banco.query('select 1 from repasses where pedido_id=$1',[id])).length,0);
});

test('Maps • recusa resposta HTTP de erro, redirecionamento e rota inválida',async()=>{
  const g=new MapasGoogle('teste',async(_,init)=>{
    assert.equal(init?.redirect,'error');
    return Response.json({status:'OK',results:[{geometry:{location:{lat:1,lng:2}}}],routes:[{distanceMeters:-1,duration:'-1s',polyline:{encodedPolyline:'x'}}]},{status:init?.method==='POST'?200:403});
  });
  const p={lat:-20.15,lng:-44.89};
  assert.equal(await g.geocodificar({}),null);
  assert.equal((await g.distancia(p,p)).estimada,true);
  assert.equal(await g.rota(p,p),null);
});
