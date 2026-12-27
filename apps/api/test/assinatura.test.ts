import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { conferirAssinaturasPendentes, suspenderAssinaturasVencidas } from '../src/servicos/assinaturas';
import { CLIENTE, LOJISTA, subirApi } from './ajuda';

type Api = Awaited<ReturnType<typeof subirApi>>;

/** Loja aprovada pelo admin, com pedido teste feito, mas ainda sem mensalidade. */
async function lojaAprovada(api: Api) {
  const { chamar, banco } = api;
  const tokenAdmin = (await chamar('POST', '/contas/cliente', undefined, CLIENTE)).json.token;
  await banco.query(`update usuarios set admin = true where email = $1`, [CLIENTE.email]);
  const loj = await chamar('POST', '/contas/lojista', undefined, LOJISTA);
  const tokenLoja = loj.json.token as string;
  const lojaId = loj.json.usuario.loja.id as string;
  assert.equal((await chamar('POST', '/minha-loja/assinatura', tokenLoja, {})).status, 409, 'antes da aprovação não assina');
  await chamar('POST', `/admin/lojas/${lojaId}/decisao`, tokenAdmin, { aprovar: true });
  await chamar('POST', '/minha-loja/produtos', tokenLoja, { nome: 'Boné', precoCentavos: 3990 });
  const teste = (await chamar('POST', '/minha-loja/pedido-teste', tokenLoja)).json;
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    await chamar('POST', `/minha-loja/pedidos/${teste.id}/status`, tokenLoja, { para });
  }
  return { tokenLoja, lojaId };
}

function avisar(api: Api, tipo: string, id: string, corpo: Record<string, unknown> = {}) {
  const req = `r-${Math.random().toString(36).slice(2)}`;
  return api.chamar('POST', `/webhooks/mercadopago?data.id=${encodeURIComponent(id)}&type=${tipo}`, undefined, { type: tipo, action: 'updated', data: { id }, ...corpo }, {
    'x-request-id': req,
    'x-signature': gerarXSignature(id, req, api.config.mpWebhookSecret),
  });
}

test('mensalidade: checkout → autorização → cobrança aprovada deixa a loja ATIVA e só então ela abre', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);

  const inicio = await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  assert.equal(inicio.status, 200, JSON.stringify(inicio.json));
  assert.equal(inicio.json.status, 'PENDENTE');
  assert.match(inicio.json.checkoutUrl, /assinatura-SUBFICTICIA/);
  assert.equal(inicio.json.mensalidadeCentavos, 7990, 'plano Essencial: R$ 79,90');
  // Abrir de novo devolve o mesmo checkout (não cria outra assinatura no Mercado Pago).
  assert.equal((await chamar('POST', '/minha-loja/assinatura', tokenLoja, {})).json.checkoutUrl, inicio.json.checkoutUrl);
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).status, 409, 'pendente não abre');

  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);
  const { faturaId } = mp.autorizarAssinatura(a.mp_assinatura_id, 'approved');

  // 1º aviso: o lojista autorizou no checkout. Ainda falta a cobrança.
  assert.equal((await avisar(api, 'subscription_preapproval', a.mp_assinatura_id, { id: 9001 })).json.resultado, 'processada');
  assert.equal((await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status, 'AGUARDANDO_PAGAMENTO');
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).status, 409, 'autorizada sem cobrança ainda não abre');

  // 2º aviso: a mensalidade foi cobrada e aprovada.
  assert.equal((await avisar(api, 'subscription_authorized_payment', faturaId, { id: 9002 })).json.resultado, 'processada');
  assert.equal((await avisar(api, 'subscription_authorized_payment', faturaId, { id: 9002 })).json.resultado, 'duplicada', 'reenvio não reprocessa');
  assert.equal((await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status, 'ATIVA');
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).json.aberta, true);
  const [f] = await banco.query('select status, resumido from faturas_assinatura where mp_fatura_id = $1', [faturaId]);
  assert.deepEqual(f, { status: 'approved', resumido: 'approved' });
});

