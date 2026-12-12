import { planoPorId, type IdPlano } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import type { Config } from '../config';
import { conflito, ErroHttp, naoEncontrado } from '../erros';
import type { ClienteMercadoPago } from '../mercadopago/cliente';
import { lojaDoUsuario } from './lojas';

type ContextoAssinatura = {
  banco: Banco;
  mp: ClienteMercadoPago;
  config: Config;
  log?: { warn: (o: object, m?: string) => void; info: (o: object, m?: string) => void };
};

/** A assinatura só é criada depois da aprovação e só cobra após o lojista autorizar no checkout. */
export async function iniciarAssinatura(ctx: ContextoAssinatura, usuarioId: string) {
  if (!ctx.mp.ficticio) {
    const faltando = [!ctx.config.mpAccessToken && 'MERCADOPAGO_ACCESS_TOKEN', !ctx.config.mpWebhookSecret && 'MERCADOPAGO_WEBHOOK_SECRET'].filter(Boolean);
    if (faltando.length) throw new ErroHttp(503, `Assinaturas indisponíveis: configure ${faltando.join(' e ')} no ambiente da API.`);
  }
  const loja = await lojaDoUsuario(ctx.banco, usuarioId);
  if (loja.situacao !== 'APROVADA') throw conflito('A assinatura fica disponível depois da aprovação da loja.');
  const plano = planoPorId(loja.plano as IdPlano);
  const [existente] = await ctx.banco.query(
    `select * from assinaturas_loja where loja_id = $1
     and status in ('PENDENTE', 'AGUARDANDO_PAGAMENTO', 'ATIVA', 'EM_TOLERANCIA', 'SUSPENSA')
     order by criado_em desc limit 1`,
    [loja.id],
  );
  if (existente?.status === 'ATIVA') return { status: 'ATIVA', checkoutUrl: null, mensalidadeCentavos: existente.valor_centavos };
  if (existente && ['PENDENTE', 'AGUARDANDO_PAGAMENTO', 'EM_TOLERANCIA'].includes(existente.status) && existente.checkout_url) {
    return { status: existente.status, checkoutUrl: existente.checkout_url, mensalidadeCentavos: existente.valor_centavos };
  }
  if (!ctx.mp.ficticio && !ctx.config.urlRetornoAssinatura) {
    throw new ErroHttp(503, 'Não é possível iniciar uma nova assinatura: configure uma URL_RETORNO_ASSINATURA HTTPS no ambiente da API.');
  }
  if (existente?.mp_assinatura_id && existente.status === 'SUSPENSA') {
    try {
      await ctx.mp.alterarStatusAssinatura(existente.mp_assinatura_id, 'cancelled');
    } catch {
      // O webhook e o próximo checkout reconciliam o estado. Não reutilize a autorização vencida.
    }
    await ctx.banco.query(`update assinaturas_loja set status = 'CANCELADA', atualizado_em = now() where id = $1`, [existente.id]);
  }

  const [u] = await ctx.banco.query('select email from usuarios where id = $1', [usuarioId]);
  if (!u) throw naoEncontrado('Conta da loja não encontrada.');
  const criada = await ctx.mp.criarAssinatura({
    valorCentavos: plano.mensalidadeCentavos,
    plano: plano.nome,
    referencia: loja.id,
    emailPagador: u.email,
    urlRetorno: ctx.config.urlRetornoAssinatura,
  });
  if (!criada.initPoint) throw conflito('O Mercado Pago não devolveu o link para autorizar a assinatura.');
  await ctx.banco.transacao(async (tx) => {
    await tx.query(
      `insert into assinaturas_loja (loja_id, mp_assinatura_id, plano, valor_centavos, status, checkout_url, proxima_cobranca_em)
       values ($1, $2, $3, $4, 'PENDENTE', $5, $6)`,
      [loja.id, criada.id, plano.id, plano.mensalidadeCentavos, criada.initPoint, criada.nextPaymentDate],
    );
    await tx.query(`update lojas set assinatura_status = 'PENDENTE', assinatura_grace_ate = null, aberta = false where id = $1`, [loja.id]);
  });
  return { status: 'PENDENTE', checkoutUrl: criada.initPoint, mensalidadeCentavos: plano.mensalidadeCentavos };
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
  const loja = await lojaDoUsuario(ctx.banco, usuarioId);
  const [a] = await ctx.banco.query(
    `select * from assinaturas_loja where loja_id = $1 and status not in ('CANCELADA') order by criado_em desc limit 1`,
    [loja.id],
  );
  if (!a) return;
  if (a.mp_assinatura_id) await ctx.mp.alterarStatusAssinatura(a.mp_assinatura_id, 'cancelled');
  await ctx.banco.transacao(async (tx) => {
    await tx.query(`update assinaturas_loja set status = 'CANCELADA', atualizado_em = now() where id = $1`, [a.id]);
    await tx.query(`update lojas set assinatura_status = 'CANCELADA', assinatura_grace_ate = null, aberta = false where id = $1`, [loja.id]);
  });
}

