-- Sistema 08 (compatibilidade e atualização obrigatória por pacote Android e versionCode)
create table if not exists config_versoes_app (
  pacote text primary key check (pacote in ('com.ilook.app','com.ilook.entregador')),
  version_code_minimo integer not null default 1 check (version_code_minimo >= 1),
  version_code_recomendado integer not null default 1 check (version_code_recomendado >= version_code_minimo),
  substituta_publicada boolean not null default false,
  url_loja text not null,
  mensagem_atualizacao text not null default '',
  atualizado_por uuid references usuarios(id) on delete set null,
  atualizado_em timestamptz not null default now()
);

insert into config_versoes_app (pacote, version_code_minimo, version_code_recomendado, substituta_publicada, url_loja, mensagem_atualizacao)
values
  ('com.ilook.app', 1, 1, false, 'https://play.google.com/store/apps/details?id=com.ilook.app', 'Há uma nova versão do iLook disponível na Google Play.'),
  ('com.ilook.entregador', 1, 1, false, 'https://play.google.com/store/apps/details?id=com.ilook.entregador', 'Há uma nova versão do iLook Entregador disponível na Google Play.')
on conflict (pacote) do nothing;
