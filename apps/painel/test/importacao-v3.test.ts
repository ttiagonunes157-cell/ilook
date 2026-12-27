import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { lerCsv,lerXlsx } from '../src/xlsx';
import { lerPlanilhaProdutos,prepararImportacao } from '../../../packages/shared/src/importacao';

function arquivo(extra='',outras:Record<string,Uint8Array>={}){
  const ns='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const linhas=[['Referência','Artigo','R$ venda','Cor','Tamanho','Estoque'],['00032','Camisa &amp; Lenço',39.99,'Azul','P',0],['00032','Camisa &amp; Lenço',39.99,'Azul','G',3]];
  const xml=linhas.map((l,i)=>'<row r="'+(i+1)+'">'+l.map((v,j)=>{
    const ref=String.fromCharCode(65+j)+(i+1);
    if(j===0&&i>0)return '<c r="'+ref+'" t="s"><v>0</v></c>';
    return '<c r="'+ref+'" '+(typeof v==='number'?'t="n"><v>'+v+'</v>':'t="inlineStr"><is><t>'+v+'</t></is>')+'</c>';
  }).join('')+'</row>').join('');
  return zipSync({
    'xl/workbook.xml':strToU8('<workbook '+ns+'><sheets><sheet name="Peças" sheetId="1"/></sheets></workbook>'),
    'xl/sharedStrings.xml':strToU8('<sst '+ns+'><si><t>00032</t></si></sst>'),
    'xl/worksheets/sheet1.xml':strToU8('<worksheet '+ns+'><sheetData>'+xml+extra+'</sheetData></worksheet>'),
    ...outras,
  });
}
test('XLSX • código como texto, mapeamento, preço, cor, tamanho e saldo zero',()=>{
  const texto=lerXlsx(arquivo());
  const produtos=prepararImportacao(lerPlanilhaProdutos(texto,{nome:1,preco:2}));
  assert.equal(produtos.length,1);
  assert.equal(produtos[0].codigo,'00032');
  assert.equal(produtos[0].nome,'Camisa & Lenço');
  assert.equal(produtos[0].precoCentavos,3999);
  assert.deepEqual({...produtos[0].estoqueVariacoes},{'Azul / P':0,'Azul / G':3});
  assert.equal(lerPlanilhaProdutos(texto,{nome:2,preco:2}).produtos.length,0);
});
test('XLSX • recusa fórmula, segunda folha, macro e arquivo inválido',()=>{
  assert.throws(()=>lerXlsx(arquivo('<row><c r="A4"><f>1+2</f><v>3</v></c></row>')));
  for(const nome of ['xl/worksheets/sheet2.xml','xl/vbaProject.bin','xl/externalLinks/link.xml'])
    assert.throws(()=>lerXlsx(arquivo('',{[nome]:strToU8('x')})));
  assert.throws(()=>lerXlsx(strToU8('invalido')));
});
test('CSV • aspas, acentuação, delimitador e linha com vírgula ambígua',()=>{
  const texto=lerCsv(strToU8('Nome;Preço;SKU\n"Peça; azul";49,90;001'));
  assert.equal(lerPlanilhaProdutos(texto).produtos[0].nome,'Peça; azul');
  assert.ok(lerPlanilhaProdutos('Nome,Preço\nPeça,49,90').produtos[0].erro);
  assert.equal(lerPlanilhaProdutos('Nome;Preço\n"Peça;49,90').produtos.length,0);
});
