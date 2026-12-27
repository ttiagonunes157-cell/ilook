-- Sistemas operacionais do piloto V5 (seções 19.1 e 19.2):
-- 01 Central de emergência operacional
-- 02 SLA de resposta da loja
-- 03 Baixa de balcão (estoque inteligente balcão x app)
-- 05 Painel exclusivo do fundador (despesas operacionais)

create table if not exists alertas_operacionais (
  id uuid primary key default gen_random_uuid(),
  chave_ocorrencia text not null unique,
  tipo text not null check (tipo in ('PEDIDO_SEM_RESPOSTA','ESTORNO_FALHO','ENTREGA_PARADA','CONTESTACAO','DIVERGENCIA_FINANCEIRA','CONFLITO_ESTOQUE')),
  urgencia text not null check (urgencia in ('CRITICA','ALTA','MEDIA')),
  status text not null default 'ABERTO' check (status in ('ABERTO','EM_ATENDIMENTO','RESOLVIDO')),
  pedido_id uuid references pedidos(id) on delete set null,
  loja_id uuid references lojas(id) on delete set null,
  titulo text not null,
  resumo text not null,
  proxima_acao text not null,
  responsavel_id uuid references usuarios(id) on delete set null,
  assumido_em timestamptz,
  resolvido_por uuid references usuarios(id) on delete set null,
  resolvido_em timestamptz,
  motivo_resolucao text,
  versao integer not null default 1,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists alertas_op_status_urgencia on alertas_operacionais (status, urgencia, criado_em asc);

create table if not exists auditoria_alertas_operacionais (
  id bigint generated always as identity primary key,
  alerta_id uuid not null references alertas_operacionais(id) on delete cascade,
  ator_id uuid references usuarios(id) on delete set null,
  acao text not null,
  motivo text,
  resultado text,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_alertas_alerta on auditoria_alertas_operacionais (alerta_id, id);

create table if not exists config_sla_loja (
  id smallint primary key default 1 check (id = 1),
  aviso_minutos integer not null default 2 check (aviso_minutos between 1 and 120),
  meta_aceite_minutos integer not null default 5 check (meta_aceite_minutos between 1 and 180 and meta_aceite_minutos >= aviso_minutos),
  limite_minutos integer not null default 10 check (limite_minutos between 2 and 240 and limite_minutos > aviso_minutos),
  auto_cancelar_vencido boolean not null default false,
  atualizado_por uuid references usuarios(id) on delete set null,
  atualizado_em timestamptz not null default now()
);
insert into config_sla_loja (id) values (1) on conflict do nothing;

alter table pedidos
  add column if not exists sla_aviso_enviado_em timestamptz,
  add column if not exists sla_escalado_em timestamptz,
  add column if not exists cancelamento_motivo text;

alter table lojas
  add column if not exists ultima_sincronizacao_estoque_em timestamptz;

create table if not exists baixas_balcao (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  variacao text,
  quantidade integer not null check (quantidade > 0),
  origem text not null default 'BALCAO' check (origem in ('BALCAO','PAUSA_IMEDIATA','AJUSTE_MANUAL')),
  registrado_por uuid references usuarios(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists baixas_balcao_loja on baixas_balcao (loja_id, criado_em desc);

create table if not exists despesas_operacionais (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid references pedidos(id) on delete set null,
  loja_id uuid references lojas(id) on delete set null,
  categoria text not null check (categoria in ('TARIFA_PROVEDOR','SUBSIDIO_FRETE_PLATAFORMA','DESCONTO_PLATAFORMA','PERDA','MIDIA','INFRAESTRUTURA','SUPORTE','TRIBUTO','OUTROS')),
  tipo text not null check (tipo in ('VARIAVEL','FIXA')),
  valor_centavos integer not null check (valor_centavos > 0),
  descricao text not null default '' check (char_length(descricao) <= 500),
  competencia date not null default current_date,
  registrado_por uuid references usuarios(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists despesas_op_competencia on despesas_operacionais (competencia, tipo, categoria);
