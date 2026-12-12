-- Ganhos dos entregadores entram na mesma fila de repasse automático por Pix (Mercado Pago Payouts) das lojas.
alter table ganhos_entregador add column if not exists atualizado_em timestamptz not null default now();
alter table ganhos_entregador add column if not exists mp_idempotencia_key text;
alter table ganhos_entregador add column if not exists mp_payout_id text;
alter table ganhos_entregador add column if not exists mp_transacao_id text;
alter table ganhos_entregador add column if not exists enviado_em timestamptz;
alter table ganhos_entregador add column if not exists tentar_depois timestamptz not null default now();
alter table ganhos_entregador add column if not exists tentativas integer not null default 0;
alter table ganhos_entregador add column if not exists erro text;
alter table ganhos_entregador drop constraint if exists ganhos_entregador_status_check;
alter table ganhos_entregador add constraint ganhos_entregador_status_check
  check (status in ('A_PAGAR', 'ENVIANDO', 'ENVIADO', 'BLOQUEADO', 'PAGO', 'FALHOU', 'CANCELADO'));
create index if not exists ganhos_entregador_fila on ganhos_entregador (status, tentar_depois, previsto_para);
