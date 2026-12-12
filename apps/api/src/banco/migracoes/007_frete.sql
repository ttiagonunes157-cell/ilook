-- Taxa de entrega: fixa (como antes) ou pela distância, com a tabela de cada loja e um raio máximo.
alter table lojas add column if not exists modo_taxa text not null default 'FIXA' check (modo_taxa in ('FIXA', 'DISTANCIA'));
alter table lojas add column if not exists frete_base_centavos integer not null default 600 check (frete_base_centavos between 0 and 10000);
alter table lojas add column if not exists frete_km_incluidos numeric(5, 2) not null default 2 check (frete_km_incluidos between 0 and 50);
alter table lojas add column if not exists frete_por_km_centavos integer not null default 150 check (frete_por_km_centavos between 0 and 2000);
alter table lojas add column if not exists raio_entrega_km numeric(5, 2) not null default 10 check (raio_entrega_km between 0.5 and 50);

-- Endereços já consultados no serviço de mapas (economiza consultas pagas). Só o índice do endereço, não o texto.
create table if not exists geocodigos (
  chave text primary key,
  lat double precision not null,
  lng double precision not null,
  criado_em timestamptz not null default now()
);

-- Distância usada no cálculo da taxa (para conferência).
alter table pedidos add column if not exists distancia_metros integer;