test('mensalidade recusada: tolerância de 7 dias e depois loja pausada', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);
  const { faturaId } = mp.autorizarAssinatura(a.mp_assinatura_id, 'rejected');
  await avisar(api, 'subscription_authorized_payment', faturaId, { id: 9101 });

  const estado = (await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json;
  assert.equal(estado.status, 'EM_TOLERANCIA');
  const dias = (Date.parse(estado.toleranciaAte) - Date.now()) / 86_400_000;
  assert.ok(dias > 6.9 && dias <= 7, `tolerância de 7 dias (deu ${dias.toFixed(2)})`);

  // Passado o prazo, a rotina diária pausa a loja.
  await banco.query(`update lojas set assinatura_grace_ate = now() - interval '1 minute' where id = $1`, [lojaId]);
  await banco.query(`update assinaturas_loja set grace_ate = now() - interval '1 minute' where loja_id = $1`, [lojaId]);
  await suspenderAssinaturasVencidas(banco);
  assert.equal((await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status, 'SUSPENSA');
  assert.equal((await chamar('GET', '/minha-loja', tokenLoja)).json.aberta, false);
});

test('mensalidade: valor diferente do plano não ativa; aviso inventado e assinatura falsa não quebram', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);

  const { faturaId } = mp.autorizarAssinatura(a.mp_assinatura_id, 'approved', 100);
  await avisar(api, 'subscription_authorized_payment', faturaId, { id: 9201 });
  assert.notEqual((await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status, 'ATIVA', 'R$ 1,00 não paga o plano de R$ 79,90');
  const [reg] = await banco.query('select resultado from notificacoes_mp where chave = $1', ['9201']);
  assert.match(reg.resultado, /valor da mensalidade diferente/);

  // Botão "Simular" do painel: id que não existe. Responde 200 e só registra (senão o MP reenviaria para sempre).
  const sim = await avisar(api, 'subscription_preapproval', '2c938084726fca480172750000000000', { id: 9202 });
  assert.equal(sim.status, 200);
  const [regSim] = await banco.query('select resultado from notificacoes_mp where chave = $1', ['9202']);
  assert.match(regSim.resultado, /não existe no Mercado Pago/);

  const falso = await chamar('POST', `/webhooks/mercadopago?data.id=${faturaId}&type=subscription_authorized_payment`, undefined, { type: 'subscription_authorized_payment', data: { id: faturaId } }, {
    'x-request-id': 'r',
    'x-signature': `ts=1,v1=${'0'.repeat(64)}`,
  });
  assert.equal(falso.status, 401);
});

test('mensalidade refeita: avisos atrasados da assinatura antiga (cancelada) não mexem na loja', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  const estado = async () => (await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status;

  await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  const [antiga] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);
  // Autorizada e cobrada no checkout, mas os avisos não chegaram (como no primeiro teste real). O lojista refaz.
  const { faturaId: faturaAntiga } = mp.autorizarAssinatura(antiga.mp_assinatura_id, 'approved');
  assert.equal((await chamar('POST', '/minha-loja/assinatura/cancelar', tokenLoja, {})).status, 204);
  assert.equal(await estado(), 'CANCELADA');

  const nova = await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  assert.equal(nova.json.status, 'PENDENTE');
  const [atual] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1 order by criado_em desc limit 1', [lojaId]);
  assert.notEqual(atual.mp_assinatura_id, antiga.mp_assinatura_id, 'é outra assinatura no Mercado Pago');

  // Avisos atrasados da antiga: ficam registrados, mas a loja continua no estado da nova.
  assert.match((await avisar(api, 'subscription_preapproval', antiga.mp_assinatura_id, { id: 9301 })).json.resultado, /processada/);
  await avisar(api, 'subscription_authorized_payment', faturaAntiga, { id: 9302 });
  assert.equal(await estado(), 'PENDENTE', 'cobrança da assinatura cancelada não ativa a loja');
  const [regAntiga] = await banco.query('select resultado from notificacoes_mp where chave = $1', ['9302']);
  assert.match(regAntiga.resultado, /antiga ou cancelada/);
  assert.equal((await banco.query('select 1 from faturas_assinatura where mp_fatura_id = $1', [faturaAntiga])).length, 1, 'fica guardada para conferir');

  // A nova é autorizada e paga: loja ATIVA.
  const { faturaId } = mp.autorizarAssinatura(atual.mp_assinatura_id, 'approved');
  await avisar(api, 'subscription_preapproval', atual.mp_assinatura_id, { id: 9303 });
  await avisar(api, 'subscription_authorized_payment', faturaId, { id: 9304 });
  assert.equal(await estado(), 'ATIVA');

  // O aviso de cancelamento da antiga chegando por último não derruba a loja.
  await avisar(api, 'subscription_preapproval', antiga.mp_assinatura_id, { id: 9305 });
  assert.equal(await estado(), 'ATIVA');
  assert.equal((await chamar('GET', '/minha-loja', tokenLoja)).json.assinaturaStatus, 'ATIVA');
});

