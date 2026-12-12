-- Caixa de notificações por usuário, deduplicada por evento de negócio.
create table if not exists notificacoes_app (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  chave text not null,
  tipo text not null,
  titulo text not null,
  corpo text not null,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  lida_em timestamptz,
  push_enviado_em timestamptz,
  push_erro text,
  unique (usuario_id, chave)
);
create index if not exists notificacoes_app_usuario on notificacoes_app (usuario_id, criado_em desc);

-- OTPs continuam cifrados para que o comprador/loja possam exibi-los; a validação usa
-- um HMAC cego, e nunca compara um código salvo em texto claro.
alter table pedidos
  add column if not exists codigo_entrega_hash text,
  add column if not exists codigo_entrega_expira_em timestamptz,
  add column if not exists codigo_entrega_gerado_em timestamptz,
  add column if not exists codigo_entrega_bloqueado_ate timestamptz,
  add column if not exists codigo_retirada_hash text,
  add column if not exists codigo_retirada_expira_em timestamptz,
  add column if not exists codigo_retirada_gerado_em timestamptz,
  add column if not exists codigo_retirada_bloqueado_ate timestamptz;

-- Pedidos já em rota antes desta migração ganham uma janela de transição limitada.
update pedidos set codigo_entrega_expira_em=now()+interval '24 hours'
where codigo_entrega_expira_em is null and status in ('ENTREGADOR_A_CAMINHO','ENTREGADOR_NA_LOJA','EM_ROTA','ENTREGADOR_NO_DESTINO');
update pedidos set codigo_retirada_bloqueado_ate=now()+interval '15 minutes'
where codigo_retirada_bloqueado and codigo_retirada_bloqueado_ate is null;

create table if not exists tentativas_otp_entrega (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  tipo text not null check (tipo in ('RETIRADA','ENTREGA')),
  entregador_id uuid references entregadores(id) on delete set null,
  resultado text not null check (resultado in ('CORRETO','INCORRETO','EXPIRADO','BLOQUEADO','REENVIADO')),
  criado_em timestamptz not null default now()
);
create index if not exists tentativas_otp_pedido on tentativas_otp_entrega (pedido_id, criado_em desc);

create table if not exists auditoria_entrega_revisada (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  admin_id uuid not null references usuarios(id),
  motivo text not null,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_entrega_pedido on auditoria_entrega_revisada (pedido_id,criado_em desc);
