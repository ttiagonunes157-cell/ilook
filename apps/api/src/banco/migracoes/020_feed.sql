create table feed_videos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas on delete cascade,
  descricao text not null check (length(descricao) between 1 and 600),
  status text not null check (status in ('RASCUNHO','PUBLICADO','ARQUIVADO','BLOQUEADO')),
  duracao_ms integer not null check (duracao_ms between 500 and 30500),
  tamanho integer not null check (tamanho between 1 and 12582912),
  criado_em timestamptz not null default now(), publicado_em timestamptz,
  atualizado_em timestamptz not null default now(),
  visualizacoes integer not null default 0, assistido_ms bigint not null default 0,
  conclusoes integer not null default 0, compartilhamentos integer not null default 0,
  cliques integer not null default 0, adicoes integer not null default 0,
  direitos_em timestamptz not null default now()
);
create index feed_publicados on feed_videos(publicado_em desc, id) where status='PUBLICADO';
create index feed_loja on feed_videos(loja_id,criado_em desc);
create table feed_midia (
  video_id uuid primary key references feed_videos on delete cascade,
  filme bytea not null, capa bytea not null
);
create table feed_produtos (
  video_id uuid references feed_videos on delete cascade,
  produto_id uuid references produtos on delete cascade,
  primary key(video_id,produto_id)
);
create index feed_no_produto on feed_produtos(produto_id);
create table feed_reacoes (
  video_id uuid references feed_videos on delete cascade, usuario_id uuid references usuarios on delete cascade,
  tipo text check(tipo in ('CURTIR','SALVAR')), primary key(video_id,usuario_id,tipo)
);
create index feed_reacoes_usuario on feed_reacoes(usuario_id, tipo);
create table feed_perfis (
  usuario_id uuid references usuarios on delete cascade, loja_id uuid references lojas on delete cascade,
  tipo text not null check(tipo in ('SEGUIR','BLOQUEAR')), primary key(usuario_id,loja_id)
);
create table feed_bloqueios (
  usuario_id uuid references usuarios on delete cascade, perfil_id uuid references usuarios on delete cascade,
  primary key(usuario_id,perfil_id), check(usuario_id<>perfil_id)
);
create table feed_comentarios (
  id uuid primary key default gen_random_uuid(), video_id uuid not null references feed_videos on delete cascade,
  usuario_id uuid not null references usuarios on delete cascade, texto text not null check(length(texto) between 1 and 300),
  oculto boolean not null default false, criado_em timestamptz not null default now()
);
create index feed_comentarios_video on feed_comentarios(video_id,criado_em desc);
create table feed_denuncias (
  id uuid primary key default gen_random_uuid(), video_id uuid references feed_videos on delete cascade,
  comentario_id uuid references feed_comentarios on delete cascade, usuario_id uuid references usuarios on delete set null,
  motivo text not null check(length(motivo) between 3 and 200), criado_em timestamptz not null default now(),
  decisao text check(decisao in ('MANTER','OCULTAR')), admin_id uuid references usuarios on delete set null, decidido_em timestamptz
);
create unique index feed_denuncia_unica on feed_denuncias(video_id,usuario_id,coalesce(comentario_id,video_id)) where decisao is null;
create table feed_preferencias (usuario_id uuid primary key references usuarios on delete cascade, personalizar boolean not null default false);
create table feed_historico (
  usuario_id uuid references usuarios on delete cascade, video_id uuid references feed_videos on delete cascade,
  visto_em timestamptz not null default now(), primary key(usuario_id,video_id)
);
create index feed_historico_data on feed_historico(visto_em);
create table feed_atribuicoes (
  pedido_id uuid references pedidos on delete cascade, video_id uuid references feed_videos on delete cascade,
  primary key(pedido_id,video_id)
);
create index feed_atribuicoes_video on feed_atribuicoes(video_id);
