-- Agenda do provador. Lojas e produtos começam fora do programa.
create table reservas_agendas (
  loja_id uuid primary key references lojas(id) on delete cascade,
  regras jsonb not null
);

create table reservas_produtos (
  produto_id uuid primary key references produtos(id) on delete cascade,
  opcoes jsonb not null check (jsonb_typeof(opcoes) = 'array')
);

create table reservas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  cliente_id uuid not null references usuarios(id),
  produto_id uuid references produtos(id) on delete set null,
  produto_nome text not null,
  variacao text,
  tamanho text not null,
  cor text not null,
  inicio timestamptz not null,
  fim timestamptz not null check (fim > inicio),
  estado text not null check (estado in ('AGUARDANDO','CONFIRMADA','PRONTA','PRESENTE',
    'COMPRA_REALIZADA','SEM_COMPRA','CANCELADA','EXPIRADA','NAO_COMPARECEU')),
  ativa boolean generated always as (estado in ('AGUARDANDO','CONFIRMADA','PRONTA','PRESENTE')) stored,
  codigo_cifrado text,
  tentativas smallint not null default 0 check (tentativas between 0 and 5),
  versao integer not null default 1,
  chave text not null,
  criado_em timestamptz not null default now(),
  unique (cliente_id,chave),
  check ((estado in ('CONFIRMADA','PRONTA')) = (codigo_cifrado is not null)),
  check (produto_id is not null or estado not in ('AGUARDANDO','CONFIRMADA','PRONTA','PRESENTE'))
);
create index reservas_agenda on reservas(loja_id,inicio) where ativa;
create index reservas_estoque on reservas(produto_id) where ativa;
create index reservas_cliente on reservas(cliente_id, criado_em desc);
create index reservas_loja on reservas(loja_id, criado_em desc);
create index reservas_vencimento on reservas(fim) where ativa;
create table reservas_historico (
  reserva_id uuid not null references reservas(id) on delete cascade,
  versao integer not null,
  ator text not null check (ator in ('CLIENTE','LOJA','SISTEMA')),
  evento text not null,
  estado text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  criado_em timestamptz not null default now(),
  primary key(reserva_id,versao)
);
