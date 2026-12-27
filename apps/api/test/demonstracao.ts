/**
 * Demonstração no próprio computador. Usa fixtures de teste, PGlite vazio e nenhum segredo.
 * Não incluída no Docker. Nunca publicar este processo nem expor suas portas.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { extname, join, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { admin, CLIENTE, lojaAberta, subirApi } from './ajuda';
import { entregadorPronto, LOJA_LAT, LOJA_LNG } from './entregador-fixture';
import { rotinaReservas } from '../src/servicos/reservas';
import { rotinaRewards } from '../src/servicos/rewards';
import { rotinaBuscaVisual } from '../src/servicos/busca-visual';

const host='127.0.0.1', porta=process.argv.includes('--ensaio')?4356:4351, origem='http://'+host+':'+porta;
const pastaApp=fileURLToPath(new URL('../../ilook/',import.meta.url));
const cores=['#1458bf','#ac2446','#346355','#d89c50'];
const pecas=['Camiseta Horizonte','Vestido Ipê','Calça Verde Mata','Boné Sol'];
const formas=[
  'M174 106L87 152 38 247 116 293 147 235 135 500 377 500 365 235 396 293 474 247 425 152 338 106Q256 188 174 106Z',
  'M197 74L146 106 126 176 173 193 197 243 82 500Q256 554 430 500L315 243 339 193 386 176 366 106 315 74Q256 166 197 74Z',
  'M149 76H363L387 524 282 524 256 235 230 524 125 524Z',
  'M84 327Q80 115 256 115Q422 115 413 333L480 395Q414 445 316 391L84 359Z',
];
async function catalogo(i:number){
  // Ilustrações geométricas para identificar com clareza que os itens não são produtos reais.
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 600" width="512" height="600">
    <rect width="512" height="600" fill="#edf1f9"/>
    <ellipse cx="256" cy="549" rx="158" ry="15" fill="#0a1f4c" opacity=".06"/>
    <path d="${formas[i]}" fill="${cores[i]}" stroke="#091930" stroke-opacity=".14" stroke-width="4"/>
    <path d="${['M174 110Q256 211 338 110 M142 474H370','M185 242H326 M182 249H330 M238 264L213 499','M152 105H361 M170 118Q168 150 145 172 M342 118Q344 150 367 172','M86 328Q237 282 409 331 M258 120Q292 182 282 304'][i]}" fill="none" stroke="white" stroke-opacity=".58" stroke-width="5"/>
    </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
async function gerarWeb(dir:string,pasta=pastaApp){
  const cmd=join(pasta,'node_modules','expo','bin','cli');
  const env={...process.env,EXPO_NO_DOTENV:'1',EXPO_OFFLINE:'1',CI:'1',EXPO_PUBLIC_API_URL:origem+'/api'};
  console.log('Preparando a interface web para a demonstração local…');
  execFileSync(process.execPath,[cmd,'export','--platform','web','--output-dir',dir,'--max-workers','2','--no-minify'],
    {cwd:pasta,env,windowsHide:true,stdio:'ignore',timeout:360000});
  await stat(join(dir,'index.html'));
}

async function preparar(api:Awaited<ReturnType<typeof subirApi>>,pasta:string){
  if(!api.mp.ficticio||api.config.ambiente!=='test'||api.config.saquesPixHabilitados)throw new Error('Isolamento');
  const request=async(m:string,url:string,t:string|undefined,body:object)=>{
    const r=await api.chamar(m,url,t,body);
    if(r.status<200||r.status>=300)throw new Error('Fixture '+m+' '+url.split('/').slice(0,3).join('/')+' '+r.status);
    return r.json;
  };
  const adm=await admin(api);
  const {lojaId,tokenLoja,produtoId}=await lojaAberta(api,adm);
  const conta=await request('POST','/contas/cliente',undefined,CLIENTE);
  for(const t of [conta.token,tokenLoja]){
    await request('PUT','/localizacao',t,{municipioIbge:'3122306',modoBusca:'LOCAL'});
  }
  await api.banco.query("update lojas set retirada_habilitada=true, nome_fantasia='Ateliê Horizonte · Demo' where id=$1",[lojaId]);
  const agenda=Object.fromEntries(['seg','ter','qua','qui','sex','sab','dom'].map(k=>[k,{abre:'09:00',fecha:'18:00'}]));
  const cfg='/minha-loja/reservas/config';
  await request('PUT',cfg,tokenLoja,{ativa:true,automatica:true,reagendar:true,capacidade:2,duracao:30,agenda});
  const ids:string[]=[];
  const imagens:Buffer[]=[];
  for(const [i,nome] of pecas.entries()){
    const url='/minha-loja/produtos';
    const cor=['Azul','Vermelho','Verde','Caramelo'][i];
    const opcoes=(i===3?['Único']:['P','M','G']).map(tamanho=>({tamanho,cor,variacao:tamanho+' • '+cor}));
    const d={nome,descricao:'Peça ilustrativa para experimentar o iLook. Sem venda ou entrega real.',precoCentavos:[5990,13990,11990,3990][i],
      variacoes:opcoes.map(o=>o.variacao),estoqueControlado:true,estoqueVariacoes:Object.fromEntries(opcoes.map(o=>[o.variacao,3]))};
    const item=await request(i?'POST':'PATCH',i?url:url+'/'+produtoId,tokenLoja,d);
    const id=i?item.id:produtoId;
    ids.push(id);
    const imagem=await catalogo(i); imagens.push(imagem);
    await request('PUT',url+'/'+id+'/foto',tokenLoja,{imagemBase64:imagem.toString('base64')});
    await request('PUT',cfg,tokenLoja,{produtoId:id,opcoes});
  }
  await rotinaBuscaVisual(api.banco);
  await request('PUT','/admin/rewards/lojas',adm,{lojaId,ativa:true});
  await request('PUT','/admin/rewards/campanhas',adm,{nome:'Demonstração em Divinópolis',tipo:'COMPRA',pontos:25,
    minimoCentavos:0,limiteCliente:5,limiteTotal:50,diasLiberacao:0,diasValidade:20,diasDuracao:14});
  const ff=process.env.FFMPEG_PATH||'ffmpeg';
  try{
    for(const i of [0,1]){
      const saida=join(pasta,'amostra-'+i+'.mp4');
      execFileSync(ff,['-loglevel','error','-f','image2pipe','-i','pipe:0','-vf',
        "scale=720:844,pad=720:1280:0:218:color=0xedf1f9,zoompan=z='1+0.0009*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=125:s=540x960:fps=25,format=yuv420p",
        '-an','-c:v','libx264','-preset','veryfast','-threads','1','-movflags','+faststart',saida],
        {input:imagens[i],windowsHide:true,stdio:['pipe','ignore','ignore'],timeout:35000});
      const videoBase64=(await readFile(saida)).toString('base64');
      await request('POST','/minha-loja/feed',tokenLoja,{descricao:'Amostra ilustrativa · '+pecas[i],status:'PUBLICADO',direitos:true,
        produtos:[ids[i],ids[i+2]],capaEm:1,videoBase64});
    }
  }catch(e:any){
    if(e.code!=='ENOENT')throw e;
    console.log('FFmpeg ausente. Feed sem exemplos. Instale um FFmpeg atualizado e reinicie.');
  }
  await api.banco.query('update lojas set lat=$2,lng=$3 where id=$1',[lojaId,LOJA_LAT,LOJA_LNG]);
  const entregador=await entregadorPronto(api,adm,66);
  return {perfis:{cliente:conta.token as string,loja:tokenLoja,entregador,admin:adm},amostra:imagens[0],ids};
}
function painel(){
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>iLook · Demonstração local</title>
  <style>*{box-sizing:border-box}body{margin:0;background:#edf2fa;font:16px/1.5 "Segoe UI",sans-serif;color:#081c42;display:flex;align-items:center;justify-content:center;gap:6vw;min-height:100dvh;padding:14px}
  main{width:min(320px,100%)}small{font-weight:bold;letter-spacing:2px;color:#155dd6}h1{font-size:38px;line-height:1;letter-spacing:-1px}h1 b{font-style:italic;color:#0657ea}
  a{display:block;color:#194baa;padding:10px;text-align:center}button{background:#082151;color:white;border:none;border-radius:14px;padding:14px;width:100%;font:600 15px "Segoe UI";cursor:pointer;margin:4px 0}button:hover{background:#155dd6}
  iframe{width:min(390px,100%);height:min(840px,94dvh);border:1px solid #c2cee0;border-radius:22px;box-shadow:0 20px 80px #10244520;background:white}
  @media(max-width:730px){body{flex-direction:column}main{width:100%;text-align:center}button{width:auto;padding:10px}p,h1{margin:6px 0}iframe{height:78dvh}}</style>
  <main><small>DEMONSTRAÇÃO LOCAL</small><h1><b>i</b>Look<br>Divinópolis</h1><p>Loja, catálogo e contas de exemplo. Pagamentos simulados, sem cobrança ou entrega real.</p>
  <button data-p="cliente" data-url="/">Explorar como comprador</button>
  <button data-p="cliente" data-url="/feed">Ver vídeos e produtos</button>
  <button data-p="cliente" data-url="/busca-foto">Encontrar pela foto</button>
  <button data-p="cliente" data-url="/rewards">Consultar pontos</button>
  <button data-p="loja" data-url="/lojista">Abrir painel da loja</button>
  <a href="/amostra.png" download="camiseta-azul.png">Baixar foto de exemplo</a>
  <p id="estado" role="status">Não use dados pessoais ou GPS real.</p></main>
  <iframe title="iLook de demonstração" id="tela" allow="camera 'none'; geolocation 'none'; microphone 'none'"></iframe>
  <script>
  async function abrir(p,url){
    const r=await fetch('/perfil',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p})});
    if(!r.ok){document.getElementById('estado').textContent='Sessão encerrada. Reinicie a demonstração.';return;}
    localStorage.setItem('ilook.sessao',(await r.json()).sessao);
    document.getElementById('tela').src=url;
  }
  document.querySelectorAll('button').forEach(b=>b.onclick=()=>abrir(b.dataset.p,b.dataset.url));
  abrir('cliente','/');
  </script></html>`;
}

async function executar(){
  const tmp=await mkdtemp(join(tmpdir(),'ilook-demo-'));
  const web=join(tmp,'web');
  const api=await subirApi();
  const {perfis,amostra,ids}=await preparar(api,tmp);
  const pesquisa=await api.chamar('POST','/busca/foto',perfis.cliente,{municipioIbge:'3122306',imagemBase64:amostra.toString('base64')});
  const reserva=await api.chamar('GET','/produtos/'+ids[0]+'/reservas',perfis.cliente);
  const feed=await api.chamar('GET','/feed',perfis.cliente);
  const rewards=await api.chamar('GET','/rewards',perfis.cliente);
  if(pesquisa.json.resultados[0]?.produto.id!==ids[0]||!reserva.json.elegivel||rewards.status!==200||feed.status!==200)
    throw new Error('Cenários de catálogo');
  console.log('Catálogo validado em memória.',{produtos:ids.length,videos:feed.json.videos.length,horarios:reserva.json.horarios.length,pontos:rewards.json.disponivel});
  if(process.argv.includes('--verificar')){await api.fechar();return;}
  await gerarWeb(web);
  const motoboy=join(tmp,'entregador');
  await gerarWeb(motoboy,fileURLToPath(new URL('../../entregador/',import.meta.url)));
  async function atender(req:IncomingMessage,res:ServerResponse){
    const terminar=(codigo:number)=>{res.writeHead(codigo);res.end();};
    const url=new URL(req.url||'/',origem);
    const path=url.pathname;
    if(url.origin!==origem||req.headers.host!==host+':'+porta||req.headers.origin&&req.headers.origin!==origem||
      req.headers['sec-fetch-site']==='cross-site')return terminar(403);
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; connect-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'");
    if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.origin!==origem)return terminar(403);
    const chunks:Buffer[]=[];let bytes=0;
    for await(const c of req){bytes+=c.length;if(bytes>17*1024*1024)return terminar(413);chunks.push(c);}
    const payload=Buffer.concat(chunks);
    if(path==='/apresentar'){res.setHeader('content-type','text/html;charset=utf-8');res.end(painel());return;}
    if(path==='/amostra.png'){res.setHeader('content-type','image/png');res.end(amostra);return;}
    if(path==='/perfil'&&req.method==='POST'){
      const p=JSON.parse(payload.toString()).p;
      if(typeof p!=='string'||!Object.hasOwn(perfis,p))return terminar(400);
      res.setHeader('Set-Cookie','appDemo='+(p==='entregador'?'entregador':'ilook')+'; Path=/; HttpOnly; SameSite=Strict');
      res.setHeader('content-type','application/json');res.end(JSON.stringify({sessao:perfis[p as keyof typeof perfis]}));return;
    }
    if(path.startsWith('/api/')){
      if(req.method==='POST'&&path==='/api/minha-loja/feed')return terminar(403);
      const cab:Record<string,string>={};
      for(const k of ['content-type','range','authorization'])if(typeof req.headers[k]==='string')cab[k]=req.headers[k];
      const r=await api.app.inject({method:req.method as any,url:path.slice(4)+url.search,headers:cab,payload:bytes?payload:undefined});
      for(const k of ['content-type','content-range','accept-ranges'])if(r.headers[k])res.setHeader(k,String(r.headers[k]));
      res.writeHead(r.statusCode);res.end(r.rawPayload);return;
    }
    const ext=extname(path);
    const raiz=req.headers.cookie?.split('; ').includes('appDemo=entregador')?motoboy:web;
    const arquivo=resolve(raiz,ext?'.'+decodeURIComponent(path):'index.html');
    if(!arquivo.startsWith(raiz+sep))return terminar(403);
    const tipos:Record<string,string>={'.js':'text/javascript','.html':'text/html;charset=utf-8','.ttf':'font/ttf','.ico':'image/x-icon','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.wav':'audio/wav'};
    const arquivoDados=await readFile(arquivo).catch(()=>null);
    if(!arquivoDados)return terminar(404);
    res.setHeader('content-type',tipos[ext||'.html']??'application/octet-stream');res.end(arquivoDados);
  }
  const srv=createServer((q,r)=>atender(q,r).catch(()=>{if(!r.headersSent)r.writeHead(500);r.end('Erro no ambiente local.');}));
  srv.on('error',()=>{console.error('Não foi possível abrir a porta local.');process.exit(1);});
  srv.listen(porta,host,()=>console.log(origem+'/apresentar  •  Somente neste computador. Ctrl+C encerra a sessão.'));
  const timer=setInterval(()=>void Promise.all([rotinaReservas({...api,log:api.app.log}),rotinaRewards(api.banco),rotinaBuscaVisual(api.banco)])
    .catch(()=>console.warn('Verifique a manutenção do ambiente local.')),60000);
  function parar(){clearInterval(timer);srv.close(()=>void api.fechar().finally(()=>process.exit(0)));srv.closeAllConnections();}
  process.once('SIGINT',parar);process.once('SIGTERM',parar);
  setTimeout(parar,process.argv.includes('--curta')?600000:3600000).unref();
}
executar().catch((e:Error)=>{console.error('Demonstração interrompida.',e.message?.startsWith('Fixture ')?e.message:e.name);process.exit(1);});
