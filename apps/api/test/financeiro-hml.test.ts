import test from 'node:test';
import assert from 'node:assert/strict';
import {admin,cliente,lojaAberta,pedidoPago,subirApi} from './ajuda';

test('estorno pendente aguarda confirmação assinada e não duplica no reenvio', async t=>{
  const api=await subirApi();t.after(api.fechar);
  const {chamar,banco}=api;
  const {lojaId,tokenLoja,produtoId}=await lojaAberta(api,await admin(api));
  const {token}=(await chamar('POST','/contas/cliente',undefined,cliente(333))).json;
  const {id}=await pedidoPago(api,token,lojaId,produtoId);
  api.mp.estornar=async()=>({id:'teste-pendente',status:'pending'});
  assert.equal((await chamar('POST','/minha-loja/pedidos/'+id+'/status',tokenLoja,{para:'RECUSADO'})).status,200);
  const estados=async()=> (await banco.query('select status from estornos where pedido_id=$1',[id])).map(x=>x.status);
  assert.deepEqual(await estados(),['PENDENTE']);
  for(let i=0;i<2;i++){
    assert.equal((await chamar('POST','/dev/pagar/'+id,token,{status:'refunded'})).status,200);
    assert.deepEqual(await estados(),['FEITO']);
  }
});

test('repasse da loja fica bloqueado com reversão parcial após entrega',async t=>{
  const api=await subirApi();t.after(api.fechar);
  const {chamar,banco}=api;
  const adm=await admin(api);
  const {lojaId,tokenLoja,produtoId}=await lojaAberta(api,adm);
  const resumo=await chamar('GET','/admin/resumo',adm);
  assert.equal(resumo.json.pedidos_hoje,0);
  assert.equal(Number(resumo.json.vendas_hoje),0);
  const antes=await chamar('GET','/minha-loja/relatorios',tokenLoja);
  assert.equal(antes.json.totais.pedidos,0);
  assert.deepEqual(antes.json.dias,[]);
  assert.deepEqual(antes.json.produtos,[]);
  await banco.query('update lojas set retirada_habilitada=true where id=$1',[lojaId]);
  const {token}=(await chamar('POST','/contas/cliente',undefined,cliente(334))).json;
  const p=await chamar('POST','/pedidos',token,{lojaId,tipoEntrega:'RETIRADA',pagamento:'PIX',itens:[{produtoId,quantidade:1}]});
  assert.equal(p.status,201);
  const {id}=p.json;
  assert.equal((await chamar('POST','/dev/pagar/'+id,token)).status,200);
  for(const para of ['ACEITO','EM_PREPARO','PRONTO'])assert.equal((await chamar('POST','/minha-loja/pedidos/'+id+'/status',tokenLoja,{para})).status,200);
  assert.equal((await chamar('POST','/pedidos/'+id+'/confirmar-retirada',token)).status,200);
  assert.equal(Number((await chamar('GET','/admin/resumo',adm)).json.vendas_hoje),3990);
  assert.equal((await chamar('GET','/minha-loja/relatorios',tokenLoja)).json.totais.pedidos,1);
  const [rep]=await banco.query('select id,status from repasses where pedido_id=$1',[id]);
  assert.ok(rep);
  await banco.query('insert into rewards_estornos(pedido_id,parcial) values($1,true)',[id]);
  assert.equal((await chamar('POST','/admin/repasses/'+rep.id+'/pago',adm,{comprovante:'E123456789PIX'})).status,409);
  assert.equal((await banco.query('select status from repasses where id=$1',[rep.id]))[0].status,rep.status);
});
