-- Regras de pagamento, recorrência, repasses Pix e contestações.
alter table lojas add column assinatura_status text not null default 'ATIVA'
  check (assinatura_status in ('PENDENTE', 'AGUARDANDO_PAGAMENTO', 'ATIVA', 'EM_TOLERANCIA', 'SUSPENSA', 'CANCELADA'));
alter table lojas add column assinatura_grace_ate timestamptz;
alter table lojas add column pix_validado_em timestamptz;
update lojas set assinatura_status = 'ATIVA' where situacao = 'APROVADA';
update lojas set assinatura_status = 'PENDENTE' where situacao <> 'APROVADA';
alter table lojas alter column assinatura_status set default 'PENDENTE';

alter table pedidos add column taxa_pagamento_online_bps integer not null default 0 check (taxa_pagamento_online_bps between 0 and 10000);
alter table repasses add column taxa_pagamento_online_centavos integer not null default 0;
alter table repasses add column atualizado_em timestamptz not null default now();
alter table repasses add column mp_idempotencia_key text;
alter table repasses add column mp_payout_id text;
alter table repasses add column mp_transacao_id text;
alter table repasses add column enviado_em timestamptz;
alter table repasses add column tentar_depois timestamptz not null default now();
alter table repasses add column tentativas integer not null default 0;
alter table repasses add column erro text;
alter table repasses drop constraint repasses_status_check;
alter table repasses add constraint repasses_status_check
  check (status in ('A_PAGAR', 'ENVIANDO', 'ENVIADO', 'PAGO', 'BLOQUEADO', 'FALHOU', 'CANCELADO'));
create index repasses_fila on repasses (status, tentar_depois, previsto_para);

create table assinaturas_loja (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  mp_assinatura_id text unique,
  plano text not null check (plano in ('ESSENCIAL', 'PROFISSIONAL')),
  valor_centavos integer not null,
  status text not null check (status in ('PENDENTE', 'AGUARDANDO_PAGAMENTO', 'ATIVA', 'EM_TOLERANCIA', 'SUSPENSA', 'CANCELADA')),
  checkout_url text,
  grace_ate timestamptz,
  ultima_fatura_id text,
  ultimo_pagamento_id text,
  proxima_cobranca_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index assinaturas_ativas_loja on assinaturas_loja (loja_id)
  where status in ('PENDENTE', 'AGUARDANDO_PAGAMENTO', 'ATIVA', 'EM_TOLERANCIA', 'SUSPENSA');
create index assinaturas_grace on assinaturas_loja (status, grace_ate);

create table faturas_assinatura (
  mp_fatura_id text primary key,
  mp_assinatura_id text not null,
  mp_pagamento_id text,
  status text not null,
  resumido text,
  atualizado_em timestamptz not null default now()
);

create table contestacoes_mp (
  id uuid primary key default gen_random_uuid(),
  mp_caso_id text not null unique,
  mp_pagamento_id text not null,
  pedido_id uuid references pedidos(id),
  valor_centavos integer,
  status text not null check (status in ('ABERTA', 'LOJA_FAVORAVEL', 'LOJA_DESFAVORAVEL')),
  coverage_applied boolean,
  motivo text,
  prazo_resposta timestamptz,
  atualizado_em timestamptz not null default now(),
  criado_em timestamptz not null default now()
);
create index contestacoes_pedido on contestacoes_mp (pedido_id, status);
create index contestacoes_pagamento on contestacoes_mp (mp_pagamento_id, status);
