import { randomUUID } from 'node:crypto';
import { decifrar, decifrarRecebimento } from '../cofre';
import type { Banco } from '../banco';
import type { Config } from '../config';
import { ErroMercadoPago } from '../mercadopago/cliente';
import { ClientePayoutsHttp, conferirPayout, type TipoChavePixPayout } from '../mercadopago/payouts';

type ContextoRepasse = {
  banco: Banco;
  payouts?: ClientePayoutsHttp | null;
  config: Config;
  log: { info: (o: object, m?: string) => void; warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void };
};

const TIPOS_PAYOUT: Record<string, TipoChavePixPayout> = { EMAIL: 'EMAIL', TELEFONE: 'PHONE', CPF: 'CPF', CNPJ: 'CNPJ', ALEATORIA: 'PIX_CODE' };
const tipoPayout = (tipo: string): TipoChavePixPayout | null => TIPOS_PAYOUT[tipo] ?? null;

/**
 * FILAS DE REPASSE AUTOMÁTICO (Pix pelo Mercado Pago Payouts): lojas e entregadores usam a MESMA lógica.
 * Só sai dinheiro já liberado (entregue), na data prevista, com chave Pix conferida e sem chargeback em aberto.
 * Idempotência por chave guardada, nova tentativa em falha temporária, saldo insuficiente espera 1 hora.
 * Os nomes de tabela e coluna abaixo são fixos no código (nunca vêm de fora).
 */
type Fila = {
  tabela: 'repasses' | 'ganhos_entregador';
  coluna: 'id' | 'pedido_id';
  /** Junta a tabela com quem recebe e filtra quem pode receber agora. */
  juntar: string;
  condicao: string;
  /** Campos com a chave Pix (cifrada) de quem recebe. */
  campos: string;
  chavePix: (linha: Record<string, any>) => { chave?: string; tipoChave?: string };
  referencia: (id: string) => string;
  descricao: string;
};

// Usado na listagem, no momento de assumir a fila e nas baixas manuais.
// O alias x é sempre a linha de repasse ou de ganho da entrega.
export const REPASSE_LIBERADO = `exists (
  select 1 from pedidos pedido where pedido.id=x.pedido_id and not pedido.teste
    and pedido.status='ENTREGUE' and pedido.pago_em is not null
    and not exists (select 1 from contestacoes_mp c where c.pedido_id=pedido.id and c.status in ('ABERTA','LOJA_DESFAVORAVEL'))
    and not exists (select 1 from estornos e where e.pedido_id=pedido.id)
    and not exists (select 1 from rewards_estornos re where re.pedido_id=pedido.id)
)`;

const FILA_LOJAS: Fila = {
  tabela: 'repasses',
  coluna: 'id',
  juntar: 'join lojas l on l.id = x.loja_id',
  condicao: `l.situacao='APROVADA' and l.pix_validado_em is not null and l.recebimento->>'tipo' = 'PIX'
    and not exists (select 1 from saques_loja_repasses slr where slr.repasse_id = x.id and slr.ativo)
    and ${REPASSE_LIBERADO}`,
  campos: 'l.recebimento',
  chavePix: (x) => decifrarRecebimento<{ chave?: string; tipoChave?: string }>(x.recebimento),
  referencia: (id) => id,
  descricao: 'Repasse loja Ilook',
};

const FILA_ENTREGADORES: Fila = {
  tabela: 'ganhos_entregador',
  coluna: 'pedido_id',
  // A chave Pix do entregador é conferida (titular = CPF dele) na aprovação do cadastro.
  juntar: 'join entregadores e on e.id = x.entregador_id',
  condicao: `e.situacao = 'APROVADO' and e.identidade_verificada_em is not null and e.chave_pix_validada_em is not null
    and not exists (select 1 from carteira_entregador_lancamentos c where c.pedido_id=x.pedido_id and c.tipo='CREDITO_ENTREGA')
    and ${REPASSE_LIBERADO}`,
  campos: 'e.chave_pix, e.tipo_chave_pix',
  chavePix: (x) => ({ chave: decifrar(x.chave_pix) as string, tipoChave: x.tipo_chave_pix }),
  referencia: (id) => `entregador_${id}`,
  descricao: 'Entrega Ilook',
};

const FILAS = [FILA_LOJAS, FILA_ENTREGADORES];

