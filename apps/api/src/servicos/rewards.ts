import type { Banco, Linha } from '../banco';
import { conflito, exigir, proibido } from '../erros';

async function conta(tx: Banco, clienteId: string) {
  await tx.query(`insert into rewards_contas (cliente_id)
    select id from usuarios where id=$1 and excluido_em is null on conflict do nothing`, [clienteId]);
  const [r] = await tx.query('select * from rewards_contas where cliente_id=$1 for update', [clienteId]);
  if (!r) throw proibido();
  return r;
}

async function saldo(banco: Banco, clienteId: string) {
  const [s] = await banco.query(`select
    coalesce(sum(valor) filter(where not bloqueado and status='LIBERADO' and libera_em<=now()),0) as disponivel,
    coalesce(sum(valor) filter(where bloqueado or status='PENDENTE' or libera_em>now()),0) as pendente,
    min(expira_em) as proxima
    from rewards_creditos where cliente_id=$1 and not invalido and expira_em>now()`, [clienteId]);
  const niveis = await banco.query('select * from rewards_niveis order by ordem');
  const nivel = niveis.filter(n => Number(s.disponivel) >= n.minimo).at(-1)!;
  return { disponivel: Number(s.disponivel), pendente: Number(s.pendente), proxima: s.proxima, nivel, niveis };
}

export async function validarBeneficio(tx: Banco, cupom: Linha, clienteId: string, habilitado: boolean) {
  if (!cupom.rewards_nivel) return;
  if (!habilitado || !cupom.rewards_ativo) throw conflito('Benefício do iLook Rewards indisponível.');
  const [parceira] = await tx.query(`select 1 from rewards_lojas r join lojas l on l.id=r.loja_id
    where r.loja_id=$1 and l.situacao='APROVADA' and not l.ficticia for share of r`, [cupom.loja_id]);
  if (!parceira || (await saldo(tx, clienteId)).nivel.ordem < cupom.rewards_nivel) {
    throw conflito('Este cupom é exclusivo de outro nível ou loja participante.');
  }
}

export async function auditar(tx: Banco, usuarioId: string, acao: string, dados: Linha) {
  await tx.query('insert into rewards_auditoria (usuario_id,acao,dados) values ($1,$2,$3)', [usuarioId, acao, JSON.stringify(dados)]);
}

/** O convite deve anteceder o primeiro pedido. Só contas anteriores podem indicar, o que impede ciclos. */
export async function indicar(banco: Banco, clienteId: string, codigo: unknown) {
  exigir(typeof codigo === 'string' && /^[A-Z0-9]{16}$/.test(codigo), 'Confira o código de indicação.');
  const aceita = await banco.transacao(async tx => {
    const eu = await conta(tx, clienteId);
    const [dono] = await tx.query(`select r.cliente_id from rewards_contas r
      join usuarios u on u.id=r.cliente_id join usuarios c on c.id=$2
      where r.codigo=$1 and u.excluido_em is null and u.criado_em<c.criado_em
        and not exists(select 1 from pedidos where cliente_id=$2 and not teste)`, [codigo, clienteId]);
    if (!dono || eu.indicado_por || dono.cliente_id === clienteId) {
      await auditar(tx, clienteId, 'INDICACAO_RECUSADA', {});
      return false;
    }
    await tx.query('update rewards_contas set indicado_por=$1,indicado_em=now() where cliente_id=$2', [dono.cliente_id, clienteId]);
    return true;
  });
  if (!aceita) throw conflito('Convite inválido ou prazo encerrado. O código deve ser usado uma única vez, antes do primeiro pedido.');
  return { ok: true };
}

/**
 * Chamado dentro da transação que confirma a entrega. Nem o subtotal nem a
 * identidade do beneficiário vêm do dispositivo. Campanhas são cumulativas.
 */
