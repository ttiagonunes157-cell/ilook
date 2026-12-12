-- Guardas operacionais explícitas. Cidade não é liberada por existir na base IBGE:
-- a ativação exige revisão jurídica externa declarada e identificada.
alter table pedidos add column if not exists codigo_retirada_gerado_em timestamptz;

create table if not exists auditoria_entrega_revisada (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  admin_id uuid not null references usuarios(id),
  motivo text not null,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_entrega_pedido on auditoria_entrega_revisada (pedido_id,criado_em desc);

create table if not exists operacao_cidades (
  municipio_ibge text primary key check (municipio_ibge ~ '^[0-9]{7}$'),
  ativo boolean not null default false,
  centro_lat double precision,
  centro_lng double precision,
  raio_cobertura_km numeric(6,2) not null default 5 check (raio_cobertura_km between 1 and 100),
  modalidades text[] not null default '{}',
  max_entregadores integer not null default 10 check (max_entregadores between 1 and 1000),
  max_pedidos_abertos integer not null default 50 check (max_pedidos_abertos between 1 and 10000),
  fuso_horario text not null default 'America/Sao_Paulo',
  horarios jsonb not null default '{}'::jsonb,
  revisao_juridica_externa boolean not null default false,
  responsavel_revisao text,
  referencia_revisao text,
  atualizado_por uuid references usuarios(id),
  atualizado_em timestamptz not null default now(),
  check ((centro_lat is null) = (centro_lng is null)),
  check (not ativo or (centro_lat is not null and revisao_juridica_externa and length(trim(coalesce(responsavel_revisao,''))) >= 3)),
  check (modalidades <@ array['BICICLETA','MOTO','CARRO']::text[])
);

create table if not exists auditoria_operacao_cidade (
  id bigint generated always as identity primary key,
  municipio_ibge text not null,
  admin_id uuid not null references usuarios(id),
  antes jsonb,
  depois jsonb not null,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_operacao_cidade_historico on auditoria_operacao_cidade(municipio_ibge,criado_em desc);

-- Consentimento explícito para localização do entregador; a posição em si nunca ganha histórico.
create table if not exists consentimento_localizacao_entregador (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  versao text not null,
  consentido boolean not null default true,
  consentido_em timestamptz not null default now(),
  revogado_em timestamptz,
  encerrado_em timestamptz
);
create index if not exists consentimento_localizacao_usuario on consentimento_localizacao_entregador(usuario_id,consentido_em desc);
create unique index if not exists consentimento_localizacao_sessao_aberta on consentimento_localizacao_entregador(usuario_id)
  where revogado_em is null and encerrado_em is null;

