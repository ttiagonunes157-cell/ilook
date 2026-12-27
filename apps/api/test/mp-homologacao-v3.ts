// Execução manual, exclusivamente em sandbox. Não imprime tokens, links nem respostas do provedor.
import { randomUUID } from 'node:crypto';
import { setTimeout as aguardar } from 'node:timers/promises';
import { ClienteMercadoPagoHttp, ErroMercadoPago } from '../src/mercadopago/cliente';

process.loadEnvFile();
if(process.env.NODE_ENV==='production' || process.argv[2]!=='--somente-teste')throw Error('Apenas homologação.');
const email=process.env.MP_TESTE_EMAIL_COMPRADOR?.trim().toLowerCase()??'';
const mp=ClienteMercadoPagoHttp.paraHomologacao(process.env.MERCADOPAGO_ACCESS_TOKEN??'');
const base='https://ilook-api-staging.onrender.com/retorno/';
const valorCentavos=4590;
const conferir=(ok:unknown)=>{if(!ok)throw Error('Inconsistência');};
async function etapa(nome:string,acao:()=>Promise<void>){
  try{await acao();console.log('OK',nome);}
  catch(e){console.log('INCONCLUSIVO',nome,e instanceof ErroMercadoPago?e.status:'verificar condições');process.exitCode=1;}
}
let teste=false;
await etapa('Identidade do vendedor MLB test_user',async()=>{teste=Boolean(await mp.contaRecebedora());conferir(teste);});
if(teste){
  for(const modo of ['aprovar','cancelar']){
    await etapa('Pix '+modo,async()=>{
      const referencia=randomUUID();
      const dados={referencia,valorCentavos,minutosParaPagar:30,chaveIdempotencia:'v3-'+referencia,
        pagador:{email:'apro.teste@testuser.com',nome:modo==='aprovar'?'Apro Teste':'Pendente Teste',cpf:'52998224725'}};
      const pix=await mp.criarPix(dados);
      conferir(pix.copiaECola && /^ORD/.test(pix.id));
      const obter=()=>mp.obterCobranca('order',pix.id);
      const validar=async()=>{
        const r=await obter();
        conferir(r.referencia===referencia && r.valorCentavos===valorCentavos && r.moeda==='BRL' && r.id===pix.id);
        return r.status;
      };
      if(modo==='cancelar'){
        try{await mp.cancelar(pix.id,'cancelar-'+referencia);}catch(e){console.log('Cancelamento solicitado',e instanceof ErroMercadoPago?e.status:'indisponível');}
      }
      let status=await validar();
      for(let i=0;i<8&&['pending','in_process'].includes(status);i++){await aguardar(2500);status=await validar();}
      console.log('Estado confirmado por consulta',status);
      if(status==='approved'){
        await mp.estornar(pix.id,'estorno-'+referencia);
        for(let i=0;i<7&&status!=='refunded';i++){await aguardar(2000);status=await validar();}
        console.log('Após devolução',status);
      }
      conferir(modo==='aprovar'?status==='refunded':status==='cancelled');
    });
  }
  if(/^[^@\s]+@testuser\.com$/.test(email)){
    await etapa('Preferência de cartão 1x, sem captura',async()=>{
      const r=await mp.criarCheckout({titulo:'Homologação iLook V3',valorCentavos,referencia:randomUUID(),emailPagador:email,
        urlRetorno:base+'checkout',expiraEm:new Date(Date.now()+1800000)});
      conferir(r.id && r.url.startsWith('https://'));
    });
    await etapa('Mensalidade pendente e cancelada sem autorização de cartão',async()=>{
      const referencia=randomUUID();
      const a=await mp.criarAssinatura({plano:'ESSENCIAL',valorCentavos:7990,emailPagador:email,urlRetorno:base+'assinatura',referencia});
      conferir(a.externalReference===referencia && a.status==='pending');
      try{conferir((await mp.obterAssinatura(a.id)).status==='pending');}
      finally{await mp.alterarStatusAssinatura(a.id,'cancelled');}
      const fim=await mp.obterAssinatura(a.id);
      conferir(['cancelled','canceled'].includes(fim.status));
    });
  }else console.log('Bloqueado sem comprador de teste para cartão e mensalidade.');
}
