import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { admin, cliente, lojaAberta, subirApi } from './ajuda';
import { creditarEntrega, excluirRewards, rotinaRewards, validarBeneficio } from '../src/servicos/rewards';

test('Rewards • entrega, indicação, fraude, exclusividade, reversões e expiração', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const adm = await admin(api);
  const { tokenLoja, lojaId, produtoId } = await lojaAberta(api, adm);
  await banco.query('update lojas set retirada_habilitada=true where id=$1', [lojaId]);
  const conta = async (n: number) => (await chamar('POST','/contas/cliente',undefined,cliente(n))).json;
  const quemIndicou = await conta(831);
  const { token, usuario } = await conta(832);
  const ler = async (sessao = token) => {
    const r = await chamar('GET','/rewards',sessao);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json;
  };
  const configurar = async (recurso: string, dados: object) => {
    const r = await chamar('PUT', '/admin/rewards/'+recurso, adm, dados);
    assert.equal(r.status,200,JSON.stringify(r.json));
    return r.json;
  };
  const comprar = (cupom?: string) => chamar('POST','/pedidos',token,{
    lojaId, pagamento:'PIX', tipoEntrega:'RETIRADA', itens:[{produtoId,quantidade:1}], cupom, pontos:999999, descontoCentavos:50000,
  });
  async function entregar(id: string) {
    assert.equal((await chamar('POST',`/dev/pagar/${id}`,token)).status,200);
    for (const para of ['ACEITO','EM_PREPARO','PRONTO']) {
      assert.equal((await chamar('POST',`/minha-loja/pedidos/${id}/status`,tokenLoja,{para})).status,200);
    }
    const r = await chamar('POST',`/pedidos/${id}/confirmar-retirada`,token);
    assert.equal(r.status,200,JSON.stringify(r.json));
  }
  const regras = { nome:'Compra elegível',tipo:'COMPRA',pontos:100,minimoCentavos:0,limiteCliente:3,limiteTotal:10,diasLiberacao:0,diasValidade:20,diasDuracao:30 };
  const codigo = 'PRIVADO';
  await t.test('autorização, configuração, limites e proteção contra autoindicação', async () => {
    assert.equal((await chamar('GET','/rewards')).status,401);
    assert.equal((await chamar('GET','/admin/rewards',tokenLoja)).status,403);
    assert.equal((await chamar('PUT','/admin/rewards/campanhas',token,regras)).status,403);
    assert.equal((await chamar('PUT','/admin/rewards/campanhas',adm,{...regras,pontos:-1})).status,400);
    assert.equal((await chamar('PUT','/admin/rewards/niveis',adm,{ordem:3,minimo:50,multiplicadorBps:10000})).status,400);
    assert.equal((await chamar('POST','/rewards/indicacao',token,{codigo:(await ler()).codigo})).status,409);
    const convite = {codigo:(await ler(quemIndicou.token)).codigo};
    assert.equal((await chamar('POST','/rewards/indicacao',token,convite)).status,200);
    assert.equal((await chamar('POST','/rewards/indicacao',token,convite)).status,409);
    await configurar('lojas',{lojaId,ativa:true});
    await configurar('niveis',{ordem:2,minimo:100,multiplicadorBps:15000});
    await configurar('campanhas',regras);
    await configurar('campanhas',{...regras,tipo:'INDICACAO',pontos:20});
    await configurar('campanhas',{...regras,tipo:'PRIMEIRA',pontos:10,diasLiberacao:2});
    const c = await chamar('POST','/minha-loja/cupons',tokenLoja,{codigo,tipo:'PERCENTUAL',valor:10});
    await configurar('beneficios',{cupomId:c.json.id,nivel:2,ativo:true});
    const loja = (await chamar('GET','/lojas/'+lojaId,token)).json;
    assert.deepEqual(loja.cupons,[]);
    assert.equal((await comprar(codigo)).status,409);
    assert.equal((await chamar('POST',`/lojas/${lojaId}/cupons/validar`,token,{codigo,subtotalCentavos:3990})).status,409);
  });

  let id: string;
  await t.test('só entrega paga pontua, convite premia o indicador, reprocessamento é idempotente', async () => {
    const p = await comprar();
    assert.equal(p.status,201,JSON.stringify(p.json));
    id = p.json.id;
    await banco.transacao(tx=>creditarEntrega(tx,id));
    assert.equal((await ler()).disponivel,0);
    await entregar(id);
    await Promise.all([1,2].map(()=>banco.transacao(tx=>creditarEntrega(tx,id))));
    const r = await ler();
    assert.equal(r.disponivel,100);
    assert.equal(r.pendente,10);
    assert.equal(r.movimentos.length,2);
    assert.equal(r.beneficios[0].codigo,codigo);
    assert.equal((await ler(quemIndicou.token)).disponivel,20);
    const [cupom] = await banco.query('select * from cupons where codigo=$1',[codigo]);
    await assert.rejects(validarBeneficio(banco,cupom,usuario.id,false),/indisponível/);
    await banco.query(`update rewards_movimentos set libera_em=now()-interval '1 minute' where status='PENDENTE'`);
    await rotinaRewards(banco);
    assert.equal((await ler()).disponivel,110);
  });
  await t.test('resgate usa preço do servidor, limite por usuário, multiplicador e meta', async () => {
    await configurar('campanhas',{...regras,tipo:'META',pontos:20,meta:2,lojaId});
    const p = await comprar(codigo);
    assert.equal(p.status,201,JSON.stringify(p.json));
    const [uso] = await banco.query('select desconto_centavos,rewards_nivel from usos_cupom where pedido_id=$1',[p.json.id]);
    assert.equal(uso.desconto_centavos,399);
    assert.equal(uso.rewards_nivel,2);
    assert.equal((await comprar(codigo)).status,409);
    await entregar(p.json.id);
    assert.equal((await ler()).disponivel,290);
    const painel = (await chamar('GET','/admin/rewards',adm)).json;
    assert.equal(Number(painel.resultados.descontos),399);
    assert.ok(painel.auditoria.length);
  });
  await t.test('devolução suspende, reverte pontos de ambas as contas e não duplica', async () => {
    const s = await chamar('POST',`/pedidos/${id}/pos-venda`,token,{tipo:'DEVOLUCAO',motivo:'Tamanho incorreto'});
    assert.equal(s.status,201);
    assert.equal((await ler()).disponivel,180);
    assert.equal((await ler()).pendente,110);
    assert.equal((await chamar('PATCH',`/minha-loja/pos-venda/${s.json.id}`,tokenLoja,{status:'CONCLUIDA'})).status,200);
    await banco.transacao(tx=>creditarEntrega(tx,id));
    await rotinaRewards(banco);
    assert.equal((await ler()).pendente,0);
    assert.equal((await ler(quemIndicou.token)).disponivel,0);
    assert.equal((await banco.query(`select 1 from rewards_movimentos where tipo='REVERSAO'`)).length,3);
  });
  await t.test('estorno parcial suspende e integral reverte apenas uma vez com webhook repetido', async () => {
    const p = await comprar();
    await entregar(p.json.id);
    const c = api.mp.cobrancaDoPedido(p.json.id)!;
    const aviso = (acao: string) => chamar('POST',`/webhooks/mercadopago?data.id=${c.id}&type=order`, undefined,
      {type:'order',action:acao,date_created:acao,data:{id:c.id}},
      {'x-request-id':acao,'x-signature':gerarXSignature(c.id,acao,api.config.mpWebhookSecret)});
    c.statusOriginal = 'processed/partially_refunded';
    assert.equal((await aviso('order.processed')).status,200);
    assert.equal((await ler()).pendente,150);
    api.mp.mudarStatus(c.id,'refunded');
    assert.equal((await aviso('order.refunded')).json.resultado,'processada');
    assert.equal((await aviso('order.refunded')).json.resultado,'duplicada');
    assert.equal((await ler()).pendente,0);
    assert.equal((await ler()).disponivel,180);
    assert.equal((await banco.query(`select 1 from rewards_movimentos where tipo='REVERSAO' and pedido_id=$1`,[p.json.id])).length,1);
  });
  await t.test('expiração e encerramento da conta preservam auditoria e removem convite', async () => {
    await banco.query(`update rewards_movimentos set libera_em=now()-interval '2 days',expira_em=now()-interval '1 day' where status='LIBERADO'`);
    await rotinaRewards(banco);
    await rotinaRewards(banco);
    assert.equal((await ler()).disponivel,0);
    assert.equal((await banco.query(`select 1 from rewards_movimentos where tipo='EXPIRACAO'`)).length,2);
    await banco.transacao(tx=>excluirRewards(tx,usuario.id));
    assert.equal((await banco.query('select 1 from rewards_contas where cliente_id=$1',[usuario.id])).length,0);
    assert.equal(api.config.recursos.cashback,false);
  });
});
