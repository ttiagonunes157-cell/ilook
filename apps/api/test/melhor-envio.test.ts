import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { admin, cliente, entrar, lojaAberta, pedidoPago, subirApi } from './ajuda';

test('Melhor Envio: webhook confere HMAC do corpo bruto e trata repetição sem duplicar',async(t)=>{
  const api=await subirApi();
  t.after(api.fechar);
  const segredo='segredo-local-de-teste';
  api.config.melhorEnvioClientSecret=segredo;
  // Os espaços fazem parte da assinatura: validar o objeto JSON reserializado seria incorreto.
  const corpo=' { "event" : "order.posted", "data" : { "id" : "ORD-ILOOK-TESTE", "status" : "posted" } } ';
  const assinatura=createHmac('sha256',segredo).update(corpo,'utf8').digest('base64');
  const enviar=(signature:string)=>api.app.inject({method:'POST',url:'/webhooks/melhor-envio',headers:{'content-type':'application/json','x-me-signature':signature},payload:corpo});
  assert.equal((await enviar('assinatura-inválida')).statusCode,401);
  const primeiro=await enviar(assinatura);
  assert.equal(primeiro.statusCode,200,primeiro.body);
  assert.equal(JSON.parse(primeiro.body).resultado,'ignorada','ordem desconhecida não altera um envio local');
  const repetido=await enviar(assinatura);
  assert.equal(repetido.statusCode,200);
  assert.equal(JSON.parse(repetido.body).resultado,'duplicada');
});

test('Melhor Envio: postagem inicia o trânsito; confirmação do comprador, não a transportadora, encerra o pedido',async(t)=>{
  const api=await subirApi();
  t.after(api.fechar);
  const segredo='segredo-logistica-de-teste';
  api.config.melhorEnvioClientSecret=segredo;
  const tokenAdmin=await admin(api);
  const loja=await lojaAberta(api,tokenAdmin);
  const conta=await api.chamar('POST','/contas/cliente',undefined,cliente(901));
  const tokenCliente=conta.json.token as string;
  const pedido=await pedidoPago(api,tokenCliente,loja.lojaId,loja.produtoId);
  const envioId='ORD-ILOOK-NACIONAL-1';
  await api.banco.query("update pedidos set status='AGUARDANDO_POSTAGEM',frete_provedor='MELHOR_ENVIO' where id=$1",[pedido.id]);
  await api.banco.query("insert into envios (pedido_id,loja_id,provedor,provedor_envio_id,transportadora,modalidade,status) values ($1,$2,'MELHOR_ENVIO',$3,'Transportadora teste','Expresso','ETIQUETA_GERADA')",[pedido.id,loja.lojaId,envioId]);
  const enviar=async(event:string,data:Record<string,unknown>)=>{
    const corpo=JSON.stringify({event,data:{id:envioId,...data}});
    const assinatura=createHmac('sha256',segredo).update(corpo,'utf8').digest('base64');
    return api.app.inject({method:'POST',url:'/webhooks/melhor-envio',headers:{'content-type':'application/json','x-me-signature':assinatura},payload:corpo});
  };
  const postado=await enviar('order.posted',{status:'posted',posted_at:'2026-12-11T10:00:00.000Z',tracking:'BR123'});
  assert.equal(postado.statusCode,200,postado.body);
  assert.equal((await api.banco.query('select status from pedidos where id=$1',[pedido.id]))[0].status,'EM_TRANSPORTE');
  assert.equal((await api.chamar('POST',`/pedidos/${pedido.id}/confirmar-entrega-nacional`,tokenCliente)).status,409,'cliente não confirma antes da entrega registrada');
  const entregue=await enviar('order.delivered',{status:'delivered',delivered_at:'2026-12-12T10:00:00.000Z'});
  assert.equal(entregue.statusCode,200,entregue.body);
  assert.equal((await api.banco.query('select status from pedidos where id=$1',[pedido.id]))[0].status,'EM_TRANSPORTE','webhook da transportadora não libera o saldo');
  const confirmacao=await api.chamar('POST',`/pedidos/${pedido.id}/confirmar-entrega-nacional`,tokenCliente);
  assert.equal(confirmacao.status,200,JSON.stringify(confirmacao.json));
  assert.equal(confirmacao.json.status,'ENTREGUE');
});
