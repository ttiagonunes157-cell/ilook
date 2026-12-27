/** Operador local. Nunca imprime e-mail, dados do pedido, links de autorização ou credenciais. */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { aceitesAtuais } from '@ilook/shared';
import { resolve } from 'node:path';


const API = 'https://ilook-api-staging.onrender.com';
const dir = resolve('.teste-mp');
const arquivo = resolve(dir,'comprador-render.json');
let etapa = 'pré-requisitos';
let sessao = '';
type Dados = {sessao: string; pedido?: string; numero?: number};
function exigir(ok: unknown): asserts ok { if (!ok) throw new Error('Conferência falhou'); }
async function obter(base: string, rota: string, corpo?: unknown) {
  const token = base === API ? sessao : process.env.MERCADOPAGO_ACCESS_TOKEN;
  const res = await fetch(base + rota, {
    method: corpo ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(75_000),
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!res.ok) throw {status:res.status};
  return res.json() as Promise<any>;
}
const mp = (rota:string) => obter('https://api.mercadopago.com',rota);
const api = (rota:string, corpo?:unknown) => obter(API,rota,corpo);
async function salvarLink(url: string, nome: string) {
  const u = new URL(url);
  exigir(u.protocol==='https:' && ['www.mercadopago.com.br','mercadopago.com.br','sandbox.mercadopago.com.br'].includes(u.hostname) && !u.username && !u.password && !u.port);
  await writeFile(resolve(dir,nome+'.txt'),u.href,{mode:0o600});
  console.log('Link de teste salvo apenas na pasta .teste-mp em '+nome+'.txt');
}
try {
  process.loadEnvFile();
  const modo = process.argv[2] ?? 'conferir';
  exigir(['cartao','conferir','assinatura','conciliar-assinatura'].includes(modo));
  const email = (process.env.MP_TESTE_EMAIL_COMPRADOR || '').trim().toLowerCase();
  exigir(/^[^@\s]+@testuser\.com$/.test(email));
  const vendedor=await mp('/users/me');
  exigir(vendedor.site_id==='MLB' && Array.isArray(vendedor.tags) && vendedor.tags.includes('test_user') && vendedor.email?.toLowerCase()!==email);
  exigir((await api('/pronto')).ok===true);
  const lojas=await api('/lojas');
  const loja=lojas.find((l:any)=>l.ficticia && l.nome==='Moda Exemplo' && l.abertaAgora);
  exigir(loja && lojas.every((l:any)=>l.ficticia));
  const det=await api('/lojas/'+loja.id);
  const produto=det.produtos.find((p:any)=>p.nome==='Boné' && p.disponivel && p.precoCentavos===3990 && !p.variacoes?.length);
  exigir(produto && det.loja.taxaEntregaCentavos===600);
  etapa='comprador de teste';
  await mkdir(dir,{recursive:true});
  const anterior = await readFile(arquivo,'utf8').catch(e=>{if(e.code!=='ENOENT') throw e;return null;});
  let dados:Dados;
  if (!anterior) {
    exigir(modo==='cartao');
    const senha=randomBytes(24).toString('hex')+'A5';
    const u=await api('/contas/cliente',{nome:'Cliente Teste',email,senha,confirmacao:senha,cpf:'123.456.789-09',celular:'(37) 98888-3209',nascimento:'01/01/1990',aceites:aceitesAtuais('CLIENTE')});
    exigir(u.token&&!u.usuario.admin);
    dados={sessao:u.token};
    await writeFile(arquivo,JSON.stringify(dados),{mode:0o600,flag:'wx'});
  } else dados=JSON.parse(anterior);
  sessao=dados.sessao;
  const eu=await api('/eu');
  exigir(eu.email===email&&!eu.admin);
  if(modo==='cartao' && !dados.pedido){
    etapa='pedido no Render';
    const p=await api('/pedidos',{lojaId:loja.id,pagamento:'CARTAO',itens:[{produtoId:produto.id,quantidade:1}],endereco:{cep:'35500-001',logradouro:'Rua Exemplo',numero:'500',complemento:'Teste',bairro:'Centro',cidade:'Divinópolis',uf:'MG'}});
    exigir(p.id && p.pagamentoForma==='CARTAO');
    dados.pedido=p.id;dados.numero=p.numero;
    await writeFile(arquivo,JSON.stringify(dados),{mode:0o600});
  }
  if(dados.pedido){
    etapa='preferência de cartão';
    const p=await api('/pedidos/'+dados.pedido);
    exigir(p.id===dados.pedido && p.totalCentavos===4590 && p.lojaId===loja.id);
    console.log({pedido:p.numero,situacao:p.status,centavos:p.totalCentavos,registrado:!!p.pagoEm});
    if(p.status==='AGUARDANDO_PAGAMENTO'){
      const link=p.pagamento.checkoutUrl;
      const id=new URL(link).searchParams.get('pref_id');
      exigir(id);
      const pref=await mp('/checkout/preferences/'+encodeURIComponent(id));
      exigir(String(pref.collector_id)===String(vendedor.id)&&pref.external_reference===p.id&&pref.items.length===1&&pref.items[0].currency_id==='BRL'&&Math.round(pref.items[0].unit_price*100)===p.totalCentavos&&pref.payment_methods.installments===1);
      exigir(['success','pending','failure'].every(k=>pref.back_urls[k]===API+'/retorno/checkout'));
      console.log({preferenciaVerificada:true,retornosVerificados:true,expiraEm:p.pagamento.expiraEm});
      if(Date.parse(p.pagamento.expiraEm)<=Date.now())console.log('Link de teste vencido. Não use o arquivo antigo. Confira a conciliação antes de iniciar outro pedido.');
      else if(modo==='cartao')await salvarLink(link,'checkout-cartao-render');
    }
  }
  if(!eu.loja)console.log('Comprador ainda sem loja própria de homologação.');
  if(eu.loja){
    etapa='loja de mensalidade';
    const l=await api('/minha-loja');
    exigir(l.ficticia && l.nome==='Loja Teste Assinatura' && l.situacao==='APROVADA');
    const estado=await api('/minha-loja/assinatura');
    console.log({mensalidade:estado.status,centavos:estado.mensalidadeCentavos});
    if(modo==='assinatura'&&estado.status==='PENDENTE'){
      const anteriores=await mp('/preapproval/search?external_reference='+encodeURIComponent(l.id));
      exigir(Array.isArray(anteriores.results));
      const abertas=anteriores.results.filter((a:any)=>a.external_reference===l.id&&a.status!=='cancelled');
      exigir(abertas.length===0 || (abertas.length===1&&abertas[0].status==='pending'&&l.assinaturaTemRecorrencia));
      const inicio=await api('/minha-loja/assinatura',{});
      exigir(inicio.status==='PENDENTE'&&inicio.checkoutUrl&&inicio.mensalidadeCentavos===estado.mensalidadeCentavos);
      const id=new URL(inicio.checkoutUrl).searchParams.get('preapproval_id');
      exigir(id);
      const autorizacao=await mp('/preapproval/'+encodeURIComponent(id));
      exigir(autorizacao.external_reference===l.id&&autorizacao.back_url===API+'/retorno/assinatura'&&autorizacao.auto_recurring.currency_id==='BRL'&&Math.round(autorizacao.auto_recurring.transaction_amount*100)===inicio.mensalidadeCentavos);
      await salvarLink(inicio.checkoutUrl,'checkout-assinatura-render');
    }
    if(modo==='conciliar-assinatura'&&l.assinaturaTemRecorrencia){
      const atualizado=await api('/minha-loja/assinatura/conferir',{});
      console.log({aposConferencia:atualizado.status});
    }
  }
} catch(e:any) { console.log('Verificação interrompida em '+etapa,Number(e.status)||'confira os requisitos.');process.exitCode=1; }
