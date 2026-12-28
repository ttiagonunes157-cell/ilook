import { planoPorId, type IdPlano } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import type { Config } from '../config';
import { conflito, ErroHttp, naoEncontrado } from '../erros';
import { ErroMercadoPago, type FaturaAssinaturaMP, type ClienteMercadoPago } from '../mercadopago/cliente';
import { lojaDoUsuario } from './lojas';

type ContextoAssinatura = {
  banco: Banco;
  mp: ClienteMercadoPago;
  config: Config;
  log?: { warn: (o: object, m?: string) => void; info: (o: object, m?: string) => void };
};

// A trava é por loja e antecede qualquer chamada que possa criar uma autorização
// externa. A restrição única do banco, sozinha, só evitaria a segunda linha local.
async function travarLoja(tx: Banco, usuarioId: string) {
  const loja = await lojaDoUsuario(tx, usuarioId);
  const [atual] = await tx.query('select * from lojas where id=$1 and dono_id=$2 for update', [loja.id, usuarioId]);
  if (!atual) throw naoEncontrado('Loja não encontrada.');
  return atual;
}

async function cancelarAtual(tx: Banco, mp: ClienteMercadoPago, a: Linha) {
  if (a.mp_assinatura_id) {
    const id = a.mp_assinatura_id;
    // Um PUT com resposta perdida pode já ter encerrado a autorização. O GET
    // é a confirmação, inclusive quando o provedor rejeita repetir o PUT.
    try {
      await mp.alterarStatusAssinatura(id, 'cancelled');
    } catch {
      // Reconciliar abaixo. Sem confirmação não substituímos o contrato.
    }
    const falha = new ErroHttp(502, 'Não foi possível confirmar o cancelamento da assinatura anterior. Tente novamente antes de iniciar outra.');
    const atual = await mp.obterAssinatura(id).catch(() => { throw falha; });
    if (atual.id !== id || atual.status !== 'cancelled' ||
      (atual.externalReference != null && atual.externalReference !== a.loja_id)) throw falha;
  }
  await tx.query(`update assinaturas_loja set status='CANCELADA', grace_ate=null, atualizado_em=now() where id=$1`, [a.id]);
  await tx.query(`update lojas set assinatura_status='CANCELADA', assinatura_grace_ate=null, aberta=false where id=$1`, [a.loja_id]);
}

function linkExistente(a?: Linha) {
  if (!a || a.status === 'SUSPENSA') return;
  if (a.status === 'ATIVA') return { status:'ATIVA', checkoutUrl:null, mensalidadeCentavos:a.valor_centavos };
  if (!a.checkout_url) throw conflito('A assinatura em andamento não tem link disponível. Confira a situação antes de continuar.');
  return { status:a.status, checkoutUrl:a.checkout_url, mensalidadeCentavos:a.valor_centavos };
}

const assinaturaVigente = `select * from assinaturas_loja where loja_id=$1 and status<>'CANCELADA' order by criado_em desc limit 1`;

