-- Pontos promocionais. Não representam centavos nem autorizam pagamentos.
create table rewards_niveis (
  ordem smallint primary key check (ordem between 1 and 4),
  nome text unique not null,
  minimo integer unique not null check (minimo >= 0 and (ordem <> 1 or minimo = 0)),
  multiplicador_bps integer not null check (multiplicador_bps between 10000 and 100000)
);
insert into rewards_niveis values
  (1,'Bronze',0,10000), (2,'Silver',100,10000), (3,'Gold',500,10000), (4,'Black',1000,10000);

create table rewards_contas (
  cliente_id uuid primary key references usuarios(id),
  codigo text unique not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
  indicado_por uuid references usuarios(id),
  indicado_em timestamptz,
  criado_em timestamptz not null default now(),
  check (cliente_id <> indicado_por)
);
create index rewards_indicados on rewards_contas(indicado_por) where indicado_por is not null;
create table rewards_lojas (loja_id uuid primary key references lojas(id));

create table rewards_campanhas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 3 and 72),
  tipo text not null check (tipo in ('COMPRA','PRIMEIRA','INDICACAO','PROMOCAO','PARCEIRA','META')),
  loja_id uuid references lojas(id),
  pontos integer not null check (pontos between 1 and 1000000),
  minimo_centavos integer not null check (minimo_centavos >= 0),
  meta integer not null check (meta between 1 and 10000),
  limite_cliente integer not null check (limite_cliente between 1 and 10000),
  limite_total integer not null check (limite_total between 1 and 10000000),
  dias_liberacao integer not null check (dias_liberacao between 0 and 365),
  dias_validade integer not null check (dias_validade between 1 and 3650),
  inicia_em timestamptz not null default now(),
  termina_em timestamptz,
  ativa boolean not null default true,
  check (termina_em is null or termina_em > inicia_em)
);
create index rewards_ativas on rewards_campanhas(tipo) where ativa;

-- O lojista continua controlando valor, validade, ativação e limite do cupom.
-- Desativar o benefício não transforma um cupom reservado em cupom público.
alter table cupons add column rewards_nivel smallint references rewards_niveis(ordem);
alter table cupons add column rewards_ativo boolean not null default false;
alter table usos_cupom add column rewards_nivel smallint references rewards_niveis(ordem);

create table rewards_estornos (
  pedido_id uuid primary key references pedidos(id),
  parcial boolean not null default false,
  criado_em timestamptz not null default now()
);

create table rewards_movimentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references usuarios(id),
  pedido_id uuid not null references pedidos(id),
  campanha_id uuid not null references rewards_campanhas(id),
  tipo text not null check (tipo in ('CREDITO','REVERSAO','EXPIRACAO')),
  valor integer not null check ((tipo='CREDITO' and valor>0) or (tipo<>'CREDITO' and valor<0)),
  origem text not null,
  status text not null check (status in ('PENDENTE','LIBERADO','REVERTIDO','EXPIRADO','EFETIVADO')),
  motivo text not null,
  chave text unique not null,
  criado_em timestamptz not null default now(),
  libera_em timestamptz not null,
  expira_em timestamptz not null check (expira_em > libera_em),
  unique (pedido_id,campanha_id,tipo)
);
create index rewards_extrato on rewards_movimentos(cliente_id,criado_em desc);
create index rewards_limite on rewards_movimentos(campanha_id,cliente_id) where tipo='CREDITO';
create index rewards_liberar on rewards_movimentos(libera_em) where status='PENDENTE';
create index rewards_expirar on rewards_movimentos(expira_em) where status in ('LIBERADO','PENDENTE');
create index rewards_pos_venda on solicitacoes_pos_venda(pedido_id,status) where tipo='DEVOLUCAO';

-- O saldo elegível ignora instantaneamente expirações, estornos e disputas,
-- mesmo quando a rotina de materialização dos movimentos ainda não rodou.
create view rewards_creditos as
select m.*,
  (p.status <> 'ENTREGUE' or p.teste or p.pago_em is null
    or exists (select 1 from rewards_estornos e where e.pedido_id=p.id and not e.parcial)
    or exists (select 1 from estornos e where e.pedido_id=p.id)
    or exists (select 1 from contestacoes_mp c where c.pedido_id=p.id and c.status='LOJA_DESFAVORAVEL')
    or exists (select 1 from solicitacoes_pos_venda s where s.pedido_id=p.id and s.tipo='DEVOLUCAO' and s.status='CONCLUIDA')
  ) as invalido,
  (exists (select 1 from contestacoes_mp c where c.pedido_id=p.id and c.status='ABERTA')
    or exists (select 1 from rewards_estornos e where e.pedido_id=p.id and e.parcial)
    or exists (select 1 from solicitacoes_pos_venda s where s.pedido_id=p.id and s.tipo='DEVOLUCAO' and s.status in ('ABERTA','APROVADA'))
  ) as bloqueado
from rewards_movimentos m join pedidos p on p.id=m.pedido_id
where m.tipo='CREDITO' and m.status in ('LIBERADO','PENDENTE');

create table rewards_auditoria (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id),
  acao text not null,
  dados jsonb not null,
  criado_em timestamptz not null default now()
);
create index rewards_auditoria_recente on rewards_auditoria(criado_em desc);

-- Apenas estrutura para análise futura. Nem o admin pode autorizar dinheiro nesta versão.
create table rewards_politicas_cashback (
  id uuid primary key default gen_random_uuid(),
  financiador_id uuid not null references lojas(id),
  percentual_bps integer not null check (percentual_bps between 1 and 10000),
  limite_pedido_centavos integer not null check (limite_pedido_centavos > 0),
  limite_cliente_centavos integer not null check (limite_cliente_centavos > 0),
  dias_liberacao integer not null check (dias_liberacao >= 0),
  dias_validade integer not null check (dias_validade > 0),
  ativa boolean not null default false check (not ativa)
);
create table rewards_produtos_cashback (
  politica_id uuid not null references rewards_politicas_cashback(id),
  produto_id uuid not null references produtos(id),
  primary key (politica_id,produto_id)
);
