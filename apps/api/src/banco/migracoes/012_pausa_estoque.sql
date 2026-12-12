-- Marca produtos cuja disponibilidade foi pausada automaticamente quando o estoque zerou.
alter table produtos
  add column if not exists pausado_por_estoque boolean not null default false;