export async function creditarEntrega(tx: Banco, pedidoId: string) {
  const [p] = await tx.query(`select p.id,p.cliente_id,p.loja_id,p.criado_em,p.entregue_em,
      p.subtotal_centavos-coalesce(p.desconto_centavos,0) as base,l.dono_id,
      exists(select 1 from rewards_lojas where loja_id=p.loja_id) as parceira
    from pedidos p join lojas l on l.id=p.loja_id join usuarios u on u.id=p.cliente_id
    where p.id=$1 and not l.ficticia and not p.teste and p.status='ENTREGUE' and p.pago_em is not null
      and p.mp_pagamento_id is not null and p.entregue_em is not null and u.excluido_em is null
      and not exists(select 1 from rewards_estornos where pedido_id=p.id)
      and not exists(select 1 from estornos where pedido_id=p.id)
      and not exists(select 1 from contestacoes_mp where pedido_id=p.id and status='LOJA_DESFAVORAVEL')
      and not exists(select 1 from solicitacoes_pos_venda where pedido_id=p.id and tipo='DEVOLUCAO' and status='CONCLUIDA')
    for update of p`, [pedidoId]);
  if (!p || p.base <= 0) return;
  // Todas as campanhas da entrega são lançadas na mesma transação. Um reenvio
  // não deve reavaliar a compra com novas metas, vínculos de loja ou regras.
  const [avaliado] = await tx.query("select 1 from rewards_movimentos where pedido_id=$1 and tipo='CREDITO' limit 1", [pedidoId]);
  if (avaliado) return;
  const campanhas = await tx.query(`select * from rewards_campanhas where ativa and inicia_em<=$1 and (termina_em is null or termina_em>$1)
    and minimo_centavos<=$2 and (loja_id is null or (loja_id=$3 and $4)) and (tipo<>'PARCEIRA' or $4)
    order by id for update`, [p.entregue_em, p.base, p.loja_id, p.parceira]);
  if (!campanhas.length) return;
  const [membro] = await tx.query('select 1 from loja_membros where loja_id=$1 and usuario_id=$2', [p.loja_id, p.cliente_id]);
  if (membro || p.dono_id === p.cliente_id) {
    await auditar(tx, p.cliente_id, 'COMPRA_PROPRIA', { pedidoId });
    return;
  }
  const eu = await conta(tx, p.cliente_id);
  // Uma indicação não deve premiar o dono nem a equipe da própria loja.
  const [indicador] = eu.indicado_por ? await tx.query(`select u.id from usuarios u
    where u.id=$1 and u.excluido_em is null and u.id<>$2
      and not exists(select 1 from loja_membros where loja_id=$3 and usuario_id=u.id)`,
    [eu.indicado_por,p.dono_id,p.loja_id]) : [];
  // O histórico segue os mesmos critérios da compra elegível. Um reenvio
  // antigo não pode aproveitar uma compra posterior para alcançar uma meta.
  const [compras] = await tx.query(`select count(*)::int as total from pedidos p join lojas l on l.id=p.loja_id
    where p.cliente_id=$1 and not p.teste and not l.ficticia and p.status='ENTREGUE' and p.pago_em is not null
      and p.mp_pagamento_id is not null and p.entregue_em is not null
      and (p.entregue_em,p.numero)<=(select entregue_em,numero from pedidos where id=$2)
      and p.subtotal_centavos>coalesce(p.desconto_centavos,0) and l.dono_id<>p.cliente_id
      and not exists(select 1 from loja_membros where loja_id=p.loja_id and usuario_id=p.cliente_id)
      and not exists(select 1 from rewards_estornos where pedido_id=p.id)
      and not exists(select 1 from estornos where pedido_id=p.id)
      and not exists(select 1 from solicitacoes_pos_venda where pedido_id=p.id and tipo='DEVOLUCAO' and status='CONCLUIDA')
      and not exists(select 1 from contestacoes_mp where pedido_id=p.id and status='LOJA_DESFAVORAVEL')`, [p.cliente_id,p.id]);
  const niveis = new Map<string, number>();
  for (const c of campanhas) {
    const convite = c.tipo === 'INDICACAO';
    if ((c.tipo === 'PRIMEIRA' || convite) && compras.total !== 1) continue;
    if (c.tipo === 'META' && compras.total !== c.meta) continue;
    if (convite && (!indicador || !eu.indicado_em || eu.indicado_em > p.criado_em)) continue;
    if (convite) {
      const [concedido] = await tx.query(`select 1 from rewards_movimentos m join pedidos p on p.id=m.pedido_id
        where m.campanha_id=$1 and p.cliente_id=$2 and m.tipo='CREDITO' limit 1`, [c.id,p.cliente_id]);
      if (concedido) continue;
    }
    const clienteId = convite ? eu.indicado_por : p.cliente_id;
    const [limite] = await tx.query(`select count(*)::int as total, count(*) filter(where cliente_id=$2)::int as pessoais
      from rewards_movimentos where tipo='CREDITO' and campanha_id=$1`, [c.id, clienteId]);
    if (limite.total >= c.limite_total || limite.pessoais >= c.limite_cliente) continue;
    if (!niveis.has(clienteId)) niveis.set(clienteId, (await saldo(tx, clienteId)).nivel.multiplicador_bps);
    const valor = Math.floor(c.pontos * niveis.get(clienteId)! / 10000);
    await tx.query(`insert into rewards_movimentos
      (cliente_id,pedido_id,campanha_id,tipo,valor,origem,status,motivo,chave,libera_em,expira_em)
      values ($1,$2,$3,'CREDITO',$4,$5,$6,$7,$8,
        $9::timestamptz + $10::int * interval '1 day',
        $9::timestamptz + ($10::int+$11::int) * interval '1 day')
      on conflict do nothing`, [clienteId, pedidoId, c.id, valor, c.tipo, c.dias_liberacao ? 'PENDENTE' : 'LIBERADO',
      c.nome, `credito:${pedidoId}:${c.id}`, p.entregue_em, c.dias_liberacao, c.dias_validade]);
  }
}