/** Faz a assinatura parecer conferida há 5 minutos (a rotina só confere de 2 em 2 minutos). */
const envelhecer = (api: Api, lojaId: string) =>
  api.banco.query(`update assinaturas_loja set atualizado_em = now() - interval '5 minutes' where loja_id = $1`, [lojaId]);

test('conferência: mensalidade paga sem aviso do Mercado Pago fica ATIVA pela consulta oficial', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const ctx = { banco, mp, config: api.config };
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  const estado = async () => (await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status;

  await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);
  // Autorizou e pagou no checkout, mas nenhum webhook chegou (como no sandbox).
  const { faturaId } = mp.autorizarAssinatura(a.mp_assinatura_id, 'approved');

  assert.equal(await conferirAssinaturasPendentes(ctx), 0, 'acabou de ser criada: espera o intervalo');
  assert.equal(await estado(), 'PENDENTE');

  await envelhecer(api, lojaId);
  assert.equal(await conferirAssinaturasPendentes(ctx), 1);
  assert.equal(await estado(), 'ATIVA', 'a consulta ao Mercado Pago ativou a loja');
  assert.equal((await chamar('PATCH', '/minha-loja', tokenLoja, { aberta: true })).json.aberta, true);
  const [f] = await banco.query('select status from faturas_assinatura where mp_fatura_id = $1', [faturaId]);
  assert.equal(f.status, 'approved');

  await envelhecer(api, lojaId);
  assert.equal(await conferirAssinaturasPendentes(ctx), 0, 'ATIVA e sem cobrança vencida: não pergunta de novo');

  // Se o webhook chegar depois, nada muda (mesma regra, sem duplicar).
  assert.equal((await avisar(api, 'subscription_authorized_payment', faturaId, { id: 9401 })).json.resultado, 'processada');
  assert.equal(await estado(), 'ATIVA');
});

test('conferência: pendente continua pendente; valor errado não ativa; recusa dá tolerância; nova tentativa aprovada ativa', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const ctx = { banco, mp, config: api.config };
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  const estado = async () => (await chamar('GET', '/minha-loja/assinatura', tokenLoja)).json.status;
  await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);

  await envelhecer(api, lojaId);
  await conferirAssinaturasPendentes(ctx);
  assert.equal(await estado(), 'PENDENTE', 'checkout ainda não concluído');

  mp.autorizarAssinatura(a.mp_assinatura_id, 'approved', 100);
  await envelhecer(api, lojaId);
  await conferirAssinaturasPendentes(ctx);
  assert.equal(await estado(), 'AGUARDANDO_PAGAMENTO', 'R$ 1,00 não paga o plano de R$ 79,90');

  mp.autorizarAssinatura(a.mp_assinatura_id, 'rejected');
  await envelhecer(api, lojaId);
  await conferirAssinaturasPendentes(ctx);
  assert.equal(await estado(), 'EM_TOLERANCIA');

  mp.autorizarAssinatura(a.mp_assinatura_id, 'approved');
  await envelhecer(api, lojaId);
  await conferirAssinaturasPendentes(ctx);
  assert.equal(await estado(), 'ATIVA', 'a cobrança mais recente (aprovada) é a que vale');

  await envelhecer(api, lojaId);
  await banco.query(`update assinaturas_loja set proxima_cobranca_em = now() - interval '1 day', atualizado_em = now() - interval '2 hours' where loja_id = $1`, [lojaId]);
  await conferirAssinaturasPendentes(ctx);
  assert.equal(await estado(), 'ATIVA', 'reconferir uma ATIVA não reaplica cobranças antigas recusadas');
});