/** A assinatura só é criada depois da aprovação e só cobra após o lojista autorizar no checkout. */
export async function iniciarAssinatura(ctx: ContextoAssinatura, usuarioId: string) {
  if (!ctx.mp.ficticio) {
    const faltando = [!ctx.config.mpAccessToken && 'MERCADOPAGO_ACCESS_TOKEN', !ctx.config.mpWebhookSecret && 'MERCADOPAGO_WEBHOOK_SECRET'].filter(Boolean);
    if (faltando.length) throw new ErroHttp(503, `Assinaturas indisponíveis: configure ${faltando.join(' e ')} no ambiente da API.`);
  }
  // Quando a integração ainda não permite criar links, manter a consulta da
  // autorização já existente sem iniciar uma transação de escrita.
  if (!ctx.mp.ficticio && !ctx.config.urlRetornoAssinatura) {
    const loja = await lojaDoUsuario(ctx.banco,usuarioId);
    if (loja.situacao !== 'APROVADA') throw conflito('A assinatura fica disponível depois da aprovação da loja.');
    const [atual] = await ctx.banco.query(assinaturaVigente,[loja.id]);
    const link = linkExistente(atual);
    if (link) return link;
    throw new ErroHttp(503, 'Não é possível iniciar uma nova assinatura: configure uma URL_RETORNO_ASSINATURA HTTPS no ambiente da API.');
  }
  const resultado = await ctx.banco.transacao(async tx => {
    const loja = await travarLoja(tx, usuarioId);
    if (loja.situacao !== 'APROVADA') throw conflito('A assinatura fica disponível depois da aprovação da loja.');
    const plano = planoPorId(loja.plano as IdPlano);
    const [existente] = await tx.query(assinaturaVigente+' for update', [loja.id]);
    const link = linkExistente(existente);
    if (link) return link;
    const [u] = await tx.query('select email from usuarios where id=$1 and excluido_em is null', [usuarioId]);
    if (!u) throw naoEncontrado('Conta da loja não encontrada.');
    if (existente) await cancelarAtual(tx,ctx.mp,existente);
    let criada;
    try {
      criada = await ctx.mp.criarAssinatura({
        valorCentavos: plano.mensalidadeCentavos, plano: plano.nome, referencia: loja.id,
        emailPagador: u.email, urlRetorno: ctx.config.urlRetornoAssinatura,
      });
      if (!criada.initPoint || !criada.id || criada.id === 'undefined' ||
          (criada.externalReference != null && criada.externalReference !== loja.id)) {
        throw conflito('O Mercado Pago não devolveu um link de assinatura válido para a loja.');
      }
    } catch (erro) {
      // Preserva o cancelamento já confirmado mesmo se o novo checkout falhar.
      return { erro };
    }
    await tx.query(
      `insert into assinaturas_loja (loja_id, mp_assinatura_id, plano, valor_centavos, status, checkout_url, proxima_cobranca_em)
       values ($1, $2, $3, $4, 'PENDENTE', $5, $6)`,
      [loja.id, criada.id, plano.id, plano.mensalidadeCentavos, criada.initPoint, criada.nextPaymentDate],
    );
    await tx.query(`update lojas set assinatura_status='PENDENTE', assinatura_grace_ate=null, aberta=false where id=$1`, [loja.id]);
    return { status:'PENDENTE', checkoutUrl:criada.initPoint, mensalidadeCentavos:plano.mensalidadeCentavos };
  });
  if ('erro' in resultado) throw resultado.erro;
  return resultado;
}

export async function estadoAssinatura(banco: Banco, usuarioId: string) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  const [a] = await banco.query(
    `select status, valor_centavos, grace_ate, proxima_cobranca_em from assinaturas_loja
     where loja_id = $1 order by criado_em desc limit 1`,
    [loja.id],
  );
  return {
    status: loja.assinatura_status,
    mensalidadeCentavos: a?.valor_centavos ?? planoPorId(loja.plano as IdPlano).mensalidadeCentavos,
    toleranciaAte: a?.grace_ate ?? loja.assinatura_grace_ate ?? null,
    proximaCobrancaEm: a?.proxima_cobranca_em ?? null,
  };
}

export async function cancelarAssinatura(ctx: ContextoAssinatura, usuarioId: string) {
  await ctx.banco.transacao(async tx => {
    const loja = await travarLoja(tx,usuarioId);
    const [a] = await tx.query(
      `select * from assinaturas_loja where loja_id=$1 and status<>'CANCELADA' order by criado_em desc limit 1 for update`, [loja.id],
    );
    if (a) await cancelarAtual(tx,ctx.mp,a);
  });
}