/** Desativa o crédito e registra exatamente uma contrapartida na mesma transação. */
async function encerrar(tx: Banco, filtro: string, id: string, motivo: string, expirou = false) {
  await tx.query(`with baixas as (
    update rewards_movimentos set status=$2 where ${filtro} and status in ('LIBERADO','PENDENTE') returning *
  ) insert into rewards_movimentos(cliente_id,pedido_id,campanha_id,tipo,valor,origem,status,motivo,chave,libera_em,expira_em)
    select cliente_id,pedido_id,campanha_id,$3,-valor,origem,'EFETIVADO',$4,'baixa:'||chave,libera_em,expira_em from baixas`,
  [id, expirou ? 'EXPIRADO' : 'REVERTIDO', expirou ? 'EXPIRACAO' : 'REVERSAO', motivo]);
}

export async function reverterRewards(tx: Banco, pedidoId: string, motivo: string) {
  await encerrar(tx, 'pedido_id=$1', pedidoId, motivo);
}

export async function excluirRewards(tx: Banco, usuarioId: string) {
  await encerrar(tx, 'cliente_id=$1', usuarioId, 'Conta encerrada');
  await tx.query('update rewards_contas set indicado_por=null, indicado_em=null where indicado_por=$1', [usuarioId]);
  await tx.query('delete from rewards_contas where cliente_id=$1', [usuarioId]);
}

/** Um lote por minuto. Leituras individuais também regularizam o extrato do próprio consumidor. */
async function reconciliar(tx: Banco, clienteId?: string) {
  const lote = await tx.query(`select id,invalido,expira_em<=now() as expirou from rewards_creditos
    where ($1::uuid is null or cliente_id=$1)
      and (invalido or expira_em<=now() or (status='PENDENTE' and libera_em<=now() and not bloqueado))
    order by libera_em,id limit 200`, [clienteId ?? null]);
  for (const m of lote) {
    if (m.invalido || m.expirou) await encerrar(tx, 'id=$1', m.id, m.invalido ? 'Compra revertida' : 'Validade encerrada', !m.invalido);
    else await tx.query(`update rewards_movimentos set status='LIBERADO' where id=$1 and status='PENDENTE'`, [m.id]);
  }
}

export async function rotinaRewards(banco: Banco) {
  await banco.transacao(tx => reconciliar(tx));
}

export async function meusRewards(banco: Banco, clienteId: string) {
  return banco.transacao(async tx => {
    const eu = await conta(tx, clienteId);
    await reconciliar(tx, clienteId);
    const resumo = await saldo(tx, clienteId);
    const lojas = await tx.query(`select l.id,l.nome_fantasia as nome from lojas l join rewards_lojas r on r.loja_id=l.id
      where l.situacao='APROVADA' and not l.ficticia order by l.nome_fantasia limit 200`);
    const beneficios = await beneficiosElegiveis(tx, clienteId, undefined, resumo.nivel.ordem);
    const movimentos = await tx.query(`select m.id,m.valor,m.tipo,m.origem,m.motivo,m.criado_em,m.libera_em,m.expira_em,
      case when c.invalido then 'REVERTIDO' when c.expira_em<=now() then 'EXPIRADO'
        when c.bloqueado then 'EM_ANALISE' else m.status end as status
      from rewards_movimentos m left join rewards_creditos c on c.id=m.id
      where m.cliente_id=$1 order by m.criado_em desc,m.id desc limit 50`, [clienteId]);
    const campanhas = await tx.query(`select c.*,l.nome_fantasia as loja from rewards_campanhas c
      left join lojas l on l.id=c.loja_id where c.ativa and c.inicia_em<=now() and (c.termina_em is null or c.termina_em>now())
      and (c.loja_id is null or (l.situacao='APROVADA' and not l.ficticia and exists(select 1 from rewards_lojas where loja_id=c.loja_id)))
      and (select count(*) from rewards_movimentos m where m.campanha_id=c.id and m.tipo='CREDITO')<c.limite_total
      order by c.inicia_em desc limit 100`);
    const [anterior] = await tx.query('select id from pedidos where cliente_id=$1 and not teste limit 1', [clienteId]);
    return { ...resumo, codigo: eu.codigo, podeIndicar: !eu.indicado_por && !anterior, lojas, beneficios, movimentos, campanhas };
  });
}

export async function beneficiosElegiveis(tx: Banco, clienteId: string, lojaId?: string, nivel?: number) {
    const ordem = nivel ?? (await saldo(tx, clienteId)).nivel.ordem;
    return tx.query(`select c.loja_id,l.nome_fantasia as loja,c.codigo,c.valor,c.tipo,c.minimo_centavos,
      c.termina_em,c.rewards_nivel from cupons c join rewards_lojas r on r.loja_id=c.loja_id join lojas l on l.id=c.loja_id
      where c.ativo and c.rewards_ativo and c.rewards_nivel<=$1 and l.situacao='APROVADA' and not l.ficticia
      and ($3::uuid is null or c.loja_id=$3)
      and (c.inicia_em is null or c.inicia_em<=now()) and (c.termina_em is null or c.termina_em>now())
      and (c.limite_usos is null or (select count(*) from usos_cupom u where u.cupom_id=c.id)<c.limite_usos)
      and (c.limite_por_cliente is null or (select count(*) from usos_cupom u where u.cupom_id=c.id and u.cliente_id=$2)<c.limite_por_cliente)
      order by c.termina_em asc nulls last,c.id limit 100`, [ordem, clienteId, lojaId ?? null]);
}