test('conferência pedida pelo lojista ao voltar do checkout', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  await chamar('POST', '/minha-loja/assinatura', tokenLoja, {});
  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id = $1', [lojaId]);
  mp.autorizarAssinatura(a.mp_assinatura_id, 'approved');

  const logo = await chamar('POST', '/minha-loja/assinatura/conferir', tokenLoja, {});
  assert.equal(logo.status, 200);
  assert.equal(logo.json.status, 'PENDENTE', 'menos de 20 s desde a última conferência: não pergunta de novo');

  await envelhecer(api, lojaId);
  const depois = await chamar('POST', '/minha-loja/assinatura/conferir', tokenLoja, {});
  assert.equal(depois.json.status, 'ATIVA');
  assert.equal((await chamar('POST', '/minha-loja/assinatura/conferir', undefined, {})).status, 401, 'só o lojista logado');
});

test('mensalidade parcial ou contraditória exige comprovação independente do pagamento', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  await chamar('POST','/minha-loja/assinatura',tokenLoja,{});
  const [a] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id=$1',[lojaId]);
  const { faturaId } = mp.autorizarAssinatura(a.mp_assinatura_id,'approved');
  const original = await mp.obterFaturaAssinatura(faturaId);
  const estado = async () => (await chamar('GET','/minha-loja/assinatura',tokenLoja)).json.status;
  let n = 9820;
  for (const parcial of [
    { valorCentavos:null }, { moeda:null }, { moeda:'USD' },
    { resumido:'approved', pagamentoStatus:'rejected' },
    { resumido:'rejected', pagamentoStatus:'approved' },
    { resumido:'approved', pagamentoStatus:'pending' },
    { status:'cancelled' }, { pagamentoStatus:null, pagamentoId:null },
    { id:'outro' },
  ]) {
    mp.obterFaturaAssinatura = async () => ({ ...original, ...parcial });
    assert.equal((await avisar(api,'subscription_authorized_payment',faturaId,{id:n++})).status,200);
    assert.equal(await estado(),'PENDENTE',JSON.stringify(parcial));
  }
  // Consulta do pagamento vinculado à fatura completa apenas campos ausentes.
  mp.obterFaturaAssinatura = async () => ({ ...original, moeda:null, valorCentavos:null });
  const pagamento = { id:original.pagamentoId!, tipo:'payment' as const, status:'approved', statusOriginal:'approved/accredited',
    valorCentavos:7990, moeda:'BRL', referencia:lojaId };
  mp.obterCobranca = async () => ({...pagamento,id:'outro'});
  await avisar(api,'subscription_authorized_payment',faturaId,{id:n++});
  assert.equal(await estado(),'PENDENTE');
  mp.obterCobranca = async (tipo,id) => {
    assert.equal(tipo,'payment');
    assert.equal(id,original.pagamentoId);
    return pagamento;
  };
  await avisar(api,'subscription_authorized_payment',faturaId,{id:n++});
  assert.equal(await estado(),'ATIVA');
});