// Mesma ordem de travas do checkout. A consulta remota pode ter demorado o
// suficiente para outra sessão cancelar, substituir ou suspender a assinatura.
async function vinculo(tx: Banco, id: string) {
  const [loja] = await tx.query(
    `select l.id from lojas l join assinaturas_loja a on a.loja_id=l.id where a.mp_assinatura_id=$1 for update of l`,[id],
  );
  if (!loja) return;
  const [local] = await tx.query('select * from assinaturas_loja where loja_id=$1 order by criado_em desc limit 1 for update',[loja.id]);
  return { local, atual:local.mp_assinatura_id === id && local.status !== 'CANCELADA' };
}

export async function processarEventoPreapproval(ctx: ContextoAssinatura, id: string) {
  const mp = await ctx.mp.obterAssinatura(id);
  if (mp.id !== id) return 'identificador de assinatura divergente; conferir';
  return ctx.banco.transacao(async tx => {
    const registro = await vinculo(tx,id);
    if (!registro) return 'assinatura sem vínculo local';
    if (!registro.atual) return `assinatura antiga ou cancelada (${mp.status}); loja não alterada`;
    const { local } = registro;
    if (mp.externalReference != null && mp.externalReference !== local.loja_id) return 'referência da assinatura divergente; conferir';

    // A autorização permite cobrar. Sozinha, não quita nem perdoa uma fatura.
    // Uma suspensão por atraso conserva grace_ate até a cobrança ser aprovada.
    let status = local.status;
    if (mp.status === 'cancelled') status = 'CANCELADA';
    else if (mp.status === 'paused') status = 'SUSPENSA';
    else if (mp.status === 'authorized' && (local.status === 'PENDENTE' ||
      (local.status === 'SUSPENSA' && !local.grace_ate))) status = 'AGUARDANDO_PAGAMENTO';

    const interrompida = mp.status === 'paused' || mp.status === 'cancelled';
    await tx.query(
      `update assinaturas_loja set status=$2, proxima_cobranca_em=coalesce($3,proxima_cobranca_em),
       grace_ate=case when $4 then null else grace_ate end, atualizado_em=now() where id=$1`,
      [local.id,status,mp.nextPaymentDate,interrompida],
    );
    await tx.query(
      `update lojas set assinatura_status=$2, aberta=case when $3 then false else aberta end,
       assinatura_grace_ate=case when $3 then null else assinatura_grace_ate end where id=$1`,
      [local.loja_id,status,interrompida],
    );
    return `assinatura ${status.toLowerCase()}`;
  });
}

// O MP distingue o estado da fatura do pagamento. No exemplo oficial,
// "scheduled" e "summarized: pending" coexistem com "payment.status: approved".
// https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/get-authorized-payment/get
async function conferirPagamento(mp: ClienteMercadoPago, f: FaturaAssinaturaMP) {
  const sinais = [f.status,f.resumido,f.pagamentoStatus];
  const contradicao = sinais.includes('approved') && (
    sinais.some(s => s && ['rejected','refunded','charged_back','cancelled','canceled','in_mediation','failed'].includes(s)) ||
    (f.pagamentoStatus != null && f.pagamentoStatus !== 'approved')
  );
  if (contradicao) return 'status contraditórios na mensalidade; conferir';
  if (!sinais.includes('approved')) return;
  if (f.pagamentoStatus === 'approved' && f.valorCentavos != null && f.moeda != null) return;
  if (!f.pagamentoId) return 'mensalidade sem comprovação do pagamento; conferir';

  // Uma fatura parcial só é completada com o pagamento apontado pelo próprio
  // Mercado Pago. Não inferir BRL, o preço do plano ou aprovação de um resumo.
  const p = await mp.obterCobranca('payment', f.pagamentoId).catch(e => {
    if (e instanceof ErroMercadoPago && e.status === 404) return null;
    throw e;
  });
  if (!p || p.id !== f.pagamentoId || p.tipo !== 'payment' || p.status !== 'approved' ||
      !Number.isSafeInteger(p.valorCentavos) || !p.moeda ||
      (f.valorCentavos != null && f.valorCentavos !== p.valorCentavos) || (f.moeda != null && f.moeda !== p.moeda)) {
    return 'mensalidade sem comprovação do pagamento; conferir';
  }
  f.valorCentavos = p.valorCentavos;
  f.moeda = p.moeda;
  f.pagamentoStatus = p.status;
}

