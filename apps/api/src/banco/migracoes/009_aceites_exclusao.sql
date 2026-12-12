-- Aceites dos termos e da política de privacidade: quem aceitou, qual documento, qual versão e quando.
create table if not exists aceites (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  documento text not null check (documento in ('TERMOS_USO', 'TERMOS_LOJA', 'TERMOS_ENTREGADOR', 'PRIVACIDADE')),
  versao text not null,
  origem text not null default 'app' check (origem in ('app', 'painel')),
  aceito_em timestamptz not null default now(),
  unique (usuario_id, documento, versao)
);
create index if not exists aceites_usuario on aceites (usuario_id);

-- Exclusão de conta (LGPD e exigência das lojas de aplicativos): os dados pessoais são apagados e a linha
-- fica só para manter os pedidos e pagamentos que a lei manda guardar.
alter table usuarios add column if not exists excluido_em timestamptz;
alter table usuarios alter column cpf drop not null;