test('mensalidade ativa respeita pausa, cancelamento e tolerância mesmo com avisos repetidos', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  await chamar('POST','/minha-loja/assinatura',tokenLoja,{});
  const [{mp_assinatura_id:id}] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id=$1',[lojaId]);
  const estados = async (esperado:string) => {
    const [linha] = await banco.query(`select l.assinatura_status, l.aberta, a.status from lojas l
      join assinaturas_loja a on a.loja_id=l.id where a.mp_assinatura_id=$1`,[id]);
    assert.equal(linha.status,esperado);
    assert.equal(linha.assinatura_status,esperado);
    if (['SUSPENSA','CANCELADA'].includes(esperado)) assert.equal(linha.aberta,false);
  };
  const {faturaId} = mp.autorizarAssinatura(id,'approved');
  // Resposta legítima da referência oficial (status da fatura distinto do pagamento).
  const obter = mp.obterFaturaAssinatura.bind(mp);
  mp.obterFaturaAssinatura = async i => ({ ...await obter(i), status:'scheduled', resumido:'pending' });
  await avisar(api,'subscription_authorized_payment',faturaId,{id:9900});
  await estados('ATIVA');
  await chamar('PATCH','/minha-loja',tokenLoja,{aberta:true});
  await mp.alterarStatusAssinatura(id,'paused');
  await avisar(api,'subscription_preapproval',id,{id:9901});
  await estados('SUSPENSA');
  await avisar(api,'subscription_authorized_payment',faturaId,{id:9902});
  await envelhecer(api,lojaId);
  await conferirAssinaturasPendentes(api);
  await estados('SUSPENSA');
  await mp.alterarStatusAssinatura(id,'authorized');
  await avisar(api,'subscription_preapproval',id,{id:9903});
  await estados('AGUARDANDO_PAGAMENTO');
  await avisar(api,'subscription_authorized_payment',faturaId,{id:9904});
  await estados('ATIVA');
  mp.obterFaturaAssinatura = obter;
  const recusada = mp.autorizarAssinatura(id,'rejected');
  await avisar(api,'subscription_authorized_payment',recusada.faturaId,{id:9905});
  await avisar(api,'subscription_preapproval',id,{id:9906});
  await avisar(api,'subscription_authorized_payment',faturaId,{id:9907});
  await estados('EM_TOLERANCIA');
  const nova = mp.autorizarAssinatura(id,'approved');
  await avisar(api,'subscription_authorized_payment',nova.faturaId,{id:9908});
  await estados('ATIVA');
  await mp.alterarStatusAssinatura(id,'cancelled');
  await avisar(api,'subscription_preapproval',id,{id:9909});
  await avisar(api,'subscription_authorized_payment',nova.faturaId,{id:9910});
  await estados('CANCELADA');
});

test('solicitações simultâneas criam um link e uma autorização incerta impede substituição', async t => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco, mp } = api;
  const { tokenLoja, lojaId } = await lojaAprovada(api);
  const iniciar = () => chamar('POST','/minha-loja/assinatura',tokenLoja,{});
  let criacoes = 0;
  const criar = mp.criarAssinatura.bind(mp);
  mp.criarAssinatura = async dados => { criacoes++; return criar(dados); };
  const pedidos = await Promise.all([iniciar(),iniciar(),iniciar()]);
  assert.equal(criacoes,1);
  for (const p of pedidos) {
    assert.equal(p.status,200);
    assert.equal(p.json.checkoutUrl,pedidos[0].json.checkoutUrl);
  }
  const [{mp_assinatura_id:id}] = await banco.query('select mp_assinatura_id from assinaturas_loja where loja_id=$1',[lojaId]);
  const alterar = mp.alterarStatusAssinatura.bind(mp);
  await alterar(id,'paused');
  await avisar(api,'subscription_preapproval',id,{id:9921});
  mp.alterarStatusAssinatura = async () => { throw new Error('timeout simulado'); };
  assert.equal((await iniciar()).status,502);
  assert.equal(criacoes,1);
  assert.equal((await chamar('GET','/minha-loja/assinatura',tokenLoja)).json.status,'SUSPENSA');
  // O provedor cancelou, embora a resposta tenha se perdido.
  mp.alterarStatusAssinatura = async (i,status) => { await alterar(i,status); throw new Error('timeout após execução'); };
  assert.equal((await iniciar()).status,200);
  assert.equal(criacoes,2);
  const linhas = await banco.query('select status from assinaturas_loja where loja_id=$1 order by criado_em',[lojaId]);
  assert.deepEqual(linhas.map(l=>l.status),['CANCELADA','PENDENTE']);
});
