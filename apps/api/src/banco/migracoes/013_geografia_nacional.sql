-- Preparação nacional: códigos IBGE canônicos para lojas e preferência de cidade/modo do cliente.
alter table lojas add column if not exists municipio_ibge text;
alter table lojas drop constraint if exists lojas_municipio_ibge_formato;
alter table lojas add constraint lojas_municipio_ibge_formato check (municipio_ibge is null or municipio_ibge ~ '^[0-9]{7}$');
create index if not exists lojas_municipio_ibge on lojas (municipio_ibge) where municipio_ibge is not null;

create table if not exists preferencias_localizacao (
  usuario_id uuid primary key references usuarios(id) on delete cascade,
  municipio_ibge text not null check (municipio_ibge ~ '^[0-9]{7}$'),
  modo_busca text not null default 'LOCAL' check (modo_busca in ('LOCAL','NACIONAL')),
  atualizado_em timestamptz not null default now()
);
