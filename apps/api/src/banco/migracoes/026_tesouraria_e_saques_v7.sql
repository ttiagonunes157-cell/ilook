-- Missão V7: Tesouraria do Fundador (mensalidades e comissões), saques parciais/integrais de lojistas e entregadores,
-- conciliação de caixa na conta de origem, baixas manuais externas e trilha de auditoria financeira.

-- 1. Permissão financeira exclusiva do fundador (separada de admin genérico)
alter table usuarios
  add column if not exists fundador_financeiro boolean not null default false;

-- 2. Enriquecimento histórico e unicidade financeira nas faturas de assinatura (mensalidades)
alter table faturas_assinatura
  add column if not exists loja_id uuid references lojas(id),
  add column if not exists plano text,
  add column if not exists competencia text,
  add column if not exists provedor text not null default 'MERCADOPAGO',
  add column if not exists conta_recebedora text not null default 'MP_PRINCIPAL',
  add column if not exists moeda text not null default 'BRL',
  add column if not exists bruto_centavos integer,
  add column if not exists desconto_centavos integer not null default 0,
  add column if not exists tarifa_provedor_centavos integer not null default 0,
  add column if not exists liquido_centavos integer,
  add column if not exists ajuste_centavos integer not null default 0,
  add column if not exists ficticia boolean not null default false,
  add column if not exists ativacao_tecnica boolean not null default false,
  add column if not exists situacao_liquidacao text not null default 'PENDENTE',
  add column if not exists cobrada_em timestamptz,
  add column if not exists liberada_em timestamptz,
  add column if not exists conciliada_em timestamptz,
  add column if not exists observacao text;

alter table faturas_assinatura drop constraint if exists faturas_assinatura_situacao_liquidacao_check;
alter table faturas_assinatura add constraint faturas_assinatura_situacao_liquidacao_check
  check (situacao_liquidacao in ('PENDENTE','APROVADA_A_LIBERAR','LIBERADA','BLOQUEADA','ESTORNADA_PARCIAL','ESTORNADA_TOTAL','CONTESTADA','DIVERGENCIA'));

create unique index if not exists faturas_assinatura_pagamento_unico
  on faturas_assinatura (provedor, conta_recebedora, mp_pagamento_id)
  where mp_pagamento_id is not null;

create index if not exists faturas_assinatura_loja_comp
  on faturas_assinatura (loja_id, competencia, situacao_liquidacao);

-- 3. Conta bancária / Pix verificada de destino do próprio iLook (sem chave arbitrária no saque)
create table if not exists conta_destino_ilook (
  id text primary key default 'PRINCIPAL',
  titular_nome text not null,
  tipo_documento text not null check (tipo_documento in ('CPF','CNPJ')),
  documento_cifrado text not null,
  chave_pix_cifrada text not null,
  tipo_chave_pix text not null check (tipo_chave_pix in ('EMAIL','TELEFONE','CPF','CNPJ','ALEATORIA')),
  chave_mascarada text not null,
  instituicao text,
  verificada_em timestamptz,
  verificada_por uuid references usuarios(id),
  suspensa_ate timestamptz,
  pausado_por_divergencia boolean not null default false,
  motivo_pausa text,
  versao integer not null default 1,
  atualizado_em timestamptz not null default now()
);

-- 4. Conciliação do caixa efetivo na conta de origem (para teto único de recursos próprios livres)
create table if not exists saldos_origem_provedor (
  conta_origem text primary key,
  provedor text not null default 'MERCADOPAGO',
  saldo_total_centavos integer not null default 0,
  saldo_disponivel_provedor_centavos integer not null default 0,
  terceiros_ja_excluidos boolean not null default false,
  reserva_risco_centavos integer not null default 0,
  despesas_pendentes_centavos integer not null default 0,
  divergente boolean not null default false,
  motivo_divergencia text,
  fonte_conciliacao text not null default 'EXTRATO_PROVEDOR'
    check (fonte_conciliacao in ('API_SALDO','EXTRATO_PROVEDOR','SIMULACAO')),
  conciliado_em timestamptz not null default now(),
  conciliado_por uuid references usuarios(id),
  versao integer not null default 1,
  atualizado_em timestamptz not null default now()
);

