import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../src/config';
import { lerPlanilhaProdutos, modeloPlanilhaProdutos, prepararImportacao } from '@ilook/shared';
import { cliente, entrar, subirApi, admin, lojaAberta, LOJISTA, cpf } from './ajuda';
import { dadosEntregador, entregadorPronto } from './entregador-fixture';

test('um colaborador não troca silenciosamente de loja ao pedir uma permissão diferente',async t=>{
  const api=await subirApi();
  t.after(api.fechar);
  const donoAdmin=await admin(api);
  const a=await lojaAberta(api,donoAdmin);
  const b=await lojaAberta(api,donoAdmin,{...LOJISTA, documento:'11.222.333/0001-81',
    chavePix:'11.222.333/0001-81',respCpf:cpf(50),respEmail:'outra@loja.com',nomeFantasia:'Loja B'});
  const pessoa=cliente(42);
  const {token}= (await api.chamar('POST','/contas/cliente',undefined,pessoa)).json;
  for (const [loja,permissao] of [[a,'PEDIDOS'],[b,'PRODUTOS']] as const) {
    assert.equal((await api.chamar('POST','/minha-loja/equipe',loja.tokenLoja,{email:pessoa.email,permissao})).status,201);
  }
  assert.equal((await api.chamar('GET','/eu',token)).json.loja.id,a.lojaId);
  assert.equal((await api.chamar('GET','/minha-loja/produtos',token)).status,403);
  assert.equal((await api.chamar('GET','/minha-loja/equipe',token)).status,403);
  assert.equal((await api.chamar('GET','/minha-loja/pedidos',token)).status,200);
});

test('saída global de entregador sem corrida encerra disponibilidade, posição e consentimento operacional',async t=>{
  const api=await subirApi();
  t.after(api.fechar);
  const token=await entregadorPronto(api,await admin(api),4);
  assert.equal((await api.chamar('POST','/sessoes/encerrar-todas',token,{senha:dadosEntregador(4).senha})).status,204);
  const [e]=await api.banco.query('select disponivel,lat,lng,posicao_em from entregadores');
  assert.deepEqual(e,{disponivel:false,lat:null,lng:null,posicao_em:null});
  assert.deepEqual(await api.banco.query('select id from consentimento_localizacao_entregador where encerrado_em is null'),[]);
});

test('produção rejeita configuração sem autenticação TLS do PostgreSQL', () => {
  const conf = { NODE_ENV:'production', DATABASE_URL:'postgres://db.invalid/teste' };
  for (const extra of [
    {DATABASE_SSL_SEM_VERIFICAR:'1'}, {DATABASE_URL:conf.DATABASE_URL+'?sslmode=disable'},
    {DATABASE_URL:conf.DATABASE_URL+'?ssl=false'}, {DATABASE_URL:conf.DATABASE_URL+'?sslmode=no-verify'},
    {DATABASE_URL:conf.DATABASE_URL+'?sslmode=require&sslmode=disable'},
  ]) assert.throws(()=>lerConfig({...conf,...extra}),/TLS/);
});

