-- Sistemas operacionais avançados V5 (seção 19.1):
-- 04 Prevenção de fraude (fila de revisão humana sem punição definitiva automática)
-- 06 Análise de comportamento / funil (deduplicado, sem PII/fotos/GPS)
-- 09 Suporte estruturado com protocolo e encaminhamento humano
-- 10 Recuperação de carrinho abandonado com consentimento e caixa de saída auditável

create table if not exists revisoes_fraude (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid references usuarios(id) on delete set null,
  pedido_id uuid references pedidos(id) on delete set null,
  tipo_sinal text not null check (tipo_sinal in ('CANCELAMENTOS_REPETIDOS','DEVOLUCOES_ANORMAIS','ABUSO_CUPOM','VELOCIDADE_PEDIDOS','AUTOINDICACAO')),
  evidencia_minima jsonb not null default '{}'::jsonb,
  status text not null default 'PENDENTE' check (status in ('PENDENTE','CONFIRMADA','FALSO_POSITIVO','CONTESTADA')),
  revisado_por uuid references usuarios(id) on delete set null,
  parecer text,
  prazo_analise_em timestamptz not null default (now() + interval '48 hours'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists revisoes_fraude_status on revisoes_fraude (status, criado_em asc);

create table if not exists eventos_funil (
  id bigint generated always as identity primary key,
  chave_evento text not null unique,
  sessao_anonima text not null,
  usuario_id uuid references usuarios(id) on delete set null,
  origem text not null default 'DIRETO' check (origem in ('BUSCA','FOTO','FEED','LOJA','DIRETO','RESERVA')),
  etapa text not null check (etapa in ('ABERTURA','DESCOBERTA','PRODUTO','CARRINHO','CHECKOUT','PAGAMENTO_CONFIRMADO','ENTREGUE','ABANDONO','RESERVA_INICIADA','RESERVA_CONFIRMADA')),
  causa_abandono text check (causa_abandono in ('SEM_ESTOQUE','FRETE_INDISPONIVEL','FALHA_TECNICA','PAGAMENTO_RECUSADO','SEM_CAUSA')),
  loja_id uuid references lojas(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists eventos_funil_etapa on eventos_funil (etapa, origem, criado_em desc);

create table if not exists chamados_suporte (
  id uuid primary key default gen_random_uuid(),
  protocolo text not null unique,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  pedido_id uuid references pedidos(id) on delete set null,
  categoria text not null check (categoria in ('ENTREGA','PAGAMENTO_ESTORNO','TROCA_DEVOLUCAO','CONTA','LOJA','OUTROS')),
  prioridade text not null default 'MEDIA' check (prioridade in ('CRITICA','ALTA','MEDIA','BAIXA')),
  status text not null default 'ABERTO' check (status in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_CLIENTE','RESOLVIDO')),
  resumo_cliente text not null check (char_length(resumo_cliente) between 5 and 1000),
  triagem_automatica text,
  requer_humano boolean not null default true,
  responsavel_id uuid references usuarios(id) on delete set null,
  resposta_humana text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists chamados_suporte_status on chamados_suporte (status, prioridade, criado_em asc);

alter table usuarios
  add column if not exists consentimento_lembretes boolean not null default false,
  add column if not exists consentimento_telemetria boolean not null default true;

create table if not exists lembretes_carrinho (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  variacao text,
  agendado_para timestamptz not null,
  status text not null default 'AGENDADO' check (status in ('AGENDADO','ENVIADO_SIMULADO','CANCELADO_COMPROU','CANCELADO_SEM_CONSENTIMENTO','CANCELADO_SEM_ESTOQUE','CANCELADO_LIMITE_FREQUENCIA','CANCELADO_FORA_HORARIO')),
  motivo_cancelamento text,
  criado_em timestamptz not null default now(),
  processado_em timestamptz
);
create index if not exists lembretes_carrinho_fila on lembretes_carrinho (status, agendado_para asc);