/** Roda as duas filas (lojas e entregadores). Sem Payouts configurado, não faz nada (pagamento manual). */
export async function processarFilaRepasses(ctx: ContextoRepasse) {
  if (!ctx.payouts) return;
  for (const fila of FILAS) {
    await atualizarPendentes(ctx, fila);
    // Manter a conciliação dos envios anteriores quando a operação pausar novos Pix.
    if (!ctx.config.repassesAutomaticosHabilitados) continue;
    const ids = await ctx.banco.query<{ id: string }>(
      `select x.${fila.coluna} as id from ${fila.tabela} x ${fila.juntar}
       where x.status = 'A_PAGAR' and x.tentar_depois <= now() and x.previsto_para <= current_date
         and x.valor_centavos >= 100 and ${fila.condicao}
       order by x.previsto_para, x.criado_em limit 25`,
    );
    for (const { id } of ids) await enviar(ctx, fila, id);
  }
}

async function enviar(ctx: ContextoRepasse, fila: Fila, id: string) {
  if (!ctx.payouts) return;
  const claim: (Record<string, any> & { idempotencia: string }) | null = await ctx.banco.transacao(async (tx) => {
    const [x] = await tx.query(
      `select x.*, ${fila.campos} from ${fila.tabela} x ${fila.juntar}
       where x.${fila.coluna} = $1 and x.status = 'A_PAGAR' and x.tentar_depois <= now() and x.previsto_para <= current_date
         and ${fila.condicao}
       for update of x`,
      [id],
    );
    if (!x) return null;
    const idempotencia = x.mp_idempotencia_key ?? randomUUID();
    await tx.query(
      `update ${fila.tabela} set status = 'ENVIANDO', mp_idempotencia_key = $2, tentativas = tentativas + 1,
       atualizado_em = now(), erro = null where ${fila.coluna} = $1`,
      [id, idempotencia],
    );
    return { ...x, idempotencia };
  });
  if (!claim) return;
  const destino = fila.chavePix(claim);
  const tipoChave = tipoPayout(destino.tipoChave ?? '');
  if (!tipoChave || !destino.chave) {
    await ctx.banco.query(`update ${fila.tabela} set status = 'FALHOU', erro = 'Chave Pix inválida ou ausente.' where ${fila.coluna} = $1`, [id]);
    return;
  }
  try {
    const enviado = await ctx.payouts.criarTransferenciaPix({
      repasseId: fila.referencia(id),
      valorCentavos: claim.valor_centavos,
      tipoChave,
      chavePix: destino.chave,
      idempotencia: claim.idempotencia,
      descricao: fila.descricao,
    });
    await ctx.banco.query(
      `update ${fila.tabela} set status = 'ENVIADO', mp_payout_id = $2, mp_transacao_id = $3,
       enviado_em = now(), tentar_depois = now() + interval '2 minutes', erro = null, atualizado_em = now()
       where ${fila.coluna} = $1 and status = 'ENVIANDO'`,
      [id, enviado.payoutId, enviado.transacaoId],
    );
  } catch (erro) {
    const statusHttp = erro instanceof ErroMercadoPago ? erro.status : 0;
    const corpo = erro instanceof ErroMercadoPago ? JSON.stringify(erro.corpo).toLowerCase() : '';
    const saldoInsuficiente = corpo.includes('insufficient_funds') || corpo.includes('insufficient funds');
    const transitorio = statusHttp >= 500 || statusHttp === 0 || saldoInsuficiente;
    await ctx.banco.query(
      `update ${fila.tabela} set status = $2, erro = $3, tentar_depois = now() + $4::interval,
       mp_idempotencia_key = case when $5 then null else mp_idempotencia_key end, atualizado_em = now() where ${fila.coluna} = $1`,
      [id, transitorio ? 'A_PAGAR' : 'FALHOU', String((erro as Error)?.message ?? erro), saldoInsuficiente ? '1 hour' : '5 minutes', saldoInsuficiente],
    );
    ctx.log.error({ erro, fila: fila.tabela, id }, 'falha ao iniciar repasse automático');
  }
}

async function atualizarPendentes(ctx: ContextoRepasse, fila: Fila) {
  if (!ctx.payouts) return;
  const pendentes = await ctx.banco.query<{ id: string; mp_payout_id: string; mp_transacao_id: string }>(
    `select ${fila.coluna} as id, mp_payout_id, mp_transacao_id from ${fila.tabela}
     where status in ('ENVIADO', 'BLOQUEADO') and mp_payout_id is not null and mp_transacao_id is not null
       and tentar_depois <= now() order by enviado_em limit 50`,
  );
  for (const r of pendentes) await consultarEAtualizar(ctx, fila, r.id, r.mp_payout_id, r.mp_transacao_id);
}

