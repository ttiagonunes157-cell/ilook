// Ensaio manual, exclusivamente cluster novo local. Não aceita DATABASE_URL.
import { mkdtempSync, cpSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import assert from 'node:assert/strict';
import { admin, lojaAberta, subirApi } from './ajuda';
import { conectarPostgres } from '../src/banco';
import { migrar } from '../src/banco/migrar';
import { importarProdutosDaLoja } from '../src/servicos/lojas';

const bin=process.env.PG_BIN_TESTE, raiz=process.env.PG_PASTA_TESTE;
if (!bin || !raiz) throw Error('Informe PG_BIN_TESTE e PG_PASTA_TESTE.');
const pasta=mkdtempSync(join(raiz,'ensaio-'));
const dados=join(pasta,'dados');
const senha=randomBytes(32).toString('hex');
const porta=randomInt(49000,57000);
function executar(programa:string,args:string[],input?:string){
  const r=spawnSync(join(bin!,programa+(process.platform==='win32'?'.exe':'')),args,{input,encoding:'utf8',windowsHide:true,
    stdio: programa==='pg_ctl'?'ignore':'pipe',timeout:60000});
  if(r.status!==0) throw Error(r.error?.message || r.stderr || 'Erro no utilitário PostgreSQL.');
}
const temporario=join(pasta,'inicial.tmp');
writeFileSync(temporario,senha+'\n',{mode:0o600,flag:'wx'});
try {
  executar('initdb',['-D',dados,'-U','ensaio','--locale=C','-E','UTF8','-A','scram-sha-256','--pwfile='+temporario]);
} finally { unlinkSync(temporario); }
function iniciar(dir:string) {
  executar('pg_ctl',['-D',dir,'-l',join(pasta,'pg.log'),'-o','-h 127.0.0.1 -p '+porta,'-w','start']);
  return conectarPostgres('postgresql://ensaio:'+senha+'@127.0.0.1:'+porta+'/postgres');
}
function parar(dir:string){executar('pg_ctl',['-D',dir,'-w','-m','fast','stop']);}
const banco=iniciar(dados);
try {
  const api=await subirApi({banco});
  console.log(await banco.query('select version(),current_setting(\'fsync\') fsync, (select count(*) from migracoes) scripts'));
  const {tokenLoja,lojaId}=await lojaAberta(api,await admin(api));
  for(const n of [10000,50000]){
    for(const fase of ['criar','repetir','atualizar']){
      const inicio=performance.now(), precoCentavos=fase==='atualizar'?7890:7090;
      for(let offset=0;offset<n;offset+=1000){
        const produtos=Array.from({length:1000},(_,i)=>({
          codigo:n+'-'+(offset+i),nome:'Blusa '+(offset+i), precoCentavos,
          ...(fase==='atualizar'?{}:{estoqueControlado:true,estoque:3,descricao:'Algodão'})
        }));
        // 30 requisições por conta na janela. O segundo cenário mede o serviço, sem mudar o limite HTTP.
        const r=n===10000 ? await api.chamar('POST','/minha-loja/produtos/importar',tokenLoja,{produtos}) :
          {status:200,json:await importarProdutosDaLoja(banco,lojaId,{produtos})};
        assert.equal(r.status,200,r.json?.erro);
        assert.equal(r.json.criar,fase==='criar'?1000:0);
        assert.equal(r.json.atualizar,fase==='criar'?0:1000);
        assert.equal(r.json.erros.length,0);
      }
      const ms=Math.round(performance.now()-inicio);
      const [res]=await banco.query(`select count(*)::int n,count(distinct lower(codigo))::int unicos,
       count(*) filter(where estoque_controlado and estoque=3 and preco_centavos=$2 and descricao='Algodão')::int corretos
       from produtos where loja_id=$1 and codigo like $3`,[lojaId,precoCentavos,n+'-%']);
      assert.deepEqual(res,{n,unicos:n,corretos:n});
      console.log(JSON.stringify({fase,...res,ms,rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
    }
    if(n===10000) assert.equal((await api.chamar('POST','/minha-loja/produtos/importar',tokenLoja,{})).status,429);
  }
  await assert.rejects(banco.transacao(async tx=>{
    await tx.query('update produtos set estoque=0 where codigo=$1',['50000-1']);
    throw Error('rollback de ensaio');
  }),/rollback de ensaio/);
  await api.app.close();
} finally {await banco.fechar();parar(dados);}
const copia=join(pasta,'restaurado');
cpSync(dados,copia,{recursive:true,errorOnExist:true,force:false});
const restaurado=iniciar(copia);
try {
  assert.deepEqual(await migrar(restaurado),[]);
  const [s]=await restaurado.query("select count(*)::int n from produtos where codigo is not null and estoque=3 and preco_centavos=7890");
  assert.equal(s.n,60000);
  console.log('Rollback e restauração a frio aprovados. Registros conferidos:',s.n);
} finally {await restaurado.fechar();parar(copia);}
