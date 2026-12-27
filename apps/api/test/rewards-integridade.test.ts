import test from 'node:test';
import assert from 'node:assert/strict';
import { admin, cliente, lojaAberta, subirApi } from './ajuda';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { creditarEntrega, rotinaRewards } from '../src/servicos/rewards';
import type { PagamentoMP } from '../src/mercadopago/cliente';

test('Rewards • integridade de pagamentos, pedidos, disputas e permissões', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { banco, chamar, config, mp } = api;
  const adm = await admin(api);
  const { tokenLoja, lojaId, produtoId } = await lojaAberta(api, adm);
  await banco.query('update lojas set retirada_habilitada=true where id=$1', [lojaId]);
  const conta = async (n: number) => (await chamar('POST','/contas/cliente',undefined,cliente(n))).json;
  const bia = await conta(201);
  const lia = await conta(202);
  const alterar = async (area: string, dados: object) => {
    const r = await chamar('PUT', '/admin/rewards/'+area, adm, dados);
    assert.equal(r.status,200,JSON.stringify(r.json));
    return r.json;
  };
  const campanha = { nome:'Teste de integridade', tipo:'COMPRA', pontos: 10, minimoCentavos:0, limiteCliente:10, limiteTotal:20,
    diasLiberacao:0, diasValidade:15, diasDuracao:30 };
  await alterar('lojas',{lojaId,ativa:true});
  await t.test('duas gravações idênticas de campanha retornam a mesma regra sem duplicar pontos',async()=>{
    const regras = await Promise.all([alterar('campanhas',campanha),alterar('campanhas',campanha)]);
    assert.equal(regras[0].id,regras[1].id);
    assert.equal((await banco.query('select id from rewards_campanhas')).length,1);
  });
  const codigo = 'CUPOMINTEGRIDADE';
  const cupom = await chamar('POST','/minha-loja/cupons',tokenLoja,{codigo,tipo:'FIXO',valor:100});
  await alterar('beneficios',{cupomId:cupom.json.id,nivel:1,ativo:true});
  const comprar = async (token:string, pagamento='PIX', comCupom=false) => {
    const p = await chamar('POST','/pedidos',token,{lojaId, pagamento, tipoEntrega:'RETIRADA',
      itens:[{produtoId,quantidade:1}], cupom:comCupom?codigo:undefined});
    assert.equal(p.status,201,JSON.stringify(p.json));
    const c = mp.cobrancaDoPedido(p.json.id)!;
    assert.ok(c);
    return { id:p.json.id as string, cobranca:c };
  };
  const movimentos = (id:string) => banco.query('select * from rewards_movimentos where pedido_id=$1',[id]);
  const saldo = async (token:string) => (await chamar('GET','/rewards',token)).json;
  const painel = async () => (await chamar('GET','/admin/rewards',adm)).json;
  const repasse = async (id:string) => (await banco.query('select status from repasses where pedido_id=$1',[id]))[0].status;
  const notificar = async (tipo:string, recurso:string, evento:string) => {
    const r = await chamar('POST',`/webhooks/mercadopago?data.id=${recurso}&type=${tipo}`,undefined,
      {id:evento,type:tipo,data:{id:recurso}},
      {'x-request-id':evento,'x-signature':gerarXSignature(recurso,evento,config.mpWebhookSecret)});
    assert.equal(r.status,200,JSON.stringify(r.json));
    return r.json.resultado;
  };
  const evento = (c:PagamentoMP, chave:string) => notificar(c.tipo,c.id,chave);
  const entregar = async (id:string, token:string) => {
    for (const para of ['ACEITO','EM_PREPARO','PRONTO']) {
      const r = await chamar('POST',`/minha-loja/pedidos/${id}/status`,tokenLoja,{para});
      assert.equal(r.status,200,JSON.stringify(r.json));
    }
    const r = await chamar('POST',`/pedidos/${id}/confirmar-retirada`,token);
    assert.equal(r.status,200,JSON.stringify(r.json));
  };
  const caso = async (c:PagamentoMP,id:string,aplicada:boolean|null,chave:string) => {
    mp.obterContestacao = async () => ({id,pagamentoIds:[c.id],status:'teste',coverageApplied:aplicada,valorCentavos:c.valorCentavos,
      motivo:null,prazoResposta:null});
    return notificar('topic_chargebacks_wh',id,chave);
  };

  await t.test('assinatura inválida e divergência de valor ou moeda não geram crédito. Cancelamento anterior ao pagamento libera cupom', async () => {
    const {id,cobranca:c}=await comprar(bia.token,'PIX',true);
    mp.mudarStatus(c.id,'approved');
    const semAssinatura = await chamar('POST',`/webhooks/mercadopago?data.id=${c.id}&type=order`,undefined,{data:{id:c.id}});
    assert.equal(semAssinatura.status,401);
    c.valorCentavos--;
    await evento(c,'valor-incorreto');
    c.valorCentavos++; c.moeda='USD';
    await evento(c,'moeda-incorreta');
    c.moeda='BRL';
    assert.equal((await chamar('GET','/pedidos/'+id,bia.token)).json.status,'AGUARDANDO_PAGAMENTO');
    assert.equal((await chamar('POST',`/pedidos/${id}/cancelar`,bia.token)).status,200);
    mp.mudarStatus(c.id,'approved');
    await evento(c,'pagamento-atrasado');
    assert.equal((await evento(c,'pagamento-atrasado')),'duplicada');
    assert.equal((await banco.query('select * from usos_cupom where pedido_id=$1',[id])).length,0);
    assert.equal((await banco.query('select * from estornos where pedido_id=$1',[id])).length,1);
    assert.equal((await movimentos(id)).length,0);
  });

  await t.test('cancelamento pago, recusa da loja e encerramento sem entrega não pontuam', async () => {
    for (const cancelar of [true,false]) {
      const {id,cobranca:c}=await comprar(bia.token,'PIX',true);
      mp.mudarStatus(c.id,'approved');
      await evento(c,'pagou-'+id);
      const resultado = cancelar
        ? await chamar('POST',`/pedidos/${id}/cancelar`,bia.token)
        : await chamar('POST',`/minha-loja/pedidos/${id}/status`,tokenLoja,{para:'RECUSADO'});
      assert.equal(resultado.status,200);
      await banco.transacao(tx=>creditarEntrega(tx,id));
      assert.equal((await movimentos(id)).length,0);
      assert.equal((await banco.query('select * from estornos where pedido_id=$1',[id])).length,1);
      assert.equal((await banco.query('select * from usos_cupom where pedido_id=$1',[id])).length,0);
    }
  });

  await t.test('cartão confirmado pontua só na entrega. Disputa de outra cobrança não afeta o pedido', async () => {
    const {id,cobranca:c}=await comprar(bia.token,'CARTAO',true);
    mp.mudarStatus(c.id,'approved');
    await evento(c,'cartao-confirmado');
    assert.equal((await movimentos(id)).length,0);
    await entregar(id,bia.token);
    await Promise.all([evento(c,'cartao-repetido-A'),evento(c,'cartao-repetido-B')]);
    assert.equal((await movimentos(id)).length,1);
    assert.equal((await saldo(bia.token)).disponivel,10);
    assert.equal((await saldo(lia.token)).disponivel,0);
    assert.equal((await chamar('GET','/rewards?clienteId='+bia.usuario.id,lia.token)).json.movimentos.length,0);
    const outro = await comprar(lia.token,'CARTAO');
    outro.cobranca.referencia = id;
    mp.mudarStatus(outro.cobranca.id,'charged_back');
    await evento(outro.cobranca,'contestacao-alheia');
    assert.equal((await saldo(bia.token)).disponivel,10);
    assert.equal(await repasse(id),'A_PAGAR');
    assert.equal((await banco.query('select * from contestacoes_mp where pedido_id=$1',[id])).length,0);

    mp.mudarStatus(c.id,'charged_back');
    await evento(c,'contestacao-generica');
    assert.equal((await saldo(bia.token)).pendente,10);
    assert.equal((await painel()).movimentos.find((m:{pedido_id:string})=>m.pedido_id===id).status,'EM_ANALISE');
    assert.equal(await repasse(id),'BLOQUEADO');
    await caso(c,'casoA',true,'favoravel');
    await evento(c,'generica-atrasada');
    assert.equal(await repasse(id),'A_PAGAR');
    assert.equal((await saldo(bia.token)).disponivel,10);
    await caso(c,'casoB',null,'segunda-aberta');
    await caso(c,'casoC',null,'terceira-aberta');
    await caso(c,'casoB',false,'segunda-perdida');
    await caso(c,'casoC',true,'terceira-favoravel');
    assert.equal(await repasse(id),'CANCELADO');
    assert.equal((await saldo(bia.token)).disponivel,0);
    assert.equal((await movimentos(id)).filter(m=>m.tipo==='REVERSAO').length,1);
    assert.equal(Number((await painel()).resultados.descontos),0);
  });

  await t.test('decisão anterior ao aviso genérico conserva o repasse já em processamento e o crédito', async () => {
    const {id,cobranca:c}=await comprar(lia.token);
    mp.mudarStatus(c.id,'approved');
    await evento(c,'pix-ok');
    await entregar(id,lia.token);
    // Apenas estado do registro local. Nenhuma API de envio de dinheiro é chamada.
    await banco.query(`update repasses set status='ENVIADO',mp_payout_id='registro-local' where pedido_id=$1`,[id]);
    await caso(c,'casoD',null,'detalhe-aberto');
    assert.equal(await repasse(id),'BLOQUEADO');
    await caso(c,'casoD',true,'detalhe-encerrado');
    mp.mudarStatus(c.id,'charged_back');
    await evento(c,'atrasado');
    assert.equal(await repasse(id),'ENVIADO');
    assert.equal((await saldo(lia.token)).disponivel,10);
    const respostas = await Promise.all([1,2].map(()=>chamar('POST',`/pedidos/${id}/pos-venda`,lia.token,{tipo:'DEVOLUCAO',motivo:'Tamanho diferente'})));
    assert.deepEqual(respostas.map(r=>r.status).sort(),[201,409]);
    assert.equal((await saldo(lia.token)).pendente,10);
    const solicitacao = respostas.find(r=>r.status===201)!.json.id;
    assert.equal((await chamar('PATCH','/minha-loja/pos-venda/'+solicitacao,tokenLoja,{status:'REJEITADA'})).status,200);
    assert.equal((await saldo(lia.token)).disponivel,10);
  });

  await t.test('campanha e cupom ficam isolados de lojas fictícias e recusam uso fora da conta',async()=>{
    const beneficios = '/rewards/beneficios/'+lojaId;
    assert.equal((await chamar('GET',beneficios)).status,401);
    assert.equal((await chamar('GET',beneficios,lia.token)).json.length,1);
    await banco.query('update lojas set ficticia=true where id=$1',[lojaId]);
    assert.equal((await chamar('GET',beneficios,lia.token)).json.length,0);
    assert.equal((await saldo(lia.token)).lojas.some((l:{id:string})=>l.id===lojaId),false);
    assert.equal((await chamar('POST',`/lojas/${lojaId}/cupons/validar`,lia.token,{codigo,subtotalCentavos:3990})).status,409);
    await banco.query('update lojas set ficticia=false where id=$1',[lojaId]);
    await alterar('lojas',{lojaId,ativa:false});
    assert.equal((await chamar('GET',beneficios,lia.token)).json.length,0);
    assert.equal((await chamar('POST',`/lojas/${lojaId}/cupons/validar`,lia.token,{codigo,subtotalCentavos:3990})).status,409);
    await alterar('lojas',{lojaId,ativa:true});
  });

  await t.test('membro não recebe indicação da própria loja. Reenvios não concedem promoções retroativas',async()=>{
    const indicador = await conta(203);
    const convidado = await conta(204);
    const convite = {codigo:(await saldo(indicador.token)).codigo};
    await alterar('campanhas',{...campanha,tipo:'INDICACAO',pontos:30});
    await banco.query("insert into loja_membros(loja_id,usuario_id,permissao) values($1,$2,'PRODUTOS')",[lojaId,indicador.usuario.id]);
    assert.equal((await chamar('POST','/rewards/indicacao',convidado.token,convite)).status,200);
    const {id,cobranca:c}=await comprar(convidado.token);
    mp.mudarStatus(c.id,'approved');
    await evento(c,'compra-do-convite');
    await entregar(id,convidado.token);
    assert.equal((await saldo(indicador.token)).disponivel,0);
    await banco.query('delete from loja_membros where loja_id=$1 and usuario_id=$2',[lojaId,indicador.usuario.id]);
    await banco.transacao(tx=>creditarEntrega(tx,id));
    assert.equal((await saldo(indicador.token)).disponivel,0);
    assert.equal((await saldo(convidado.token)).disponivel,10);
  });

  await rotinaRewards(banco);
  const [duplicado] = await banco.query(`select pedido_id,campanha_id,tipo from rewards_movimentos
    group by pedido_id,campanha_id,tipo having count(*)>1`);
  assert.equal(duplicado,undefined);
  const [semVinculo] = await banco.query(`select m.id from rewards_movimentos m join pedidos p on p.id=m.pedido_id
    where p.teste or p.status<>'ENTREGUE' or p.pago_em is null or p.mp_pagamento_id is null limit 1`);
  assert.equal(semVinculo,undefined);
});
