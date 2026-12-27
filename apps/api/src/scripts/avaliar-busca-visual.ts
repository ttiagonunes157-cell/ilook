/**
 * Homologação local sem banco, rede, credenciais ou fotos pessoais. A entrada
 * são os dois arquivos t10k oficiais do Fashion-MNIST em um diretório externo.
 * Consulte docs/homologacao-busca-visual.md.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { strict as assert } from 'node:assert';
import sharp from 'sharp';
import { afinidade, extrairVisual, VERSAO_VISUAL } from '../servicos/descritor-visual';
import { LIMIAR_VISUAL } from '../servicos/busca-visual';

const ROTULOS = ['Camiseta / top','Calça','Pulôver','Vestido','Casaco','Sandália','Camisa','Tênis','Bolsa','Bota curta'];
const CATALOGO = 200, CALIBRACAO = 40, AVALIACAO = 100;
const TOTAL = 10_000, LADO = 28;
type Exemplo = { classe:number; bytes:Buffer; indice:number };
type Item = { classe:number; vetor:Buffer; indice:number };

async function ler(dir:string,nome:string,sha:string,tamanho:number) {
  const dados = await readFile(join(dir,nome));
  assert.equal(createHash('sha256').update(dados).digest('hex'),sha, 'Checksum divergente em '+nome);
  const conteudo = gunzipSync(dados,{maxOutputLength:tamanho});
  assert.equal(conteudo.length,tamanho);
  return conteudo;
}

async function separar(dir:string, calibracao:boolean) {
  const imagens = await ler(dir,'t10k-images-idx3-ubyte.gz','346e55b948d973a97e58d2351dde16a484bd415d4595297633bb08f03db6a073',16+LADO*LADO*TOTAL);
  const classes = await ler(dir,'t10k-labels-idx1-ubyte.gz','67da17c76eaffca5446c3361aaab5c3cd6d1c2608764d35dfb1850b086bf8dd5',8+TOTAL);
  assert.deepEqual([0,4,8,12].map(i=>imagens.readUInt32BE(i)),[2051,TOTAL,LADO,LADO]);
  assert.deepEqual([0,4].map(i=>classes.readUInt32BE(i)),[2049,TOTAL]);
  const catalogo:Exemplo[]=[],consultas:Exemplo[]=[];
  const encontrados = ROTULOS.map(()=>0), hashes = new Set<string>();
  const inicio = CATALOGO + (calibracao ? 0 : CALIBRACAO);
  const quantidade = calibracao ? CALIBRACAO : AVALIACAO;
  for (let indice=0; indice<TOTAL; indice++) {
    const classe = classes[8+indice];
    assert.ok(classe<ROTULOS.length);
    const bytes = imagens.subarray(16+indice*LADO*LADO,16+(indice+1)*LADO*LADO);
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (hashes.has(hash)) continue;
    hashes.add(hash);
    const ordem = encontrados[classe]++;
    if (ordem<CATALOGO) catalogo.push({bytes,classe,indice});
    if (ordem>=inicio && ordem<inicio+quantidade) consultas.push({bytes,classe,indice});
  }
  assert.equal(catalogo.length,CATALOGO*ROTULOS.length);
  assert.equal(consultas.length,quantidade*ROTULOS.length);
  return {catalogo,consultas,duplicadas:TOTAL-hashes.size};
}

const png = (exemplo:Exemplo) => sharp(exemplo.bytes,{raw:{width:LADO,height:LADO,channels:1}}).png().toBuffer();

type Medida = {classe:number; previstos:number[]; ms:number; msExtracao:number; semOutraClasse:boolean};
// Referência fixa anterior à calibração, para conferir os efeitos sobre o
// mesmo catálogo. Não é usada pelo servidor nem para escolher os resultados.
function referencia(a: Uint8Array, b: Uint8Array) {
  const projecao = (inicio:number, fim:number) => {
    let s=0;
    for(let i=inicio;i<fim;i++) s+=a[i]*b[i];
    return Math.min(1,s/65025);
  };
  const prox = (i:number) => 1-Math.abs(a[i]-b[i])/255;
  let forma=0;
  for(let i=28;i<53;i++) forma+=prox(i)/25;
  const direcao=a[63]<5 && b[63]<5 ? 1 : projecao(53,61);
  return 0.52*projecao(0,28)+0.18*forma+0.10*direcao+0.06*prox(61)+0.07*prox(62)+0.07*prox(63);
}

function classificar(indice:Item[], vetor:Buffer, comparar:typeof afinidade, limiar:number) {
  return indice.map(i=>({i,nota:comparar(vetor,i.vetor)}))
    .filter(r=>r.nota>=limiar).sort((a,b)=>b.nota-a.nota || a.i.indice-b.i.indice);
}
function percentil(valores:number[],q:number) {
  const v = [...valores].sort((a,b)=>a-b);
  return Number(v[Math.ceil(q*v.length)-1].toFixed(3));
}

function resumo(rotulo:string, dados:Medida[]) {
  const porcentagem=(f:(v:Medida)=>boolean) => +(100*dados.filter(f).length/dados.length).toFixed(2);
  const erros = ROTULOS.map((nome,i)=>({nome,n:dados.filter(d=>d.classe!==i && d.previstos[0]===i).length}))
    .sort((a,b)=>b.n-a.n)[0];
  return {
    rotulo,n:dados.length,
    top1:porcentagem(d=>d.previstos[0]===d.classe),
    top5:porcentagem(d=>d.previstos.includes(d.classe)),
    semResultado:porcentagem(d=>!d.previstos.length),
    rejeicaoSemClasse:porcentagem(d=>d.semOutraClasse),
    p50:percentil(dados.map(d=>d.ms),0.5), p95:percentil(dados.map(d=>d.ms),0.95),
    extracaoP50:percentil(dados.map(d=>d.msExtracao),0.5),
    confusao:erros.n ? erros.nome+' ('+erros.n+')' : '—',
  };
}

async function avaliar() {
  const [dir,modo] = process.argv.slice(2);
  if (!dir || !['--calibracao','--avaliacao'].includes(modo)) throw new Error('Informe a pasta dos arquivos e --calibracao ou --avaliacao.');
  const {catalogo,consultas,duplicadas} = await separar(dir,modo==='--calibracao');
  const indice:Item[] = [];
  const inicio = performance.now();
  for(const item of catalogo) {
    const {vetor} = await extrairVisual(await png(item));
    indice.push({vetor,classe:item.classe,indice:item.indice});
  }
  const indexacaoMs = Math.round(performance.now()-inicio);
  console.log({modo,versao:VERSAO_VISUAL,limiar:LIMIAR_VISUAL,node:process.version,sharp:sharp.versions.sharp,
    catalogo:indice.length,consultas:consultas.length,duplicadas,indexacaoMs});
  const medidas:Medida[]=[], anteriores:Medida[]=[];
  for(const item of consultas) {
    const entrada = await png(item);
    const t0 = performance.now();
    const {vetor} = await extrairVisual(entrada,true);
    const t1 = performance.now();
    // Loja, preço e distância neutros. O rótulo fica fora do cálculo da afinidade.
    const candidatos = classificar(indice,vetor,afinidade,LIMIAR_VISUAL);
    const previstos = candidatos.slice(0,5).map(r=>r.i.classe);
    const t2 = performance.now();
    medidas.push({classe:item.classe, previstos, ms:t2-t0,msExtracao:t1-t0,
      semOutraClasse:!candidatos.some(r=>r.i.classe!==item.classe)});
    const base = classificar(indice,vetor,referencia,0.73);
    anteriores.push({classe:item.classe,previstos:base.slice(0,5).map(r=>r.i.classe),ms:0,msExtracao:0,
      semOutraClasse:!base.some(r=>r.i.classe!==item.classe)});
  }
  console.table([...ROTULOS.map((nome,i)=>resumo(nome,medidas.filter(d=>d.classe===i))), resumo('Total',medidas)]);
  const {top1,top5,semResultado,rejeicaoSemClasse}=resumo('Referência',anteriores);
  console.log('Referência anterior (mesma amostra)',{top1,top5,semResultado,rejeicaoSemClasse});
}

avaliar().catch(erro=>{console.error(erro.message);process.exitCode=1;});
