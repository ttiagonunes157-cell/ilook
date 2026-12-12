-- Código do produto (SKU, referência ou código de barras) para lojas grandes: a importação por planilha
-- atualiza o produto que já tem o mesmo código, e as fotos em lote acham o produto pelo nome do arquivo.
alter table produtos add column if not exists codigo text;
create unique index if not exists produtos_loja_codigo on produtos (loja_id, lower(codigo)) where codigo is not null;
