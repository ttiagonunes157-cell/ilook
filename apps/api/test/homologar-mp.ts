/**
 * Ensaio EXPLÍCITO contra a conta de teste do MP. Nunca incluído em *.test.ts ou na imagem.
 * O banco e o segredo de assinatura são efêmeros. O transporte remoto do webhook é outro teste.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { construirApp } from '../src/app';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { ClienteMercadoPagoHttp } from '../src/mercadopago/cliente';
import { admin, CLIENTE, ENDERECO, lojaAberta, subirApi } from './ajuda';
const esperar=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const verificar=(ok:unknown)=>{ if(!ok) throw new Error('Verificação incompleta'); };
const host='https://ilook-api-staging.onrender.com';
let falhas=0;
async function ensaiar(nome:string,acao:()=>Promise<void>){
  if(process.argv[3]==='--cancelamento'&&!nome.includes('cancelamento pelo comprador'))return;
  try{await acao();console.log('OK',nome);}
  catch(e:any){falhas++;console.log('INCONCLUSIVO',nome,Number(e?.status)||'sem confirmação');}
}
async function executar(){
  verificar(process.argv[2]==='--somente-sandbox');
  process.loadEnvFile();
  const token=process.env.MERCADOPAGO_ACCESS_TOKEN ?? '';
  const email=(process.env.MP_TESTE_EMAIL_COMPRADOR??'').trim().toLowerCase();
  verificar(token&&/^[^@\s]+@testuser\.com$/.test(email));
  const ler=async(path:string)=>{
    const r=await fetch('https://api.mercadopago.com'+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
    verificar(r.ok);return r.json() as Promise<any>;
  };
  const conta=await ler('/users/me');
  verificar(conta.site_id==='MLB' && conta.id && Array.isArray(conta.tags)&&conta.tags.includes('test_user')&&conta.email?.toLowerCase()!==email);
  console.log('Vendedor de teste brasileiro verificado. Nenhum cartão ou saldo real.');
  const mp=ClienteMercadoPagoHttp.paraHomologacao(token,async(url,init)=>{
    const r=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(30000)});
    if(url.endsWith('/cancel')){
      const d=await r.clone().json().catch(()=>null) as any;
      const cod=String(d?.errors?.[0]?.code??d?.error??d?.status??'');
      console.log('Cancelamento remoto',r.status,/^[a-z_]{1,48}$/.test(cod)?cod:'sem código público');
    }
    return r;
  });
  const api=await subirApi();
  try{
    const {banco}=api;
    const {tokenLoja,lojaId,produtoId}=await lojaAberta(api,await admin(api));
    const comprador=await api.chamar('POST','/contas/cliente',undefined,{...CLIENTE,nome:'Apro Teste',email});
    verificar(comprador.status===201);
    const cliente=comprador.json.token;
    const segredo=randomBytes(32).toString('hex');
    const app=await construirApp({...api,mp,config:{...api.config,mpAccessToken:token,mpWebhookSecret:segredo,
      urlRetornoCheckout:host+'/retorno/checkout',urlRetornoAssinatura:host+'/retorno/assinatura'}});
    try{
      async function postar(url:string,auth:string,payload:object){
        const r=await app.inject({method:'POST',url,headers:{authorization:'Bearer '+auth},payload});
        if(r.statusCode>=300)throw {status:r.statusCode};
        return r.json();
      }
      async function pedido(pagamento:'CARTAO'|'PIX'){
        const p=await postar('/pedidos',cliente,{lojaId,pagamento,endereco:ENDERECO,itens:[{produtoId,quantidade:1}]});
        verificar(p.id&&p.status==='AGUARDANDO_PAGAMENTO'&&p.totalCentavos>0&&p.totalCentavos<=6000);
        const [row]=await banco.query('select mp_pagamento_id, mp_preferencia_id from pedidos where id=$1',[p.id]);
        return {...p,...row};
      }
      async function conferirPix(p:any,alvo:string,limite=18){
        for(let i=0;i<limite;i++){
          const c=await mp.obterCobranca('order',p.mp_pagamento_id);
          verificar(c.id===p.mp_pagamento_id&&c.referencia===p.id);
          if(c.status===alvo){
            if(alvo==='approved')verificar(c.valorCentavos===p.totalCentavos&&c.moeda==='BRL');
            return;
          }
          if(i===limite-1)console.log('Estado na Orders API',String(c.status).replace(/[^a-z_]/g,'').slice(0,24));
          else await esperar(1500);
        }
        throw new Error();
      }
      async function notificar(p:any,action:string){
        const id=p.mp_pagamento_id, req=randomUUID();
        const url='/webhooks/mercadopago?data.id='+encodeURIComponent(id)+'&type=order';
        const payload={type:'order',action,date_created:new Date().toISOString(),data:{id}};
        const headers={'x-request-id':req,'x-signature':gerarXSignature(id,req,segredo)};
        verificar((await app.inject({method:'POST',url,payload})).statusCode===401);
        for(let i=0;i<2;i++)verificar((await app.inject({method:'POST',url,payload,headers})).statusCode===200);
      }
      await ensaiar('Cartão • criação e leitura de preferência, titular, valor e três retornos, sem digitar cartão',async()=>{
        const p=await pedido('CARTAO');
        const pref=await ler('/checkout/preferences/'+encodeURIComponent(p.mp_preferencia_id));
        verificar(String(conta.id)===String(pref.collector_id)&&pref.external_reference===p.id&&pref.items.length===1&&
          pref.items[0].currency_id==='BRL'&&Math.round(pref.items[0].unit_price*100)===p.totalCentavos&&
          ['success','pending','failure'].every(k=>pref.back_urls[k]===host+'/retorno/checkout'));
      });
      await ensaiar('Pix • aprovação na Orders API, notificação local duplicada, recusa e estorno consultado',async()=>{
        const p=await pedido('PIX');
        verificar(p.pagamento.pixCopiaECola?.length>40&&p.mp_pagamento_id);
        await conferirPix(p,'approved');
        console.log('Pix APRO confirmado pela Orders API com moeda, referência e total conferidos.');
        await notificar(p,'order.processed');
        const [r]=await banco.query('select status,pago_em from pedidos where id=$1',[p.id]);
        verificar(r.status==='PAGO'&&r.pago_em);
        console.log('API local marcou PAGO. Evento assinado gerado no teste e reenviado.');
        const rejeitado=await postar('/minha-loja/pedidos/'+p.id+'/status',tokenLoja,{para:'RECUSADO'});
        verificar(rejeitado.status==='RECUSADO');
        await conferirPix(p,'refunded');
        await notificar(p,'order.refunded');
        const [e]=await banco.query('select status from estornos where pedido_id=$1',[p.id]);
        verificar(e?.status==='FEITO');
      });
      await ensaiar('Pix • cancelamento pelo comprador antes do pagamento, confirmado na Orders API',async()=>{
        const p=await pedido('PIX');
        verificar(p.mp_pagamento_id);
        const cancelado=await postar('/pedidos/'+p.id+'/cancelar',cliente,{});
        verificar(cancelado.status==='CANCELADO');
        await conferirPix(p,'cancelled',20);
      });
      await ensaiar('Mensalidade • criação, leitura e cancelamento de autorização nova sem adesão',async()=>{
        const ref=randomUUID();
        const {planoPorId}=await import('@ilook/shared');
        const plano=planoPorId('ESSENCIAL');
        const a=await mp.criarAssinatura({valorCentavos:plano.mensalidadeCentavos,plano:plano.nome,referencia:ref,emailPagador:email,urlRetorno:host+'/retorno/assinatura'});
        const d=await ler('/preapproval/'+encodeURIComponent(a.id));
        verificar(d.external_reference===ref&&d.status==='pending'&&String(d.collector_id)===String(conta.id));
        await mp.alterarStatusAssinatura(a.id,'cancelled');
        const fim=await mp.obterAssinatura(a.id);
        verificar(fim.status==='cancelled'&&d.back_url===host+'/retorno/assinatura'&&d.auto_recurring.frequency_type==='months'&&
          d.auto_recurring.frequency===1&&d.auto_recurring.currency_id==='BRL'&&Math.round(d.auto_recurring.transaction_amount*100)===plano.mensalidadeCentavos);
      });
    }finally{await app.close();}
  }finally{await api.fechar();}
}
executar().catch(()=>{falhas++;console.log('Ensaio interrompido sem expor dados. Confira os pré-requisitos de teste.');})
  .finally(()=>{if(falhas)process.exitCode=1;});