-- 5. Controle de liquidação de comissões por pedido (preserva histórico e separa tarifa online)
create table if not exists comissoes_pedido_liquidacao (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id),
  plano text not null,
  provedor text not null default 'MERCADOPAGO',
  conta_origem text not null default 'MP_PRINCIPAL',
  modelo_recebimento text not null default 'CENTRALIZADO' check (modelo_recebimento in ('CENTRALIZADO','SPLIT')),
  comissao_bruta_centavos integer not null check (comissao_bruta_centavos >= 0),
  tarifa_online_centavos integer not null default 0 check (tarifa_online_centavos >= 0),
  custo_meio_pagamento_centavos integer not null default 0 check (custo_meio_pagamento_centavos >= 0),
  estorno_comissao_centavos integer not null default 0 check (estorno_comissao_centavos >= 0),
  situacao text not null default 'EM_GARANTIA'
    check (situacao in ('EM_GARANTIA','APROVADO_A_LIBERAR','LIBERADA','BLOQUEADA','ESTORNADA_PARCIAL','ESTORNADA_TOTAL','CONTESTADA')),
  motivo_indisponibilidade text,
  liberada_em timestamptz,
  conciliada_em timestamptz,
  ficticio boolean not null default false,
  atualizado_em timestamptz not null default now()
);
create index if not exists comissoes_pedido_situacao on comissoes_pedido_liquidacao (situacao, conta_origem);