test('o modelo usado pelo painel importa zero por opção e conserva estoques ao colar preços do Excel',async t=>{
  const api=await subirApi();
  t.after(api.fechar);
  const {tokenLoja,lojaId}=await lojaAberta(api,await admin(api));
  const enviar=(texto:string)=>api.chamar('POST','/minha-loja/produtos/importar',tokenLoja,{produtos:prepararImportacao(lerPlanilhaProdutos(texto))});
  const csv=modeloPlanilhaProdutos();
  assert.equal((await enviar(csv)).json.criar,2);
  assert.equal((await enviar(csv)).json.atualizar,2);
  assert.equal((await enviar('SKU\tNome\tPreço\nCAM-001\tCamiseta básica azul\t59,90')).json.atualizar,1);
  const [p]=await api.banco.query("select * from produtos where loja_id=$1 and codigo='CAM-001'",[lojaId]);
  assert.deepEqual(p.estoque_variacoes,{P:10,M:8,G:0});
  assert.equal(p.preco_centavos,5990);
  const dois=lerPlanilhaProdutos('SKU;Nome;Preço;Tamanho;Estoque\nA;Blusa;25;M;0\nB;Blusa;25;G;8');
  assert.equal(dois.produtos.length,2);
  const esgotado=lerPlanilhaProdutos('SKU;Nome;Preço;Tamanho;Estoque\nA;Blusa;25;M;0\nA;Blusa;25;G;8');
  assert.deepEqual({...esgotado.produtos[0].estoqueVariacoes},{M:0,G:8});
  const repetido=lerPlanilhaProdutos('SKU;Nome;Preço;Tamanho;Estoque\nA;Blusa;25;M;2\nA;Blusa;25;M;8');
  assert.equal(prepararImportacao(repetido).length,0);
  assert.equal(prepararImportacao(lerPlanilhaProdutos('SKU;Nome;Preço;Tamanho;Estoque\nA;Blusa;25;P;-1\nA;Blusa;25;M;8')).length,0);
  const geral='SKU;Nome;Preço;Estoque\nCAM-001;Camiseta básica azul;39,90;9';
  const recusa=await enviar(geral);
  assert.equal(recusa.json.erros.length,1);
  assert.equal(recusa.json.atualizar,0);
});

test('revogação global autenticada encerra sessões e push apenas da própria conta',async t=>{
  const api=await subirApi();
  t.after(api.fechar);
  const {chamar,banco}=api;
  const c=cliente(21);
  const a=(await chamar('POST','/contas/cliente',undefined,c)).json;
  const b=(await entrar(api,c.email,c.senha)).json;
  const outro=(await chamar('POST','/contas/cliente',undefined,cliente(22))).json;
  for(const {usuario} of [a,outro]) await banco.query(
    "insert into aparelhos_push(token,usuario_id,plataforma) values ($1,$2,'android')", ['local-'+usuario.id,usuario.id]);
  const url='/sessoes/encerrar-todas';
  assert.equal((await chamar('POST',url,undefined,{senha:c.senha})).status,401);
  assert.equal((await chamar('POST',url,b.token,{senha:'errada'})).status,403);
  assert.equal((await chamar('GET','/eu',a.token)).status,200);
  assert.equal((await chamar('POST',url,a.token,{senha:c.senha,usuarioId:outro.usuario.id})).status,204);
  for(const x of [a,b])assert.equal((await chamar('GET','/eu',x.token)).status,401);
  assert.equal((await chamar('GET','/eu',outro.token)).status,200);
  assert.deepEqual(await banco.query('select usuario_id from aparelhos_push'),[{usuario_id:outro.usuario.id}]);
  assert.equal((await chamar('POST',url,a.token,{senha:c.senha})).status,401);
  assert.equal((await entrar(api,c.email,c.senha)).status,200);
});

test('sessão residual de conta excluída não autentica',async t=>{
  const api=await subirApi();
  t.after(api.fechar);
  const a=(await api.chamar('POST','/contas/cliente',undefined,cliente(31))).json;
  await api.banco.query('update usuarios set excluido_em=now() where id=$1',[a.usuario.id]);
  assert.equal((await api.chamar('GET','/eu',a.token)).status,401);
});

test('reimportar somente preço não desativa o controle de estoque nem remove a grade',async t=>{
  const api=await subirApi();
  t.after(api.fechar);
  const {tokenLoja,lojaId}=await lojaAberta(api,await admin(api));
  const item={codigo:'TESTE-A',nome:'Camisa',precoCentavos:3500};
  const enviar=(produto:object)=>api.chamar('POST','/minha-loja/produtos/importar',tokenLoja,{produtos:[produto]});
  assert.equal((await enviar({...item,variacoes:['M','G'],estoqueControlado:true,estoqueVariacoes:{M:0,G:3}})).json.criar,1);
  assert.equal((await enviar({...item,precoCentavos:3750})).json.atualizar,1);
  const [p]=await api.banco.query('select * from produtos where loja_id=$1 and codigo=$2',[lojaId,item.codigo]);
  assert.equal(p.estoque_controlado,true);
  assert.deepEqual(p.estoque_variacoes,{M:0,G:3});
  assert.deepEqual(p.variacoes,['M','G']);
  assert.equal(p.preco_centavos,3750);
});
