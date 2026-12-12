-- Entregadores: cadastro, aprovação, disponibilidade, posição (GPS), corridas e ganhos.
-- Placa, CNH, data da 1ª habilitação e chave Pix ficam cifradas (como os outros dados pessoais).
create table entregadores (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null unique references usuarios(id) on delete cascade,
  situacao text not null default 'EM_ANALISE' check (situacao in ('EM_ANALISE', 'APROVADO', 'REPROVADO', 'BLOQUEADO')),
  motivo text,
  veiculo text not null check (veiculo in ('BICICLETA', 'MOTO', 'CARRO')),
  placa text,
  cnh text,
  categoria_cnh text,
  primeira_habilitacao text,
  chave_pix text not null,
  tipo_chave_pix text not null,
  disponivel boolean not null default false,
  lat double precision,
  lng double precision,
  posicao_em timestamptz,
  criado_em timestamptz not null default now(),
  aprovado_em timestamptz
);
create index entregadores_disponiveis on entregadores (situacao, disponivel);

-- Corrida: quem leva o pedido, quando a loja chamou (para as rodadas) e o acréscimo aceito.
alter table pedidos add column if not exists entregador_id uuid references entregadores(id);
alter table pedidos add column if not exists chamado_em timestamptz;
alter table pedidos add column if not exists acrescimo_entregador_centavos integer not null default 0 check (acrescimo_entregador_centavos >= 0);
create index if not exists pedidos_buscando on pedidos (status, chamado_em) where status = 'BUSCANDO_ENTREGADOR';
create index if not exists pedidos_entregador on pedidos (entregador_id, status);
-- Um entregador leva um pedido por vez.
create unique index if not exists pedidos_uma_corrida_por_entregador on pedidos (entregador_id)
  where status in ('ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO');

-- Até quanto a loja aceita acrescentar na corrida quando ninguém aceita (sai da parte da loja). 0 = nada.
alter table lojas add column if not exists acrescimo_maximo_entregador_centavos integer not null default 0
  check (acrescimo_maximo_entregador_centavos between 0 and 1000);
-- Onde a loja fica (para o raio de busca de entregador e a taxa por distância).
alter table lojas add column if not exists lat double precision;
alter table lojas add column if not exists lng double precision;

-- O que cada entregador tem a receber por entrega (taxa de entrega + acréscimo).
create table ganhos_entregador (
  pedido_id uuid primary key references pedidos(id),
  entregador_id uuid not null references entregadores(id),
  valor_centavos integer not null check (valor_centavos >= 0),
  status text not null default 'A_PAGAR' check (status in ('A_PAGAR', 'PAGO', 'CANCELADO')),
  previsto_para date not null,
  pago_em timestamptz,
  comprovante text,
  criado_em timestamptz not null default now()
);
create index ganhos_entregador_status on ganhos_entregador (entregador_id, status);