export async function processarEventoFatura(ctx: ContextoAssinatura, id: string) {
  const fatura = { ...await ctx.mp.obterFaturaAssinatura(id) };
  if (fatura.id !== id) return 'identificador de fatura divergente; conferir';
  const ressalva = await conferirPagamento(ctx.mp,fatura);
  return ctx.banco.transacao(async tx => {
    const registro = await vinculo(tx,fatura.assinaturaId);
    if (!registro) return 'fatura sem assinatura local';
    const { local } = registro;
    const [anterior] = await tx.query('select mp_assinatura_id,status from faturas_assinatura where mp_fatura_id=$1',[id]);
    if (anterior && anterior.mp_assinatura_id !== fatura.assinaturaId) return 'fatura de outra assinatura; conferir';
    if (registro.atual && ressalva) {
      ctx.log?.warn({ fatura:id },ressalva);
      return ressalva;
    }
    if (registro.atual && (
      (fatura.valorCentavos != null && fatura.valorCentavos !== local.valor_centavos) ||
      (fatura.moeda != null && fatura.moeda !== 'BRL')
    )) {
      ctx.log?.warn({ fatura:id },'mensalidade com valor ou moeda diferente do plano; loja não ativada');
      return 'valor da mensalidade diferente do plano; conferir';
    }
    const paga = fatura.pagamentoStatus === 'approved' && fatura.valorCentavos === local.valor_centavos && fatura.moeda === 'BRL';
    const falhou = fatura.pagamentoStatus === 'rejected' ||
      (fatura.pagamentoStatus == null && (fatura.resumido === 'rejected' || fatura.status === 'rejected'));
    const competencia = new Date().toISOString().slice(0, 7);
    const brutoFatura = fatura.valorCentavos ?? local.valor_centavos;
    const situacaoLiq = paga ? 'APROVADA_A_LIBERAR' : falhou ? 'BLOQUEADA' : 'PENDENTE';
    await tx.query(
      `insert into faturas_assinatura
         (mp_fatura_id, mp_assinatura_id, mp_pagamento_id, status, resumido, loja_id, plano, competencia,
          moeda, bruto_centavos, liquido_centavos, situacao_liquidacao, cobrada_em)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, now())
       on conflict (mp_fatura_id) do update set
         mp_pagamento_id = coalesce(excluded.mp_pagamento_id, faturas_assinatura.mp_pagamento_id),
         status = excluded.status,
         resumido = excluded.resumido,
         loja_id = coalesce(faturas_assinatura.loja_id, excluded.loja_id),
         plano = coalesce(faturas_assinatura.plano, excluded.plano),
         competencia = coalesce(faturas_assinatura.competencia, excluded.competencia),
         bruto_centavos = coalesce(faturas_assinatura.bruto_centavos, excluded.bruto_centavos),
         liquido_centavos = coalesce(faturas_assinatura.liquido_centavos, excluded.liquido_centavos),
         situacao_liquidacao = case
           when faturas_assinatura.situacao_liquidacao in ('LIBERADA','ESTORNADA_PARCIAL','ESTORNADA_TOTAL','CONTESTADA','DIVERGENCIA') then faturas_assinatura.situacao_liquidacao
           else excluded.situacao_liquidacao
         end,
         atualizado_em = now()`,
      [fatura.id, fatura.assinaturaId, fatura.pagamentoId, fatura.pagamentoStatus ?? fatura.status, fatura.resumido,
        local.loja_id, local.plano, competencia, fatura.moeda ?? 'BRL', brutoFatura, situacaoLiq],
    );
    if (!registro.atual) {
      ctx.log?.warn({ fatura:id }, 'cobrança de assinatura antiga ou cancelada; loja não alterada');
      return 'cobrança de assinatura antiga ou cancelada; loja não alterada (conferir)';
    }
    if (local.status === 'SUSPENSA' && !local.grace_ate) return 'assinatura pausada pelo provedor; loja não alterada';
    if (anterior && local.ultima_fatura_id && local.ultima_fatura_id !== id && ['approved','rejected'].includes(anterior.status)) {
      return 'fatura anterior já processada; loja não alterada';
    }
    if (paga) {
      await tx.query(
        `update assinaturas_loja set status = 'ATIVA', grace_ate = null, ultima_fatura_id = $2,
         ultimo_pagamento_id = $3, atualizado_em = now() where id = $1`,
        [local.id, fatura.id, fatura.pagamentoId],
      );
      await tx.query(`update lojas set assinatura_status = 'ATIVA', assinatura_grace_ate = null where id = $1`, [local.loja_id]);
      return 'mensalidade paga; loja ativa';
    }
    if (falhou && local.status !== 'SUSPENSA') {
      await tx.query(
        `update assinaturas_loja set status = 'EM_TOLERANCIA', grace_ate = coalesce(grace_ate, now() + ($2 * interval '1 day')),
         ultima_fatura_id = $3, ultimo_pagamento_id = $4, atualizado_em = now() where id = $1`,
        [local.id, ctx.config.diasToleranciaAssinatura, fatura.id, fatura.pagamentoId],
      );
      await tx.query(
        `update lojas set assinatura_status = 'EM_TOLERANCIA', assinatura_grace_ate = coalesce(assinatura_grace_ate, now() + ($2 * interval '1 day')) where id = $1`,
        [local.loja_id, ctx.config.diasToleranciaAssinatura],
      );
      return `falha registrada; tolerância de ${ctx.config.diasToleranciaAssinatura} dias`;
    }
    if (local.status === 'PENDENTE') {
      await tx.query(`update assinaturas_loja set status='AGUARDANDO_PAGAMENTO', atualizado_em=now() where id=$1`, [local.id]);
      await tx.query(`update lojas set assinatura_status='AGUARDANDO_PAGAMENTO' where id=$1`, [local.loja_id]);
    }
    return `fatura ${fatura.status}`;
  });
}