/**
 * Só a assinatura mais recente da loja manda no estado da loja. Avisos atrasados de uma assinatura
 * antiga (refeita) ou já cancelada no Ilook ficam registrados, mas não mudam a loja.
 */
async function ehAssinaturaAtual(banco: Banco, local: Linha) {
  if (local.status === 'CANCELADA') return false;
  const [atual] = await banco.query('select id from assinaturas_loja where loja_id = $1 order by criado_em desc limit 1', [local.loja_id]);
  return atual?.id === local.id;
}

export async function processarEventoPreapproval(ctx: ContextoAssinatura, id: string) {
  const mp = await ctx.mp.obterAssinatura(id);
  const [local] = await ctx.banco.query('select id, loja_id, status from assinaturas_loja where mp_assinatura_id = $1', [id]);
  if (!local) return 'assinatura sem vínculo local';
  const status = mp.status === 'authorized' ? 'AGUARDANDO_PAGAMENTO' : mp.status === 'paused' ? 'SUSPENSA' : mp.status === 'cancelled' ? 'CANCELADA' : 'PENDENTE';
  if (!(await ehAssinaturaAtual(ctx.banco, local))) {
    return `assinatura antiga ou cancelada (${mp.status}); loja não alterada`;
  }
  await ctx.banco.transacao(async (tx) => {
    await tx.query(
      `update assinaturas_loja set status = case when status = 'ATIVA' then status else $2 end,
       proxima_cobranca_em = coalesce($3, proxima_cobranca_em), atualizado_em = now() where id = $1`,
      [local.id, status, mp.nextPaymentDate],
    );
    if (status === 'SUSPENSA' || status === 'CANCELADA') {
      await tx.query(`update lojas set assinatura_status = $2, aberta = false where id = $1`, [local.loja_id, status]);
    } else if (status === 'AGUARDANDO_PAGAMENTO') {
      await tx.query(
        `update lojas set assinatura_status = case when assinatura_status = 'ATIVA' then assinatura_status else 'AGUARDANDO_PAGAMENTO' end where id = $1`,
        [local.loja_id],
      );
    }
  });
  return `assinatura ${status.toLowerCase()}`;
}

