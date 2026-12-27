-- Só a conta autenticada com senha pode associar um identificador Google.
create table identidades_google (
  usuario_id uuid primary key references usuarios(id) on delete cascade,
  sub_hash text not null unique,
  vinculada_em timestamptz not null default now()
);
create table desafios_google (
  nonce_hash text primary key,
  finalidade text not null check(finalidade in ('entrar','vincular','recuperar')),
  sessao_hash text references sessoes(token_hash) on delete cascade,
  expira_em timestamptz not null,
  check ((finalidade='vincular') = (sessao_hash is not null))
);
create index desafios_google_expiram on desafios_google(expira_em);