async function consultarEAtualizar(ctx: ContextoRepasse, fila: Fila, id: string, payoutId: string, transacaoId: string) {
  if (!ctx.payouts) return;
  const onde = `${fila.coluna} = $1`;
  try {
    const status = await ctx.payouts.obterTransacao(payoutId, transacaoId);
    const [registro] = await ctx.banco.query(
      `select valor_centavos from ${fila.tabela} where ${onde} and mp_payout_id=$2 and mp_transacao_id=$3`,
      [id, payoutId, transacaoId],
    );
    if (!registro) return;
    const sucesso = conferirPayout(status, payoutId, transacaoId, fila.referencia(id), Number(registro.valor_centavos));
    const falhaFinal = ['error', 'rejected', 'canceled'].includes(status.status);
    if (status.status === 'refunded' || status.detalhe === 'partially_refunded') {
      await ctx.banco.query(
        `update ${fila.tabela} set status='BLOQUEADO', erro='Devolução bancária. Conferir antes de novo repasse.',
         tentar_depois=now()+interval '1 day', atualizado_em=now()
         where ${onde} and mp_payout_id=$2 and mp_transacao_id=$3 and status in ('ENVIADO','PAGO','BLOQUEADO')`,
        [id, payoutId, transacaoId],
      );
    } else if (sucesso) {
      await ctx.banco.query(
        `update ${fila.tabela} set status = 'PAGO', pago_em = coalesce(pago_em, now()), comprovante = $2,
         erro = null, atualizado_em = now() where ${onde} and mp_payout_id=$3 and mp_transacao_id=$4
         and (status='ENVIADO' or (status='BLOQUEADO' and pago_em is null))`,
        [id, `${payoutId}/${transacaoId}`, payoutId, transacaoId],
      );
    } else if (falhaFinal && status.detalhe === 'insufficient_funds') {
      await ctx.banco.query(
        `update ${fila.tabela} set status = 'A_PAGAR', mp_payout_id = null, mp_transacao_id = null, mp_idempotencia_key = null,
         erro = 'Saldo Payouts insuficiente; nova tentativa automática em 1 hora.', tentar_depois = now() + interval '1 hour',
         atualizado_em = now() where ${onde} and mp_payout_id=$2 and mp_transacao_id=$3 and status = 'ENVIADO'`,
        [id, payoutId, transacaoId],
      );
    } else if (falhaFinal) {
      await ctx.banco.query(
        `update ${fila.tabela} set status = 'FALHOU', erro = $2, atualizado_em = now() where ${onde}
         and mp_payout_id=$3 and mp_transacao_id=$4 and status in ('ENVIADO', 'BLOQUEADO') and pago_em is null`,
        [id, `${status.status}/${status.detalhe}`, payoutId, transacaoId],
      );
    } else {
      await ctx.banco.query(`update ${fila.tabela} set tentar_depois = now() + interval '2 minutes' where ${onde} and status in ('ENVIADO', 'BLOQUEADO')`, [id]);
    }
  } catch (erro) {
    await ctx.banco.query(
      `update ${fila.tabela} set tentar_depois=now()+interval '5 minutes', erro='Confirmação bancária pendente de conferência.'
       where ${onde} and mp_payout_id=$2 and mp_transacao_id=$3 and status in ('ENVIADO','BLOQUEADO')`,
      [id, payoutId, transacaoId],
    );
    ctx.log.warn({ fila: fila.tabela, id }, 'não foi possível conciliar os dados do repasse');
  }
}

/** Callback público dos Payouts: os IDs são conferidos no banco (lojas e entregadores) e o estado é consultado no MP. */
export async function processarNotificacaoPayout(ctx: ContextoRepasse, payoutId: unknown, transacaoId: unknown) {
  if (!ctx.payouts || typeof payoutId !== 'string' || typeof transacaoId !== 'string') return 'ignorada';
  for (const fila of FILAS) {
    const [r] = await ctx.banco.query<{ id: string }>(
      `select ${fila.coluna} as id from ${fila.tabela} where mp_payout_id = $1 and mp_transacao_id = $2`,
      [payoutId, transacaoId],
    );
    if (r) {
      await consultarEAtualizar(ctx, fila, r.id, payoutId, transacaoId);
      return 'processada';
    }
  }
  return 'ignorada';
}

export async function listarContestacoesAbertas(banco: Banco) {
  return banco.query(
    `select c.mp_caso_id, c.mp_pagamento_id, c.valor_centavos, c.motivo, c.prazo_resposta,
       p.numero, l.nome_fantasia, r.status as repasse_status
     from contestacoes_mp c left join pedidos p on p.id = c.pedido_id
     left join lojas l on l.id = p.loja_id left join repasses r on r.pedido_id = p.id
     where c.status = 'ABERTA' order by c.prazo_resposta nulls last, c.criado_em`,
  );
}
