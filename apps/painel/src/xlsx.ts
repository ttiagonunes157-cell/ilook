import { unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';

// Leitor restrito à importação de valores. Sem execução de fórmulas, macros ou relacionamentos.
export function lerXlsx(dados: Uint8Array): string {
  const recusar=(msg='Use um XLSX com uma aba visível e valores simples.'): never=>{throw new Error(msg);};
  if(dados.length>2_000_000 || dados[0]!==80 || dados[1]!==75) recusar();
  const nomes=new Set<string>();
  let bytes=0, abas=0;
  const zip=unzipSync(dados,{filter:f=>{
    if(nomes.size>=200 || nomes.has(f.name) || /(?:\.\.|\\|^\/|vbaProject|externalLinks|embeddings)/i.test(f.name)) recusar();
    nomes.add(f.name);
    if(/^xl\/worksheets\/[^/]+\.xml$/i.test(f.name)) abas++;
    if(!['xl/workbook.xml','xl/sharedStrings.xml','xl/worksheets/sheet1.xml'].includes(f.name)) return false;
    bytes+=f.originalSize;
    if(bytes>12_000_000 || ![0,8].includes(f.compression)) recusar('Planilha muito grande. Divida em lotes menores.');
    return true;
  }});
  if(abas!==1 || !zip['xl/workbook.xml'] || !zip['xl/worksheets/sheet1.xml'])recusar();
  let folhas=0, nivel=0, total=0;
  const strings:string[]=[], linhas:string[][]=[];
  function ler(nome:string) {
    const parser=new SaxesParser({xmlns:true});
    let linha:string[]|undefined, indice=-1, tipo='', texto='', lendo=false, dentro=false;
    parser.on('doctype',()=>recusar());
    parser.on('opentag',tag=>{
      if(++nivel>40)recusar();
      const att=(k:string)=>tag.attributes[k]?.value;
      if(tag.local==='sheet' && (++folhas>1 || (att('state') && att('state')!=='visible')))recusar();
      if(['f','mergeCell','externalReference'].includes(tag.local))recusar('Remova fórmulas, referências externas e células mescladas antes de importar.');
      if(tag.local==='row'){
        if(linha || linhas.length>=10001 || ['1','true'].includes(att('hidden')))recusar();
        linha=[];
      }
      if(tag.local==='si'){dentro=true;texto='';}
      if(tag.local==='c'){
        const ref=/^([A-Z]{1,2})[1-9]\d*$/.exec(att('r')??'');
        if(!ref||!linha||dentro) return recusar();
        indice=Array.from(ref[1]).reduce((a,b)=>a*26+b.charCodeAt(0)-64,0)-1;
        if(indice>=64 || linha[indice]!==undefined)recusar();
        tipo=att('t')||'n';
        if(!['s','inlineStr','str','n'].includes(tipo))recusar('Use texto ou números, sem erros de célula.');
        dentro=true; texto='';
      }
      if(dentro && ['t','v'].includes(tag.local)) lendo=true;
    });
    function conteudo(s:string){
      if(!lendo)return;
      total+=s.length;
      texto+=s;
      if(texto.length>8192 || total>2_000_000)recusar();
    }
    parser.on('text',conteudo);parser.on('cdata',conteudo);
    parser.on('closetag',tag=>{
      nivel--;
      if(['t','v'].includes(tag.local))lendo=false;
      if(tag.local==='si'){
        if(strings.length>=65000)recusar();
        strings.push(texto);dentro=false;
      }
      if(tag.local==='c' && linha){
        if(tipo==='s'){
          if(!/^\d+$/.test(texto) || strings[Number(texto)]===undefined)recusar();
          texto=strings[Number(texto)];
          total+=texto.length;
          if(total>2_000_000)recusar();
        }
        if(tipo==='n' && texto && !/^-?\d{1,15}(?:\.\d{1,2}0*)?$/.test(texto))recusar('Use códigos como texto e preços com até duas casas decimais.');
        if(tipo==='n' && texto.includes('.')) texto=Number(texto).toFixed(2);
        linha[indice]=texto;dentro=false;
      }
      if(tag.local==='row' && linha){linhas.push(linha);linha=undefined;}
    });
    parser.write(new TextDecoder('utf-8',{fatal:true}).decode(zip[nome])).close();
  }
  ler('xl/workbook.xml');
  if(folhas!==1)recusar();
  if(zip['xl/sharedStrings.xml'])ler('xl/sharedStrings.xml');
  ler('xl/worksheets/sheet1.xml');
  const saida=linhas.map(l=>l.map(v=>'"'+v.replaceAll('"','""')+'"').join('\t')).join('\n');
  if(saida.length>2_000_000 || !saida.trim())recusar();
  return saida;
}

export function lerCsv(dados:Uint8Array) {
  if(dados.length>2_000_000) throw new Error('O limite é 2 MB.');
  if(dados[0]===255&&dados[1]===254)return new TextDecoder('utf-16le',{fatal:true}).decode(dados);
  if(dados.includes(0)) throw new Error('Use um arquivo CSV, TSV ou XLSX.');
  try{return new TextDecoder('utf-8',{fatal:true}).decode(dados);}
  catch{return new TextDecoder('windows-1252').decode(dados);}
}
