-- Retirada, estoque, horários, avaliações, promoções, pós-venda, favoritos,
-- endereços, relatórios e usuários da equipe.

alter table lojas
  add column if not exists retirada_habilitada boolean not null default false,
  add column if not exists horarios jsonb not null default '{}'::jsonb;

alter table produtos
  add column if not exists estoque_controlado boolean not null default false,
  add column if not exists estoque integer check (estoque is null or estoque >= 0),
  add column if not exists estoque_variacoes jsonb not null default '{}'::jsonb;

alter table pedidos
  add column if not exists tipo_entrega text not null default 'ENTREGA' check (tipo_entrega in ('ENTREGA','RETIRADA')),
  add column if not exists cupom_id uuid,
  add column if not exists desconto_centavos integer not null default 0 check (desconto_centavos >= 0),
  add column if not exists estoque_devolvido boolean not null default false;

create table if not exists cupons (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid references lojas(id) on delete cascade,
  codigo text not null,
  tipo text not null check (tipo in ('PERCENTUAL','FIXO')),
  valor integer not null check (valor > 0),
  minimo_centavos integer not null default 0 check (minimo_centavos >= 0),
  limite_usos integer check (limite_usos is null or limite_usos > 0),
  limite_por_cliente integer check (limite_por_cliente is null or limite_por_cliente > 0),
  inicia_em timestamptz,
  termina_em timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check ((tipo = 'PERCENTUAL' and valor <= 100) or tipo = 'FIXO')
);
create unique index if not exists cupons_codigo_loja on cupons (coalesce(loja_id, '00000000-0000-0000-0000-000000000000'::uuid), upper(codigo));
create table if not exists usos_cupom (
  id uuid primary key default gen_random_uuid(),
  cupom_id uuid not null references cupons(id),
  pedido_id uuid not null unique references pedidos(id) on delete cascade,
  cliente_id uuid not null references usuarios(id),
  desconto_centavos integer not null,
  criado_em timestamptz not null default now(),
  unique (cupom_id, cliente_id, pedido_id)
);

create table if not exists avaliacoes (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null references usuarios(id) on delete cascade,
  nota smallint not null check (nota between 1 and 5),
  comentario text not null default '' check (char_length(comentario) <= 1000),
  criado_em timestamptz not null default now()
);
create index if not exists avaliacoes_loja_data on avaliacoes (loja_id, criado_em desc);

create table if not exists solicitacoes_pos_venda (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id),
  cliente_id uuid not null references usuarios(id),
  loja_id uuid not null references lojas(id),
  tipo text not null check (tipo in ('TROCA','DEVOLUCAO')),
  motivo text not null check (char_length(motivo) between 5 and 1000),
  status text not null default 'ABERTA' check (status in ('ABERTA','APROVADA','REJEITADA','CONCLUIDA')),
  resposta_loja text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists pos_venda_pedido_aberto on solicitacoes_pos_venda (pedido_id) where status in ('ABERTA','APROVADA');

create table if not exists enderecos_salvos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  apelido text not null check (char_length(apelido) between 1 and 40),
  endereco_cifrado text not null,
  principal boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists enderecos_usuario on enderecos_salvos (usuario_id, principal desc, criado_em);

create table if not exists favoritos (
  usuario_id uuid not null references usuarios(id) on delete cascade,
  loja_id uuid references lojas(id) on delete cascade,
  produto_id uuid references produtos(id) on delete cascade,
  criado_em timestamptz not null default now(),
  check ((loja_id is not null)::int + (produto_id is not null)::int = 1)
);
create unique index if not exists favorito_loja_unico on favoritos (usuario_id, loja_id) where loja_id is not null;
create unique index if not exists favorito_produto_unico on favoritos (usuario_id, produto_id) where produto_id is not null;

create table if not exists loja_membros (
  loja_id uuid not null references lojas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  permissao text not null check (permissao in ('PEDIDOS','PRODUTOS','PEDIDOS_E_PRODUTOS')),
  criado_em timestamptz not null default now(),
  primary key (loja_id, usuario_id)
);

alter table pedidos add constraint pedidos_cupom_fk foreign key (cupom_id) references cupons(id) on delete set null;
