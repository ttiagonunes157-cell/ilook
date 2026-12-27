-- Só a foto pública do produto ganha um descritor. Trocar ou apagar a foto remove o índice.
create table if not exists indice_visual (
  foto_id uuid primary key references imagens(id) on delete cascade,
  versao smallint not null check (versao > 0),
  vetor bytea check (vetor is null or octet_length(vetor) = 64),
  -- Nulo indica uma foto inválida. Uma nova versão ou a troca da foto permite tentar de novo.
  indexada_em timestamptz not null default now()
);
create index if not exists produtos_com_foto on produtos (loja_id, foto_id) where foto_id is not null;

-- Sem imagem, coordenada, vetor de busca, conta ou identificador de dispositivo.
create table if not exists buscas_visuais_diarias (
  dia date primary key,
  consultas bigint not null default 0 check (consultas >= 0),
  sem_semelhantes bigint not null default 0 check (sem_semelhantes between 0 and consultas)
);
