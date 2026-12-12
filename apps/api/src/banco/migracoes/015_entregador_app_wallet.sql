-- App independente do entregador: retirada com PIN, documentos sob revisão manual e carteira imutável.
alter table pedidos
  add column if not exists codigo_retirada text,
  add column if not exists erros_codigo_retirada integer not null default 0,
  add column if not exists codigo_retirada_bloqueado boolean not null default false;
alter table entregadores
  add column if not exists identidade_verificada_em timestamptz,
  add column if not exists chave_pix_validada_em timestamptz,
  add column if not exists endereco_cifrado text,
  add column if not exists municipio_ibge text,
  add column if not exists uf text;

create table if not exists documentos_entregador (
  id uuid primary key default gen_random_uuid(),
  entregador_id uuid not null references entregadores(id) on delete cascade,
  tipo text not null check (tipo in ('IDENTIDADE_FRENTE','IDENTIDADE_VERSO','SELFIE','CNH_FRENTE','CRLV','CURSO_MOTOFRETE','COMPROVANTE_ENDERECO')),
  conteudo_cifrado text not null,
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  situacao text not null default 'EM_ANALISE' check (situacao in ('EM_ANALISE','APROVADO','CORRECAO')),
  motivo text,
  enviado_em timestamptz not null default now(),
  revisado_em timestamptz,
  revisado_por uuid references usuarios(id),
  unique (entregador_id,tipo)
);
create index if not exists documentos_entregador_situacao on documentos_entregador (entregador_id,situacao);

create table if not exists auditoria_entregador (
  id bigint generated always as identity primary key,
  entregador_id uuid not null references entregadores(id) on delete cascade,
  admin_id uuid references usuarios(id),
  acao text not null,
  detalhe text,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_entregador_historico on auditoria_entregador (entregador_id,criado_em desc);

create table if not exists saques_entregador (
  id uuid primary key default gen_random_uuid(),
  entregador_id uuid not null references entregadores(id),
  valor_centavos integer not null check (valor_centavos >= 100),
  chave_pix_cifrada text not null,
  tipo_chave_pix text not null,
  status text not null default 'SOLICITADO' check (status in ('SOLICITADO','ENVIANDO','ENVIADO','PAGO','FALHOU','CANCELADO')),
  idempotencia text not null unique,
  mp_payout_id text,
  mp_transacao_id text,
  tentativas integer not null default 0,
  tentar_depois timestamptz not null default now(),
  erro text,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  pago_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists saques_entregador_fila on saques_entregador (status,tentar_depois,criado_em);
create index if not exists saques_entregador_usuario on saques_entregador (entregador_id,criado_em desc);

-- Ledger append-only. Valores positivos creditam/devolvem; valores negativos reservam ou debitam.
create table if not exists carteira_entregador_lancamentos (
  id uuid primary key default gen_random_uuid(),
  entregador_id uuid not null references entregadores(id),
  tipo text not null check (tipo in ('CREDITO_ENTREGA','RESERVA_SAQUE','ESTORNO_SAQUE','AJUSTE_ADMIN')),
  valor_centavos integer not null check (valor_centavos <> 0),
  referencia text not null unique,
  pedido_id uuid references pedidos(id),
  saque_id uuid references saques_entregador(id),
  observacao text,
  criado_em timestamptz not null default now()
);
create index if not exists carteira_entregador_historico on carteira_entregador_lancamentos (entregador_id,criado_em desc);

-- Ganhos ainda não transferidos migram para o saldo do entregador. Pagamentos já enviados/em andamento
-- seguem somente no fluxo antigo de conciliação para evitar creditar uma transferência em duplicidade.
insert into carteira_entregador_lancamentos (entregador_id,tipo,valor_centavos,referencia,pedido_id,observacao)
select entregador_id,'CREDITO_ENTREGA',valor_centavos,'entrega:'||pedido_id::text,pedido_id,'Saldo migrado de ganho pendente'
from ganhos_entregador where status in ('A_PAGAR','FALHOU')
on conflict (referencia) do nothing;
alter table ganhos_entregador drop constraint if exists ganhos_entregador_status_check;
alter table ganhos_entregador add constraint ganhos_entregador_status_check
  check (status in ('A_PAGAR','CARTEIRA','ENVIANDO','ENVIADO','BLOQUEADO','PAGO','FALHOU','CANCELADO'));
update ganhos_entregador set status='CARTEIRA',mp_payout_id=null,mp_transacao_id=null,mp_idempotencia_key=null,erro=null
where status in ('A_PAGAR','FALHOU');
