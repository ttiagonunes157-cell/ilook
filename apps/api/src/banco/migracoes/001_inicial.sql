-- Ilook: estrutura inicial do banco (PostgreSQL).
-- Dinheiro sempre em centavos (inteiro).

create table usuarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cpf text not null unique,
  email text not null unique,
  celular text not null,
  nascimento date not null,
  senha_hash text not null,
  admin boolean not null default false,
  criado_em timestamptz not null default now()
);

create table sessoes (
  token_hash text primary key,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null
);
create index sessoes_usuario on sessoes (usuario_id);

create table lojas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null unique references usuarios(id),
  tipo_documento text not null check (tipo_documento in ('CPF', 'CNPJ')),
  documento text not null unique,
  razao_social text not null,
  nome_fantasia text not null,
  categoria text not null,
  telefone text not null,
  descricao text not null default '',
  endereco jsonb not null,
  plano text not null check (plano in ('ESSENCIAL', 'PROFISSIONAL')),
  recebimento jsonb not null,
  situacao text not null default 'EM_ANALISE' check (situacao in ('EM_ANALISE', 'APROVADA', 'REPROVADA')),
  motivo_reprovacao text,
  ativada_em timestamptz,
  aberta boolean not null default false,
  taxa_entrega_centavos integer not null default 600 check (taxa_entrega_centavos >= 0),
  tempo_min integer not null default 30,
  tempo_max integer not null default 50,
  ficticia boolean not null default false,
  criado_em timestamptz not null default now()
);

create table produtos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nome text not null,
  descricao text not null default '',
  preco_centavos integer not null check (preco_centavos > 0),
  disponivel boolean not null default true,
  variacoes text[] not null default '{}',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index produtos_loja on produtos (loja_id);

create table pedidos (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity (start with 1001) unique,
  loja_id uuid not null references lojas(id),
  cliente_id uuid references usuarios(id),
  teste boolean not null default false,
  status text not null,
  itens jsonb not null,
  subtotal_centavos integer not null,
  taxa_entrega_centavos integer not null,
  total_centavos integer not null,
  comissao_bps integer not null,
  endereco jsonb not null,
  pagamento_forma text check (pagamento_forma in ('PIX', 'CARTAO')),
  codigo_entrega text not null,
  mp_pagamento_id text unique,
  mp_preferencia_id text,
  pix_copia_cola text,
  pix_qr_base64 text,
  checkout_url text,
  pagamento_expira_em timestamptz,
  pago_em timestamptz,
  entregue_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (teste or cliente_id is not null)
);
create index pedidos_loja on pedidos (loja_id, criado_em desc);
create index pedidos_cliente on pedidos (cliente_id, criado_em desc);

create table historico_pedido (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  de text,
  para text not null,
  ator text not null,
  em timestamptz not null default now()
);
create index historico_pedido_pedido on historico_pedido (pedido_id, id);

-- Cada notificação do Mercado Pago é registrada uma vez só (idempotência).
create table notificacoes_mp (
  chave text primary key,
  tipo text not null,
  recurso_id text not null,
  recebida_em timestamptz not null default now(),
  processada_em timestamptz,
  resultado text
);

-- O Ilook recebe o pagamento e, depois da entrega, repassa a parte da loja.
create table repasses (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references pedidos(id),
  loja_id uuid not null references lojas(id),
  valor_centavos integer not null,
  comissao_centavos integer not null,
  status text not null default 'A_PAGAR' check (status in ('A_PAGAR', 'PAGO', 'CANCELADO')),
  previsto_para date not null,
  pago_em timestamptz,
  comprovante text,
  criado_em timestamptz not null default now()
);
create index repasses_loja on repasses (loja_id, status);

create table estornos (
  pedido_id uuid primary key references pedidos(id),
  valor_centavos integer not null,
  status text not null default 'PENDENTE' check (status in ('PENDENTE', 'FEITO', 'FALHOU')),
  mp_estorno_id text,
  erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
