-- Cada pedido nacional pode ter uma única etiqueta ativa; o custo e o link ficam visíveis apenas à loja.
alter table envios add column if not exists valor_centavos integer check (valor_centavos is null or valor_centavos >= 0);
create unique index if not exists envios_um_por_pedido on envios(pedido_id);
create index if not exists envios_status_atualizacao on envios(status,atualizado_em);