/**
 * CONFERÊNCIA COM O MERCADO PAGO (além do webhook).
 * O webhook é o caminho principal, mas o Mercado Pago não entrega avisos de assinatura em todos os casos
 * (no modo de teste com conta de usuário de teste, nenhum chega). Por isso o servidor também pergunta ao
 * Mercado Pago, com o token do Ilook, como estão a assinatura e as cobranças dela, e aplica exatamente as
 * mesmas regras do webhook: valor do plano, em reais, só a assinatura atual da loja.
 * Os dados vêm da API oficial do Mercado Pago (nunca do app ou do lojista).
 */
async function conferirUma(ctx: ContextoAssinatura, local: Linha) {
  // Marca a hora antes de perguntar: se o Mercado Pago falhar, não insiste a cada minuto.
  await ctx.banco.query('update assinaturas_loja set atualizado_em = now() where id = $1', [local.id]);
  const resultado = await processarEventoPreapproval(ctx, local.mp_assinatura_id);
  const ids = await ctx.mp.listarFaturasAssinatura(local.mp_assinatura_id);
  const conhecidas = new Map(
    (await ctx.banco.query('select mp_fatura_id, status, resumido from faturas_assinatura where mp_assinatura_id = $1', [local.mp_assinatura_id])).map(
      (f) => [String(f.mp_fatura_id), f],
    ),
  );
  const faturas: string[] = [];
  // Em ordem: as novas primeiro (da mais antiga para a mais recente) e a mais recente sempre por último,
  // para o estado final da loja ser o da cobrança mais recente.
  ids.forEach((id, i) => {
    const ultima = i === ids.length - 1;
    const k = conhecidas.get(id);
    const jaPaga = k?.status === 'approved' && local.ultima_fatura_id === id;
    if (ultima ? !(jaPaga && local.status === 'ATIVA') : !k) faturas.push(id);
  });
  const resultados: string[] = [];
  for (const id of faturas) resultados.push(await processarEventoFatura(ctx, id));
  ctx.log?.info({ assinatura: local.mp_assinatura_id, resultado, faturas: resultados }, 'conferência da mensalidade com o Mercado Pago');
  return { resultado, faturas: resultados };
}