-- 6. Saques do fundador (mensalidades, comissões ou conjunto) com trilha completa
create table if not exists saques_fundador (
  id uuid primary key default gen_random_uuid(),
  solicitado_por uuid not null references usuarios(id),
  modalidade text not null check (modalidade in ('MENSALIDADE','COMISSAO','CONJUNTO')),
  conta_origem text not null default 'MP_PRINCIPAL',
  valor_mensalidades_centavos integer not null default 0 check (valor_mensalidades_centavos >= 0),
  valor_comissoes_centavos integer not null default 0 check (valor_comissoes_centavos >= 0),
  valor_solicitado_centavos integer not null check (valor_solicitado_centavos > 0),
  tarifa_transferencia_centavos integer not null default 0 check (tarifa_transferencia_centavos >= 0),
  alocacao_tarifa_mensalidades_centavos integer not null default 0 check (alocacao_tarifa_mensalidades_centavos >= 0),
  alocacao_tarifa_comissoes_centavos integer not null default 0 check (alocacao_tarifa_comissoes_centavos >= 0),
  debito_total_centavos integer not null check (debito_total_centavos > 0),
  valor_liquido_centavos integer not null check (valor_liquido_centavos > 0),
  titular_nome text not null,
  chave_pix_cifrada text not null,
  chave_mascarada text not null,
  tipo_chave_pix text not null,
  instituicao text,
  prazo_estimado text,
  provedor text not null,
  status text not null default 'SOLICITADO'
    check (status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO','PAGO','FALHOU','DEVOLVIDO','CANCELADO')),
  idempotencia text not null unique,
  provedor_lote_id text,
  provedor_transacao_id text,
  end_to_end_id text,
  comprovante text,
  simulado boolean not null default false,
  confirmacao_hash text not null,
  conciliacao_versao integer not null default 0,
  erro text,
  tentativas integer not null default 0,
  tentar_depois timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  pago_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists saques_fundador_status on saques_fundador (status, tentar_depois, criado_em desc);

-- 7. Ledger imutável de receitas próprias do iLook (separado por origem: MENSALIDADE vs COMISSAO)
create table if not exists receitas_ilook_lancamentos (
  id uuid primary key default gen_random_uuid(),
  origem text not null check (origem in ('MENSALIDADE','COMISSAO')),
  tipo text not null check (tipo in (
    'CREDITO_LIBERADO','RESERVA_SAQUE','ESTORNO_RESERVA','ESTORNO_ORIGEM',
    'CONTESTACAO_BLOQUEIO','CONTESTACAO_LIBERACAO','AJUSTE','DEVOLUCAO_BANCARIA','BAIXA_MANUAL_EXTERNA'
  )),
  conta_origem text not null default 'MP_PRINCIPAL',
  valor_centavos integer not null check (valor_centavos <> 0),
  bruto_centavos integer,
  tarifa_centavos integer not null default 0,
  referencia text not null unique,
  pedido_id uuid references pedidos(id),
  mp_fatura_id text references faturas_assinatura(mp_fatura_id),
  loja_id uuid references lojas(id),
  plano text,
  competencia text,
  saque_fundador_id uuid references saques_fundador(id),
  simulado boolean not null default false,
  observacao text,
  criado_em timestamptz not null default now()
);
create index if not exists receitas_ilook_origem on receitas_ilook_lancamentos (origem, conta_origem, criado_em desc);

create table if not exists saques_fundador_alocacoes (
  id uuid primary key default gen_random_uuid(),
  saque_fundador_id uuid not null references saques_fundador(id) on delete cascade,
  origem text not null check (origem in ('MENSALIDADE','COMISSAO')),
  valor_centavos integer not null check (valor_centavos > 0),
  tarifa_alocada_centavos integer not null default 0 check (tarifa_alocada_centavos >= 0),
  pedido_id uuid references pedidos(id),
  mp_fatura_id text references faturas_assinatura(mp_fatura_id),
  criado_em timestamptz not null default now()
);
create index if not exists saques_fundador_aloc_idx on saques_fundador_alocacoes (saque_fundador_id, origem);

-- 8. Desafio de confirmação reforçada do fundador (vinculado a origens, valores, tarifa e versão do destino)
create table if not exists confirmacoes_saque_fundador (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id),
  modalidade text not null check (modalidade in ('MENSALIDADE','COMISSAO','CONJUNTO')),
  conta_origem text not null,
  valor_mensalidades_centavos integer not null default 0,
  valor_comissoes_centavos integer not null default 0,
  tarifa_transferencia_centavos integer not null default 0,
  debito_total_centavos integer not null,
  destino_versao integer not null,
  confirmacao_hash text not null,
  expira_em timestamptz not null,
  usado_em timestamptz,
  criado_em timestamptz not null default now()
);

-- 9. Saques parciais e integrais da Loja (somente proprietário; trava contra dupla utilização com repasses)
create table if not exists saques_loja (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  solicitado_por uuid not null references usuarios(id),
  valor_centavos integer not null check (valor_centavos > 0),
  tarifa_centavos integer not null default 0 check (tarifa_centavos >= 0),
  chave_pix_cifrada text not null,
  chave_mascarada text not null,
  tipo_chave_pix text not null,
  provedor text not null default 'MERCADOPAGO_PAYOUTS',
  status text not null default 'SOLICITADO'
    check (status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO','PAGO','FALHOU','DEVOLVIDO','CANCELADO')),
  idempotencia text not null unique,
  provedor_lote_id text,
  provedor_transacao_id text,
  end_to_end_id text,
  comprovante text,
  simulado boolean not null default false,
  conciliacao_versao integer not null default 0,
  erro text,
  tentativas integer not null default 0,
  tentar_depois timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  pago_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists saques_loja_idx on saques_loja (loja_id, criado_em desc);
create index if not exists saques_loja_fila on saques_loja (status, tentar_depois, criado_em);

-- Vincula cada saque parcial/integral da loja aos repasses de origem, evitando duplicidade com baixa manual ou repasse automático
create table if not exists saques_loja_repasses (
  id uuid primary key default gen_random_uuid(),
  saque_loja_id uuid not null references saques_loja(id) on delete cascade,
  repasse_id uuid not null references repasses(id),
  valor_alocado_centavos integer not null check (valor_alocado_centavos > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index if not exists saques_loja_repasses_repasse on saques_loja_repasses (repasse_id, ativo);

-- 10. Extensão em saques_entregador para conciliação incerta, devolução bancária, provedor e modo simulado explícito
alter table saques_entregador
  add column if not exists provedor text not null default 'MERCADOPAGO_PAYOUTS',
  add column if not exists end_to_end_id text,
  add column if not exists comprovante text,
  add column if not exists simulado boolean not null default false,
  add column if not exists conciliacao_versao integer not null default 0;

alter table saques_entregador drop constraint if exists saques_entregador_status_check;
alter table saques_entregador add constraint saques_entregador_status_check
  check (status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO','PAGO','FALHOU','DEVOLVIDO','CANCELADO'));

-- 11. Baixas manuais externas conciliadas por identificador único de extrato (sem duplicar com envios pendentes)
create table if not exists baixas_manuais_externas (
  id uuid primary key default gen_random_uuid(),
  perfil text not null check (perfil in ('FUNDADOR_MENSALIDADE','FUNDADOR_COMISSAO','LOJA','ENTREGADOR')),
  referencia_alvo_id text not null,
  valor_centavos integer not null check (valor_centavos > 0),
  identificador_extrato text not null unique,
  comprovante text not null,
  autorizado_por uuid not null references usuarios(id),
  observacao text,
  criado_em timestamptz not null default now()
);

-- 12. Trilha de auditoria financeira imutável V7
create table if not exists auditoria_saques_v7 (
  id bigint generated always as identity primary key,
  entidade text not null check (entidade in ('FUNDADOR','LOJA','ENTREGADOR','CONTA_DESTINO','CONCILIACAO','BAIXA_MANUAL')),
  entidade_id text not null,
  ator_id uuid references usuarios(id),
  acao text not null,
  origem text,
  valor_centavos integer,
  destino_mascarado text,
  provedor text,
  identificador_externo text,
  detalhe jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_saques_v7_idx on auditoria_saques_v7 (entidade, entidade_id, criado_em desc);
