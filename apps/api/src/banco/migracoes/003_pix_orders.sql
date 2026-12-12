-- Pix pela API Orders do Mercado Pago: guarda também o link da página do Pix (QR Code e copia e cola).
alter table pedidos add column if not exists pix_link text;