/**
 * Rotina (a cada minuto): confere as mensalidades que ainda não estão em dia, no máximo uma vez a cada
 * `minutosConferenciaAssinatura` por assinatura. Mensalidade ATIVA só é conferida quando a próxima cobrança
 * já venceu (uma vez por hora). Checkout nunca aberto há mais de 3 dias: uma vez por hora.
 */
export async function conferirAssinaturasPendentes(ctx: ContextoAssinatura, limite = 20) {
  const lista = await ctx.banco.query(
    `select a.* from assinaturas_loja a
     where a.mp_assinatura_id is not null and a.status <> 'CANCELADA'
       and a.criado_em = (select max(b.criado_em) from assinaturas_loja b where b.loja_id = a.loja_id)
       and (
         (a.status in ('PENDENTE', 'AGUARDANDO_PAGAMENTO', 'EM_TOLERANCIA', 'SUSPENSA')
           and a.atualizado_em <= now() - ($1 * interval '1 minute')
           and (a.status <> 'PENDENTE' or a.criado_em > now() - interval '3 days' or a.atualizado_em <= now() - interval '1 hour'))
         or (a.status = 'ATIVA' and a.proxima_cobranca_em <= now() and a.atualizado_em <= now() - interval '1 hour')
       )
     order by a.atualizado_em asc limit $2`,
    [ctx.config.minutosConferenciaAssinatura, limite],
  );
  let conferidas = 0;
  for (const local of lista) {
    try {
      await conferirUma(ctx, local);
      conferidas++;
    } catch (erro) {
      ctx.log?.warn({ assinatura: local.mp_assinatura_id, erro: (erro as Error).message }, 'não deu para conferir a mensalidade agora');
    }
  }
  return conferidas;
}

/** O lojista voltou do checkout e pediu para conferir agora (no máximo a cada 20 segundos por loja). */
export async function conferirAssinaturaDaLoja(ctx: ContextoAssinatura, usuarioId: string) {
  const loja = await lojaDoUsuario(ctx.banco, usuarioId);
  const [local] = await ctx.banco.query(
    `select * from assinaturas_loja where loja_id = $1 order by criado_em desc limit 1`,
    [loja.id],
  );
  if (local?.mp_assinatura_id && local.status !== 'CANCELADA') {
    const [recente] = await ctx.banco.query(`select (atualizado_em > now() - interval '20 seconds') as recente from assinaturas_loja where id = $1`, [local.id]);
    if (!recente?.recente) await conferirUma(ctx, local);
  }
  return estadoAssinatura(ctx.banco, usuarioId);
}

export async function suspenderAssinaturasVencidas(banco: Banco) {
  await banco.transacao(async (tx) => {
    await tx.query(
      `update lojas set assinatura_status = 'SUSPENSA', aberta = false
       where assinatura_status = 'EM_TOLERANCIA' and assinatura_grace_ate <= now()`,
    );
    await tx.query(
      `update assinaturas_loja a set status = 'SUSPENSA', atualizado_em = now()
       from lojas l where l.id = a.loja_id and l.assinatura_status = 'SUSPENSA' and a.status = 'EM_TOLERANCIA'
         and a.grace_ate <= now()`,
    );
  });
}