export async function processarEventoFatura(ctx: ContextoAssinatura, id: string) {
  const fatura = await ctx.mp.obterFaturaAssinatura(id);
  const [local] = await ctx.banco.query('select id, loja_id, status, valor_centavos from assinaturas_loja where mp_assinatura_id = $1', [
    fatura.assinaturaId,
  ]);
  if (!local) return 'fatura sem assinatura local';
  if (!(await ehAssinaturaAtual(ctx.banco, local))) {
    // Guarda a cobrança para conferência (pode precisar de estorno), sem mexer na loja.
    await ctx.banco.query(
      `insert into faturas_assinatura (mp_fatura_id, mp_assinatura_id, mp_pagamento_id, status, resumido)
       values ($1, $2, $3, $4, $5)
       on conflict (mp_fatura_id) do update set mp_pagamento_id = excluded.mp_pagamento_id, status = excluded.status,
         resumido = excluded.resumido, atualizado_em = now()`,
      [fatura.id, fatura.assinaturaId, fatura.pagamentoId, fatura.pagamentoStatus ?? fatura.status, fatura.resumido],
    );
    ctx.log?.warn({ fatura: fatura.id }, 'cobrança de assinatura antiga ou cancelada; loja não alterada');
    return 'cobrança de assinatura antiga ou cancelada; loja não alterada (conferir)';
  }
  // Mesma regra do Pix: só ativa se o valor cobrado for o do plano, em reais.
  if (
    (fatura.valorCentavos != null && fatura.valorCentavos !== local.valor_centavos) ||
    (fatura.moeda != null && fatura.moeda !== 'BRL')
  ) {
    ctx.log?.warn({ fatura: fatura.id }, 'mensalidade com valor ou moeda diferente do plano; loja não ativada');
    return 'valor da mensalidade diferente do plano; conferir';
  }
  const paga = fatura.pagamentoStatus === 'approved' || fatura.resumido === 'approved';
  const falhou = fatura.pagamentoStatus === 'rejected' || fatura.resumido === 'rejected' || fatura.status === 'rejected';
  await ctx.banco.transacao(async (tx) => {
    await tx.query(
      `insert into faturas_assinatura (mp_fatura_id, mp_assinatura_id, mp_pagamento_id, status, resumido)
       values ($1, $2, $3, $4, $5)
       on conflict (mp_fatura_id) do update set mp_pagamento_id = excluded.mp_pagamento_id, status = excluded.status,
         resumido = excluded.resumido, atualizado_em = now()`,
      [fatura.id, fatura.assinaturaId, fatura.pagamentoId, fatura.pagamentoStatus ?? fatura.status, fatura.resumido],
    );
    if (paga) {
      await tx.query(
        `update assinaturas_loja set status = 'ATIVA', grace_ate = null, ultima_fatura_id = $2,
         ultimo_pagamento_id = $3, atualizado_em = now() where id = $1`,
        [local.id, fatura.id, fatura.pagamentoId],
      );
      await tx.query(`update lojas set assinatura_status = 'ATIVA', assinatura_grace_ate = null where id = $1`, [local.loja_id]);
    } else if (falhou) {
      await tx.query(
        `update assinaturas_loja set status = 'EM_TOLERANCIA', grace_ate = coalesce(grace_ate, now() + ($2 * interval '1 day')),
         ultima_fatura_id = $3, ultimo_pagamento_id = $4, atualizado_em = now() where id = $1`,
        [local.id, ctx.config.diasToleranciaAssinatura, fatura.id, fatura.pagamentoId],
      );
      await tx.query(
        `update lojas set assinatura_status = 'EM_TOLERANCIA', assinatura_grace_ate = coalesce(assinatura_grace_ate, now() + ($2 * interval '1 day')) where id = $1`,
        [local.loja_id, ctx.config.diasToleranciaAssinatura],
      );
    } else if (local.status !== 'ATIVA') {
      await tx.query(`update assinaturas_loja set status = 'AGUARDANDO_PAGAMENTO', atualizado_em = now() where id = $1`, [local.id]);
      await tx.query(`update lojas set assinatura_status = 'AGUARDANDO_PAGAMENTO' where id = $1 and assinatura_status <> 'ATIVA'`, [local.loja_id]);
    }
  });
  return paga ? 'mensalidade paga; loja ativa' : falhou ? 'falha registrada; início da tolerância de 7 dias' : `fatura ${fatura.status}`;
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
    const jaPaga = k && (k.status === 'approved' || k.resumido === 'approved');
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
