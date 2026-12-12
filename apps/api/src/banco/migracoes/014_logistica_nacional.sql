-- Cadastro de embalagem, autorização logística por loja e histórico de cotações.
-- CEP de origem já existe em lojas.endereco; pedidos mantêm o endereço de destino cifrado.
alter table lojas
  add column if not exists ufs_atendidas text[] not null default '{}',
  add column if not exists prazo_preparacao_dias integer not null default 1 check (prazo_preparacao_dias between 0 and 30),
  add column if not exists melhor_envio_conectado boolean not null default false,
  add column if not exists entrega_propria_habilitada boolean not null default false;

alter table produtos
  add column if not exists peso_gramas integer check (peso_gramas is null or peso_gramas between 1 and 100000),
  add column if not exists embalagem_altura_cm numeric(7,2) check (embalagem_altura_cm is null or embalagem_altura_cm between 0.1 and 300),
  add column if not exists embalagem_largura_cm numeric(7,2) check (embalagem_largura_cm is null or embalagem_largura_cm between 0.1 and 300),
  add column if not exists embalagem_comprimento_cm numeric(7,2) check (embalagem_comprimento_cm is null or embalagem_comprimento_cm between 0.1 and 300);

create table if not exists integracoes_logistica (
  loja_id uuid primary key references lojas(id) on delete cascade,
  provedor text not null check (provedor in ('MELHOR_ENVIO')),
  access_token_cifrado text not null,
  refresh_token_cifrado text not null,
  access_token_expira_em timestamptz not null,
  vinculada_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists estados_oauth_logistica (
  estado_hash text primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  expira_em timestamptz not null,
  criado_em timestamptz not null default now()
);
create index if not exists estados_oauth_logistica_expira on estados_oauth_logistica (expira_em);

create table if not exists cotacoes_frete (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid references usuarios(id) on delete set null,
  cep_destino_hash text not null,
  itens_hash text not null,
  opcoes jsonb not null,
  expira_em timestamptz not null,
  pedido_id uuid unique references pedidos(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists cotacoes_frete_expira on cotacoes_frete (expira_em);

alter table pedidos
  add column if not exists cotacao_frete_id uuid references cotacoes_frete(id),
  add column if not exists frete_provedor text,
  add column if not exists frete_servico jsonb;

create table if not exists envios (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id),
  provedor text not null,
  provedor_envio_id text not null,
  etiqueta_url text,
  rastreio_codigo text,
  rastreio_url text,
  transportadora text,
  modalidade text,
  status text not null default 'AGUARDANDO_POSTAGEM',
  previsao_entrega timestamptz,
  ultima_atualizacao timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (provedor, provedor_envio_id)
);
create index if not exists envios_pedido on envios (pedido_id);
create index if not exists envios_loja_status on envios (loja_id, status, criado_em desc);

create table if not exists eventos_envio (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references envios(id) on delete cascade,
  chave_evento text not null,
  status text not null,
  descricao text not null,
  local text,
  ocorrido_em timestamptz,
  recebido_em timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  unique (envio_id, chave_evento)
);
create index if not exists eventos_envio_historico on eventos_envio (envio_id, ocorrido_em, recebido_em);

create table if not exists notificacoes_melhor_envio (
  chave text primary key,
  recebida_em timestamptz not null default now(),
  processada_em timestamptz,
  resultado text
);
