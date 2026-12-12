-- Fotos de produtos e da loja (guardadas no próprio PostgreSQL) e aparelhos que recebem aviso de pedido novo.

create table imagens (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  tipo text not null check (tipo in ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea not null,
  tamanho integer not null,
  criado_em timestamptz not null default now()
);
create index imagens_loja on imagens (loja_id);

alter table produtos add column foto_id uuid references imagens(id) on delete set null;
alter table lojas add column logo_id uuid references imagens(id) on delete set null;
alter table lojas add column capa_id uuid references imagens(id) on delete set null;

-- Token do Expo de cada celular que deve receber notificação (um por aparelho).
create table aparelhos_push (
  token text primary key,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  plataforma text not null check (plataforma in ('android', 'ios')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index aparelhos_push_usuario on aparelhos_push (usuario_id);
