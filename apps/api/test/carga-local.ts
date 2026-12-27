/** Somente app.inject e PGlite em memória. Não aceita URL, cookies ou credenciais. */
import {admin,lojaAberta,subirApi} from './ajuda';
import {converterVideo} from '../src/servicos/video';
import {execFileSync} from 'node:child_process';

async function medir(){
  const api=await subirApi();
  try {
    const {produtoId}=await lojaAberta(api,await admin(api));
    const rotas=['/lojas','/busca?q=Bon%C3%A9','/produtos/'+produtoId,'/feed','/pronto'];
    const chamadas=async(n:number)=>{
      const inicio=performance.now(),cpu=process.cpuUsage(), antes=process.memoryUsage().rss;
      const resultados=await Promise.all(Array.from({length:n},async(_,i)=>{
        const a=performance.now();
        const r=await api.app.inject({method:'GET',url:rotas[i%rotas.length],remoteAddress:'192.0.2.'+(1+i%250)});
        return {ms:performance.now()-a,status:r.statusCode};
      }));
      const tempo=performance.now()-inicio,uso=process.cpuUsage(cpu);
      const lat=resultados.map(r=>r.ms).sort((a,b)=>a-b);
      const erros=resultados.filter(r=>r.status!==200).length;
      const linha={n,erros,ms:Math.round(tempo),p50:Math.round(lat[Math.ceil(n*.50)-1]),p95:Math.round(lat[Math.ceil(n*.95)-1]),
        max:Math.round(lat[n-1]),cpuMs:Math.round((uso.user+uso.system)/1000),rssAntesMiB:Math.round(antes/1048576),rssDepoisMiB:Math.round(process.memoryUsage().rss/1048576)};
      console.log(JSON.stringify(linha));
      if(erros)process.exitCode=1;
      return !erros&&tempo<10000&&linha.rssDepoisMiB<850;
    };
    for(const n of [10,50,100,500])if(!await chamadas(n))break;
    await chamadas(10);
  }finally{await api.fechar();}
  if(process.env.FFMPEG_PATH){
    const original=execFileSync(process.env.FFMPEG_PATH,['-loglevel','error','-f','lavfi','-i','testsrc2=size=540x960:rate=25','-t','10','-c:v','libx264','-threads','1','-preset','veryfast','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{maxBuffer:12e6,windowsHide:true});
    const inicio=performance.now();
    const {filme,capa,duracao}=await converterVideo(original.toString('base64'),1);
    console.log(JSON.stringify({videoSintetico:true,original:original.length,filme:filme.length,capa:capa.length,duracao,tempoMs:Math.round(performance.now()-inicio)}));
  }
}
medir().catch(e=>{console.error('Ensaio interrompido',e.name,e.statusCode);process.exitCode=1});
