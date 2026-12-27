import type { Banco } from '../banco';
import { conflito, exigir, naoEncontrado } from '../erros';
import { avisarUsuario } from '../avisos/push';
import { ehUuid } from './lojas';
import { aplicar, executarEstorno, type Contexto } from './pedidos';

// ---------------------------------------------------------------- Sistema 02: SLA de resposta da loja

export type ConfigSlaLoja = {
  avisoMinutos: number;
  metaAceiteMinutos: number;
  limiteMinutos: number;
  autoCancelarVencido: boolean;
  atualizadoEm: string;
};

export async function obterConfigSlaLoja(banco: Banco): Promise<ConfigSlaLoja> {
  const [c] = await banco.query('select * from config_sla_loja where id=1');
  if (!c) return { avisoMinutos: 2, metaAceiteMinutos: 5, limiteMinutos: 10, autoCancelarVencido: false, atualizadoEm: new Date().toISOString() };
  return {
    avisoMinutos: Number(c.aviso_minutos),
    metaAceiteMinutos: Number(c.meta_aceite_minutos ?? 5),
    limiteMinutos: Number(c.limite_minutos),
    autoCancelarVencido: !!c.auto_cancelar_vencido,
    atualizadoEm: c.atualizado_em instanceof Date ? c.atualizado_em.toISOString() : String(c.atualizado_em),
  };
}

export async function atualizarConfigSlaLoja(banco: Banco, adminId: string, corpo: any): Promise<ConfigSlaLoja> {
  const aviso = Number(corpo?.avisoMinutos);
  const meta = corpo?.metaAceiteMinutos == null ? Math.min(Number(corpo?.limiteMinutos), Math.max(aviso, 5)) : Number(corpo.metaAceiteMinutos);
  const limite = Number(corpo?.limiteMinutos);
  const autoCancelar = corpo?.autoCancelarVencido === true;
  exigir(Number.isInteger(aviso) && aviso >= 1 && aviso <= 120, 'O aviso deve ficar entre 1 e 120 minutos.');
  exigir(Number.isInteger(meta) && meta >= aviso && meta <= 180, 'A meta de aceite deve ser maior ou igual ao aviso.');
  exigir(Number.isInteger(limite) && limite > aviso && limite <= 240, 'O limite deve ser maior que o aviso e até 240 minutos.');
  await banco.query(
    `insert into config_sla_loja (id, aviso_minutos, meta_aceite_minutos, limite_minutos, auto_cancelar_vencido, atualizado_por, atualizado_em)
     values (1, $1, $2, $3, $4, $5, now())
     on conflict (id) do update set aviso_minutos=$1, meta_aceite_minutos=$2, limite_minutos=$3, auto_cancelar_vencido=$4, atualizado_por=$5, atualizado_em=now()`,
    [aviso, meta, limite, autoCancelar, adminId],
  );
  return obterConfigSlaLoja(banco);
}

/**
 * Verifica pedidos PAGOS aguardando decisão da loja usando o relógio do servidor.
 * - Atingiu avisoMinutos: notifica a loja (uma única vez) e registra sla_aviso_enviado_em.
 * - Atingiu limiteMinutos: escala à Central de Emergência (uma única vez).
 * - Se autoCancelarVencido estiver explicitamente aprovado, recusa via `aplicar` sob bloqueio transacional,
 *   garantindo desfecho único com devolução de estoque, cupom, pontos e estorno.
 */
export async function verificarSlaLojas(ctx: Contexto, agora: Date = new Date()) {
  const cfg = await obterConfigSlaLoja(ctx.banco);
  const agoraIso = agora.toISOString();
  const avisados: string[] = [];
  const escalados: string[] = [];
  const cancelados: string[] = [];

  const pendentes = await ctx.banco.query(
    `select p.id, p.numero, p.loja_id, p.cliente_id, p.pago_em, p.sla_aviso_enviado_em, p.sla_escalado_em,
            l.dono_id, l.nome_fantasia
       from pedidos p join lojas l on l.id = p.loja_id
      where not p.teste and p.status = 'PAGO' and p.pago_em is not null
      order by p.pago_em asc limit 100`,
  );

  for (const p of pendentes) {
    const esperaMin = (agora.getTime() - new Date(p.pago_em).getTime()) / 60_000;
    if (esperaMin >= cfg.avisoMinutos && !p.sla_aviso_enviado_em) {
      const [marcado] = await ctx.banco.query(
        `update pedidos set sla_aviso_enviado_em = $2 where id = $1 and status = 'PAGO' and sla_aviso_enviado_em is null returning id`,
        [p.id, agoraIso],
      );
      if (marcado) {
        avisados.push(p.id);
        await avisarUsuario(
          ctx.banco,
          ctx.push,
          p.dono_id,
          {
            titulo: `Pedido #${p.numero} aguardando resposta`,
            texto: `O pedido #${p.numero} está pago há mais de ${cfg.avisoMinutos} minutos. Aceite ou recuse para evitar cancelamento.`,
            dados: { tipo: 'SLA_LOJA_AVISO', pedidoId: p.id, tela: 'lojista/pedidos' },
          },
          ctx.log,
          `sla-aviso:${p.id}`,
        );
      }
    }

    if (esperaMin >= cfg.limiteMinutos) {
      if (!p.sla_escalado_em) {
        const [marcado] = await ctx.banco.query(
          `update pedidos set sla_escalado_em = $2 where id = $1 and status = 'PAGO' and sla_escalado_em is null returning id`,
          [p.id, agoraIso],
        );
        if (marcado) {
          escalados.push(p.id);
          await registrarOuAtualizarAlerta(ctx.banco, {
            chaveOcorrencia: `PEDIDO_SEM_RESPOSTA:${p.id}`,
            tipo: 'PEDIDO_SEM_RESPOSTA',
            urgencia: 'CRITICA',
            pedidoId: p.id,
            lojaId: p.loja_id,
            titulo: `Pedido #${p.numero} sem resposta da loja`,
            resumo: `Loja ${p.nome_fantasia} não respondeu ao pedido pago há ${Math.floor(esperaMin)} min (limite ${cfg.limiteMinutos} min).`,
            proximaAcao: cfg.autoCancelarVencido
              ? 'Verificar estorno e acompanhar cliente.'
              : 'Contatar a loja imediatamente ou cancelar o pedido com estorno ao comprador.',
          });
          if (p.cliente_id) {
            await avisarUsuario(
              ctx.banco,
              ctx.push,
              p.cliente_id,
              {
                titulo: `Atualização do pedido #${p.numero}`,
                texto: 'A loja demorou para confirmar seu pedido. Nossa equipe já foi acionada e você pode cancelar se preferir.',
                dados: { tipo: 'SLA_CLIENTE_AVISO', pedidoId: p.id, tela: 'pedido' },
              },
              ctx.log,
              `sla-cliente:${p.id}`,
            );
          }
        }
      }

      if (cfg.autoCancelarVencido) {
        let estornarPedidoId: string | undefined;
        await ctx.banco.transacao(async (tx) => {
          const [travado] = await tx.query('select * from pedidos where id=$1 for update', [p.id]);
          if (!travado || travado.status !== 'PAGO') return;
          const depois = await aplicar(ctx, tx, travado, 'RECUSADO', 'SISTEMA');
          await tx.query('update pedidos set cancelamento_motivo=$2 where id=$1', [p.id, 'LOJA_SEM_RESPOSTA_SLA']);
          estornarPedidoId = depois.estornar;
          cancelados.push(p.id);
        });
        if (estornarPedidoId) await executarEstorno(ctx, estornarPedidoId);
      }
    }
  }

  return { config: cfg, avisados, escalados, cancelados };
}

// ---------------------------------------------------------------- Sistema 01: Central de emergência operacional

type NovoAlerta = {
  chaveOcorrencia: string;
  tipo: 'PEDIDO_SEM_RESPOSTA' | 'ESTORNO_FALHO' | 'ENTREGA_PARADA' | 'CONTESTACAO' | 'DIVERGENCIA_FINANCEIRA' | 'CONFLITO_ESTOQUE';
  urgencia: 'CRITICA' | 'ALTA' | 'MEDIA';
  pedidoId?: string | null;
  lojaId?: string | null;
  titulo: string;
  resumo: string;
  proximaAcao: string;
};

export async function registrarOuAtualizarAlerta(banco: Banco, a: NovoAlerta) {
  const [r] = await banco.query(
    `insert into alertas_operacionais (chave_ocorrencia, tipo, urgencia, pedido_id, loja_id, titulo, resumo, proxima_acao)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (chave_ocorrencia) do update set
       urgencia = excluded.urgencia,
       titulo = excluded.titulo,
       resumo = excluded.resumo,
       proxima_acao = excluded.proxima_acao,
       atualizado_em = now()
     returning *`,
    [a.chaveOcorrencia, a.tipo, a.urgencia, a.pedidoId ?? null, a.lojaId ?? null, a.titulo, a.resumo, a.proximaAcao],
  );
  return r;
}

/**
 * Sincroniza alertas persistidos a partir dos incidentes reais no banco (estornos com falha,
 * contestações abertas e entregas com problema/paradas) para que nada se perca após reinício.
 */
export async function sincronizarAlertasOperacionais(banco: Banco) {
  const estornos = await banco.query(
    `select e.pedido_id, e.valor_centavos, e.erro, p.numero, p.loja_id, l.nome_fantasia
       from estornos e join pedidos p on p.id = e.pedido_id join lojas l on l.id = p.loja_id
      where e.status = 'FALHOU' and not p.teste`,
  );
  for (const e of estornos) {
    await registrarOuAtualizarAlerta(banco, {
      chaveOcorrencia: `ESTORNO_FALHO:${e.pedido_id}`,
      tipo: 'ESTORNO_FALHO',
      urgencia: 'CRITICA',
      pedidoId: e.pedido_id,
      lojaId: e.loja_id,
      titulo: `Estorno falhou no pedido #${e.numero}`,
      resumo: `Loja ${e.nome_fantasia}. Erro: ${e.erro ?? 'falha no provedor'}.`,
      proximaAcao: 'Conferir conciliação no Mercado Pago e reprocessar via /admin/estornos/:pedidoId/tentar.',
    });
  }

  const entregas = await banco.query(
    `select p.id, p.numero, p.loja_id, p.status, l.nome_fantasia
       from pedidos p join lojas l on l.id = p.loja_id
      where not p.teste and p.status = 'PROBLEMA_NA_ENTREGA'`,
  );
  for (const e of entregas) {
    await registrarOuAtualizarAlerta(banco, {
      chaveOcorrencia: `ENTREGA_PARADA:${e.id}`,
      tipo: 'ENTREGA_PARADA',
      urgencia: 'CRITICA',
      pedidoId: e.id,
      lojaId: e.loja_id,
      titulo: `Problema na entrega do pedido #${e.numero}`,
      resumo: `Pedido da loja ${e.nome_fantasia} entrou em PROBLEMA_NA_ENTREGA.`,
      proximaAcao: 'Contatar entregador e comprador; retomar rota, confirmar entrega revisada ou cancelar com estorno.',
    });
  }

  const contestacoes = await banco.query(
    `select c.id, c.mp_caso_id, c.pedido_id, p.numero, p.loja_id, l.nome_fantasia
       from contestacoes_mp c left join pedidos p on p.id = c.pedido_id left join lojas l on l.id = p.loja_id
      where c.status = 'ABERTA'`,
  );
  for (const c of contestacoes) {
    await registrarOuAtualizarAlerta(banco, {
      chaveOcorrencia: `CONTESTACAO:${c.mp_caso_id}`,
      tipo: 'CONTESTACAO',
      urgencia: 'ALTA',
      pedidoId: c.pedido_id ?? null,
      lojaId: c.loja_id ?? null,
      titulo: `Contestação aberta ${c.numero ? `no pedido #${c.numero}` : c.mp_caso_id}`,
      resumo: `Caso ${c.mp_caso_id}${c.nome_fantasia ? ` · loja ${c.nome_fantasia}` : ''}. Repasse bloqueado até desfecho.`,
      proximaAcao: 'Reunir comprovantes de entrega e responder dentro do prazo no provedor.',
    });
  }
}

export async function listarCentralEmergencia(
  banco: Banco,
  filtros: { status?: string; urgencia?: string; tipo?: string; lojaId?: string } = {},
) {
  await sincronizarAlertasOperacionais(banco);
  const conds: string[] = [];
  const params: any[] = [];
  if (filtros.status && ['ABERTO', 'EM_ATENDIMENTO', 'RESOLVIDO'].includes(filtros.status)) {
    params.push(filtros.status);
    conds.push(`a.status = $${params.length}`);
  } else {
    conds.push(`a.status in ('ABERTO','EM_ATENDIMENTO')`);
  }
  if (filtros.urgencia && ['CRITICA', 'ALTA', 'MEDIA'].includes(filtros.urgencia)) {
    params.push(filtros.urgencia);
    conds.push(`a.urgencia = $${params.length}`);
  }
  if (filtros.tipo) {
    params.push(filtros.tipo);
    conds.push(`a.tipo = $${params.length}`);
  }
  if (filtros.lojaId && ehUuid(filtros.lojaId)) {
    params.push(filtros.lojaId);
    conds.push(`a.loja_id = $${params.length}`);
  }
  const where = conds.length ? `where ${conds.join(' and ')}` : '';
  return banco.query(
    `select a.*, p.numero as pedido_numero, p.status as pedido_status, l.nome_fantasia as loja_nome,
            ur.nome as responsavel_nome, ures.nome as resolvido_por_nome,
            extract(epoch from (now() - a.criado_em))::int as espera_segundos
       from alertas_operacionais a
       left join pedidos p on p.id = a.pedido_id
       left join lojas l on l.id = a.loja_id
       left join usuarios ur on ur.id = a.responsavel_id
       left join usuarios ures on ures.id = a.resolvido_por
       ${where}
      order by case a.urgencia when 'CRITICA' then 1 when 'ALTA' then 2 else 3 end, a.criado_em asc
      limit 100`,
    params,
  );
}

/**
 * Permite a um operador assumir um alerta com controle de concorrência (evita dois operadores
 * sobrescreverem silenciosamente o atendimento do mesmo incidente).
 */
export async function assumirAlerta(banco: Banco, adminId: string, alertaId: string, versaoEsperada?: number) {
  exigir(ehUuid(alertaId), 'Alerta inválido.');
  return banco.transacao(async (tx) => {
    const [a] = await tx.query('select * from alertas_operacionais where id=$1 for update', [alertaId]);
    if (!a) throw naoEncontrado('Alerta não encontrado.');
    if (a.status === 'RESOLVIDO') throw conflito('Este alerta já foi resolvido.');
    if (versaoEsperada != null && Number(a.versao) !== Number(versaoEsperada)) {
      throw conflito('Este alerta foi atualizado por outro operador. Recarregue antes de assumir.');
    }
    if (a.responsavel_id && a.responsavel_id !== adminId) {
      throw conflito('Outro operador já assumiu este alerta.');
    }
    const [atualizado] = await tx.query(
      `update alertas_operacionais
          set status='EM_ATENDIMENTO', responsavel_id=$2, assumido_em=coalesce(assumido_em, now()),
              versao=versao+1, atualizado_em=now()
        where id=$1 returning *`,
      [alertaId, adminId],
    );
    await tx.query(
      `insert into auditoria_alertas_operacionais (alerta_id, ator_id, acao, resultado) values ($1, $2, 'ASSUMIR', 'EM_ATENDIMENTO')`,
      [alertaId, adminId],
    );
    return atualizado;
  });
}

export async function resolverAlerta(
  banco: Banco,
  adminId: string,
  alertaId: string,
  motivoBruto: unknown,
  versaoEsperada?: number,
) {
  exigir(ehUuid(alertaId), 'Alerta inválido.');
  const motivo = typeof motivoBruto === 'string' ? motivoBruto.trim() : '';
  exigir(motivo.length >= 10 && motivo.length <= 500, 'Informe uma justificativa clara (10 a 500 caracteres).');
  return banco.transacao(async (tx) => {
    const [a] = await tx.query('select * from alertas_operacionais where id=$1 for update', [alertaId]);
    if (!a) throw naoEncontrado('Alerta não encontrado.');
    if (a.status === 'RESOLVIDO') throw conflito('Este alerta já foi resolvido.');
    if (versaoEsperada != null && Number(a.versao) !== Number(versaoEsperada)) {
      throw conflito('Este alerta foi atualizado por outro operador. Recarregue antes de resolver.');
    }
    if (a.responsavel_id && a.responsavel_id !== adminId) {
      throw conflito('Este alerta está em atendimento por outro operador.');
    }
    // Nunca marcar obrigação financeira (estorno falho) como resolvida enquanto o estorno continuar falho.
    if (a.tipo === 'ESTORNO_FALHO' && a.pedido_id) {
      const [est] = await tx.query('select status from estornos where pedido_id=$1', [a.pedido_id]);
      if (est && est.status !== 'FEITO') {
        throw conflito('O estorno ainda não está confirmado como FEITO. Resolva o estorno antes de encerrar este alerta.');
      }
    }
    const [atualizado] = await tx.query(
      `update alertas_operacionais
          set status='RESOLVIDO', resolvido_por=$2, resolvido_em=now(), motivo_resolucao=$3,
              versao=versao+1, atualizado_em=now()
        where id=$1 returning *`,
      [alertaId, adminId, motivo],
    );
    await tx.query(
      `insert into auditoria_alertas_operacionais (alerta_id, ator_id, acao, motivo, resultado) values ($1, $2, 'RESOLVER', $3, 'RESOLVIDO')`,
      [alertaId, adminId, motivo],
    );
    return atualizado;
  });
}

// ---------------------------------------------------------------- Sistema 03: Estoque inteligente (balcão x app)

/**
 * Baixa rápida de venda física no balcão (ou pausa imediata da variante) sob trava transacional.
 * Impede saldo negativo e atualiza `ultima_sincronizacao_estoque_em` da loja.
 */
export async function registrarVendaBalcao(
  banco: Banco,
  lojaId: string,
  usuarioId: string,
  produtoId: string,
  corpo: { variacao?: unknown; quantidade?: unknown; pausarVariante?: unknown },
) {
  exigir(ehUuid(produtoId), 'Produto inválido.');
  const variacao = typeof corpo?.variacao === 'string' && corpo.variacao.trim() ? corpo.variacao.trim() : null;
  const pausar = corpo?.pausarVariante === true;
  const quantidade = pausar ? 0 : Number(corpo?.quantidade ?? 1);
  if (!pausar) exigir(Number.isInteger(quantidade) && quantidade >= 1 && quantidade <= 1000, 'Quantidade inválida.');

  return banco.transacao(async (tx) => {
    const [p] = await tx.query('select * from produtos where id=$1 and loja_id=$2 for update', [produtoId, lojaId]);
    if (!p) throw naoEncontrado('Produto não encontrado nesta loja.');
    exigir(!!p.estoque_controlado, 'Ative o controle de estoque neste produto para registrar baixa de balcão.');

    const vars: Record<string, number> =
      p.estoque_variacoes && typeof p.estoque_variacoes === 'object' ? { ...p.estoque_variacoes } : {};
    let novoSaldo: number;
    let disponivel = !!p.disponivel;
    let pausadoPorEstoque = !!p.pausado_por_estoque;

    if (variacao) {
      if (!Object.prototype.hasOwnProperty.call(vars, variacao)) throw naoEncontrado('Variação não encontrada no estoque deste produto.');
      const atual = Number(vars[variacao] ?? 0);
      if (pausar) {
        vars[variacao] = 0;
        novoSaldo = 0;
      } else {
        if (atual < quantidade) throw conflito(`Saldo insuficiente na variação ${variacao} (disponível: ${atual}).`);
        vars[variacao] = atual - quantidade;
        novoSaldo = vars[variacao];
      }
      const totalRestante = Object.values(vars).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0);
      if (totalRestante === 0 && disponivel) {
        disponivel = false;
        pausadoPorEstoque = true;
      }
      await tx.query(
        `update produtos set estoque_variacoes=$2, disponivel=$3, pausado_por_estoque=$4, atualizado_em=now() where id=$1`,
        [p.id, JSON.stringify(vars), disponivel, pausadoPorEstoque],
      );
    } else {
      const atual = Number(p.estoque ?? 0);
      if (pausar) {
        novoSaldo = 0;
        disponivel = false;
        pausadoPorEstoque = true;
      } else {
        if (atual < quantidade) throw conflito(`Saldo insuficiente no estoque (disponível: ${atual}).`);
        novoSaldo = atual - quantidade;
        if (novoSaldo === 0 && disponivel) {
          disponivel = false;
          pausadoPorEstoque = true;
        }
      }
      await tx.query(
        `update produtos set estoque=$2, disponivel=$3, pausado_por_estoque=$4, atualizado_em=now() where id=$1`,
        [p.id, novoSaldo, disponivel, pausadoPorEstoque],
      );
    }

    await tx.query('update lojas set ultima_sincronizacao_estoque_em=now() where id=$1', [lojaId]);
    if (quantidade > 0 || pausar) {
      await tx.query(
        `insert into baixas_balcao (loja_id, produto_id, variacao, quantidade, origem, registrado_por)
         values ($1, $2, $3, $4, $5, $6)`,
        [lojaId, p.id, variacao, pausar ? 1 : quantidade, pausar ? 'PAUSA_IMEDIATA' : 'BALCAO', usuarioId],
      );
    }
    return { produtoId: p.id, variacao, saldoRestante: novoSaldo, disponivel, pausadoPorEstoque };
  });
}

// ---------------------------------------------------------------- Sistema 05 / Seção 19.2: Painel exclusivo do fundador

const CATEGORIAS_DESPESA = [
  'TARIFA_PROVEDOR',
  'SUBSIDIO_FRETE_PLATAFORMA',
  'DESCONTO_PLATAFORMA',
  'PERDA',
  'MIDIA',
  'INFRAESTRUTURA',
  'SUPORTE',
  'TRIBUTO',
  'OUTROS',
] as const;

export async function registrarDespesaOperacional(banco: Banco, adminId: string, corpo: any) {
  exigir(CATEGORIAS_DESPESA.includes(corpo?.categoria), 'Categoria de despesa inválida.');
  exigir(corpo?.tipo === 'VARIAVEL' || corpo?.tipo === 'FIXA', 'Tipo deve ser VARIAVEL ou FIXA.');
  const valor = Number(corpo?.valorCentavos);
  exigir(Number.isInteger(valor) && valor > 0, 'Valor em centavos inválido.');
  const descricao = typeof corpo?.descricao === 'string' ? corpo.descricao.trim().slice(0, 500) : '';
  const competencia = typeof corpo?.competencia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(corpo.competencia)
    ? corpo.competencia
    : new Date().toISOString().slice(0, 10);
  const pedidoId = ehUuid(corpo?.pedidoId) ? corpo.pedidoId : null;
  const lojaId = ehUuid(corpo?.lojaId) ? corpo.lojaId : null;

  const [r] = await banco.query(
    `insert into despesas_operacionais (pedido_id, loja_id, categoria, tipo, valor_centavos, descricao, competencia, registrado_por)
     values ($1, $2, $3, $4, $5, $6, $7::date, $8) returning *`,
    [pedidoId, lojaId, corpo.categoria, corpo.tipo, valor, descricao, competencia, adminId],
  );
  return r;
}

export type FiltrosFundador = {
  de?: string;
  ate?: string;
  cidadeIbge?: string;
  lojaId?: string;
  modalidade?: string;
};

/**
 * Painel exclusivo do fundador (seção 19.2).
 * Restrito ao administrador. Exclui pedidos de teste/ativação.
 * Separa GMV, repasse de lojas, frete/entregadores e receita própria do iLook.
 */
export async function painelFundador(banco: Banco, filtros: FiltrosFundador = {}) {
  const dataValida = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
  // Referência em America/Sao_Paulo
  const hojeSp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const de = dataValida(filtros.de) ?? hojeSp;
  const ate = dataValida(filtros.ate) ?? hojeSp;
  exigir(de <= ate, 'Data inicial deve ser anterior ou igual à final.');

  const conds: string[] = [
    'not p.teste',
    `(p.criado_em at time zone 'America/Sao_Paulo')::date >= $1::date`,
    `(p.criado_em at time zone 'America/Sao_Paulo')::date <= $2::date`,
  ];
  const params: any[] = [de, ate];
  if (filtros.lojaId && ehUuid(filtros.lojaId)) {
    params.push(filtros.lojaId);
    conds.push(`p.loja_id = $${params.length}`);
  }
  if (filtros.cidadeIbge && /^\d{7}$/.test(filtros.cidadeIbge)) {
    params.push(filtros.cidadeIbge);
    conds.push(`l.municipio_ibge = $${params.length}`);
  }
  if (filtros.modalidade && ['ENTREGA', 'RETIRADA', 'TRANSPORTADORA'].includes(filtros.modalidade)) {
    params.push(filtros.modalidade);
    conds.push(`p.tipo_entrega = $${params.length}`);
  }
  const wherePedidos = conds.join(' and ');

  const pedidos = await banco.query(
    `select p.id, p.numero, p.loja_id, p.cliente_id, p.status, p.tipo_entrega, p.itens,
            p.subtotal_centavos, p.desconto_centavos, p.taxa_entrega_centavos, p.total_centavos,
            p.comissao_bps, p.taxa_pagamento_online_bps, p.acrescimo_entregador_centavos,
            p.pago_em, p.entregue_em, p.criado_em, p.cancelamento_motivo, p.endereco
       from pedidos p join lojas l on l.id = p.loja_id
      where ${wherePedidos}`,
    params,
  );

  let mercadoriaBrutaCentavos = 0;
  let descontosCentavos = 0;
  let mercadoriaLiquidaCentavos = 0;
  let freteClientesCentavos = 0;
  let totalPagoClientesCentavos = 0;

  let repasseLojasCentavos = 0;
  let repasseEntregadoresCentavos = 0;
  let comissoesPrevistasCentavos = 0;
  let comissoesConfirmadasCentavos = 0;
  let comissoesRevertidasCentavos = 0;
  let taxaOnlineConfirmadaCentavos = 0;

  let pedidosTotal = pedidos.length;
  let pedidosPagosOuAlem = 0;
  let pedidosEntregues = 0;
  let pedidosEmAndamento = 0;
  let pedidosCanceladosOuRecusados = 0;
  let cancelamentosCentavos = 0;
  const motivosCancelamento: Record<string, number> = {};

  const produtosMap = new Map<string, { nome: string; quantidade: number; valorCentavos: number }>();
  const tamanhosMap = new Map<string, number>();
  const bairrosMap = new Map<string, { tentativas: number; concluidos: number }>();
  const clientesComPedidoValido = new Set<string>();
  const lojasComVenda = new Set<string>();
  const pedidoIdsValidos: string[] = [];

  for (const p of pedidos) {
    const subtotal = Number(p.subtotal_centavos) || 0;
    const desconto = Number(p.desconto_centavos) || 0;
    const mercLiquida = Math.max(0, subtotal - desconto);
    const frete = Number(p.taxa_entrega_centavos) || 0;
    const total = Number(p.total_centavos) || 0;
    const acrescimoLoja = Number(p.acrescimo_entregador_centavos) || 0;
    const comissao = Math.round((mercLiquida * (Number(p.comissao_bps) || 0)) / 10_000);
    const taxaOnline = Math.round((total * (Number(p.taxa_pagamento_online_bps) || 0)) / 10_000);

    const bairro = typeof p.endereco?.bairro === 'string' && p.endereco.bairro.trim() ? p.endereco.bairro.trim() : 'Não informado';
    const bAtual = bairrosMap.get(bairro) ?? { tentativas: 0, concluidos: 0 };
    bAtual.tentativas += 1;

    if (['CANCELADO', 'RECUSADO', 'PAGAMENTO_RECUSADO'].includes(p.status)) {
      pedidosCanceladosOuRecusados += 1;
      const motivo = p.cancelamento_motivo || p.status;
      motivosCancelamento[motivo] = (motivosCancelamento[motivo] ?? 0) + 1;
      if (p.pago_em) {
        cancelamentosCentavos += total;
        comissoesRevertidasCentavos += comissao;
      }
      bairrosMap.set(bairro, bAtual);
      continue;
    }

    if (p.status === 'AGUARDANDO_PAGAMENTO') {
      pedidosEmAndamento += 1;
      bairrosMap.set(bairro, bAtual);
      continue;
    }

    // Pedido pago confirmado (em andamento ou entregue)
    pedidosPagosOuAlem += 1;
    pedidoIdsValidos.push(p.id);
    if (p.cliente_id) clientesComPedidoValido.add(p.cliente_id);
    lojasComVenda.add(p.loja_id);

    mercadoriaBrutaCentavos += subtotal;
    descontosCentavos += desconto;
    mercadoriaLiquidaCentavos += mercLiquida;
    freteClientesCentavos += frete;
    totalPagoClientesCentavos += total;

    const parteEntregador = p.tipo_entrega === 'ENTREGA' ? frete + acrescimoLoja : 0;
    const parteLoja = p.tipo_entrega === 'TRANSPORTADORA'
      ? mercLiquida - comissao - taxaOnline + frete
      : mercLiquida - comissao - taxaOnline - acrescimoLoja;

    repasseLojasCentavos += parteLoja;
    repasseEntregadoresCentavos += parteEntregador;

    if (p.status === 'ENTREGUE') {
      pedidosEntregues += 1;
      comissoesConfirmadasCentavos += comissao;
      taxaOnlineConfirmadaCentavos += taxaOnline;
      bAtual.concluidos += 1;
    } else {
      pedidosEmAndamento += 1;
      comissoesPrevistasCentavos += comissao;
    }
    bairrosMap.set(bairro, bAtual);

    const itens: any[] = Array.isArray(p.itens) ? p.itens : [];
    for (const i of itens) {
      const qtd = Number(i.quantidade) || 0;
      const val = (Number(i.precoCentavos) || 0) * qtd;
      const atual = produtosMap.get(i.produtoId) ?? { nome: String(i.nome ?? 'Peça'), quantidade: 0, valorCentavos: 0 };
      atual.quantidade += qtd;
      atual.valorCentavos += val;
      produtosMap.set(i.produtoId, atual);
      if (i.variacao) {
        const v = String(i.variacao).trim();
        tamanhosMap.set(v, (tamanhosMap.get(v) ?? 0) + qtd);
      }
    }
  }

  // Mensalidades efetivamente aprovadas no período
  const [mensalidades] = await banco.query(
    `select coalesce(sum(a.valor_centavos), 0)::bigint as total_centavos
       from faturas_assinatura f join assinaturas_loja a on a.mp_assinatura_id = f.mp_assinatura_id
      where f.status = 'approved'
        and (f.atualizado_em at time zone 'America/Sao_Paulo')::date >= $1::date
        and (f.atualizado_em at time zone 'America/Sao_Paulo')::date <= $2::date`,
    [de, ate],
  );
  const mensalidadesCentavos = Number(mensalidades?.total_centavos ?? 0);

  // Estornos efetivados no período
  const [estornosRes] = await banco.query(
    `select coalesce(sum(e.valor_centavos), 0)::bigint as total_centavos, count(*)::int as qtd
       from estornos e join pedidos p on p.id = e.pedido_id
      where not p.teste and e.status = 'FEITO'
        and (e.atualizado_em at time zone 'America/Sao_Paulo')::date >= $1::date
        and (e.atualizado_em at time zone 'America/Sao_Paulo')::date <= $2::date`,
    [de, ate],
  );

  // Repasses por situação
  const repassesResumo = await banco.query(
    `select status, count(*)::int as qtd, coalesce(sum(valor_centavos), 0)::bigint as total_centavos
       from repasses group by status`,
  );
  const repassesPorStatus = Object.fromEntries(
    repassesResumo.map((r) => [r.status, { qtd: r.qtd, totalCentavos: Number(r.total_centavos) }]),
  );

  // Despesas operacionais (apenas custos da plataforma; subsídios da loja nunca entram aqui)
  const despesas = await banco.query(
    `select categoria, tipo, coalesce(sum(valor_centavos), 0)::bigint as total_centavos
       from despesas_operacionais
      where competencia >= $1::date and competencia <= $2::date
      group by categoria, tipo`,
    [de, ate],
  );
  let despesasVariaveisCentavos = 0;
  let despesasFixasCentavos = 0;
  const despesasPorCategoria: Record<string, number> = {};
  for (const d of despesas) {
    const v = Number(d.total_centavos) || 0;
    if (d.tipo === 'VARIAVEL') despesasVariaveisCentavos += v;
    else despesasFixasCentavos += v;
    despesasPorCategoria[d.categoria] = (despesasPorCategoria[d.categoria] ?? 0) + v;
  }

  // Receita própria do iLook (NÃO soma repasse de lojas nem ganho de entregadores!)
  const comissoesTotaisAtivas = comissoesConfirmadasCentavos + comissoesPrevistasCentavos;
  const receitaPropriaPedidosCentavos = comissoesTotaisAtivas + taxaOnlineConfirmadaCentavos;
  const receitaPropriaBrutaCentavos = receitaPropriaPedidosCentavos + mensalidadesCentavos;
  const contribuicaoPedidosCentavos = receitaPropriaPedidosCentavos - despesasVariaveisCentavos;
  const contribuicaoAntesFixosCentavos = receitaPropriaBrutaCentavos - despesasVariaveisCentavos;
  const resultadoLiquidoEstimadoCentavos = contribuicaoAntesFixosCentavos - despesasFixasCentavos;
  const margemLiquidaPercentual =
    receitaPropriaBrutaCentavos > 0
      ? Number(((resultadoLiquidoEstimadoCentavos / receitaPropriaBrutaCentavos) * 100).toFixed(2))
      : null;

  // Operação: lojas e entregadores
  const [opLojas] = await banco.query(
    `select count(*)::int as cadastradas,
            count(*) filter (where situacao='APROVADA' and aberta)::int as abertas
       from lojas where not ficticia`,
  );
  const [opEntregadores] = await banco.query(
    `select count(*)::int as cadastrados,
            count(*) filter (where situacao='APROVADO' and disponivel)::int as online
       from entregadores`,
  );
  const [alertasAbertos] = await banco.query(
    `select count(*)::int as total from alertas_operacionais where status in ('ABERTO','EM_ATENDIMENTO')`,
  );

  // Recorrência: clientes com pedido válido no período que já tinham pedido ENTREGUE antes de `de`
  let clientesRecorrentes = 0;
  if (clientesComPedidoValido.size > 0) {
    const [rec] = await banco.query(
      `select count(distinct cliente_id)::int as total
         from pedidos
        where not teste and status = 'ENTREGUE'
          and cliente_id = any($1::uuid[])
          and (criado_em at time zone 'America/Sao_Paulo')::date < $2::date`,
      [[...clientesComPedidoValido], de],
    );
    clientesRecorrentes = Number(rec?.total ?? 0);
  }

  return {
    atualizadoEm: new Date().toISOString(),
    fuso: 'America/Sao_Paulo',
    periodo: { de, ate },
    filtros: {
      cidadeIbge: filtros.cidadeIbge ?? null,
      lojaId: filtros.lojaId ?? null,
      modalidade: filtros.modalidade ?? null,
    },
    vendas: {
      mercadoriaBrutaCentavos,
      descontosCentavos,
      mercadoriaLiquidaCentavos,
      freteClientesCentavos,
      totalPagoClientesCentavos,
      cancelamentosCentavos,
      estornosFeitosCentavos: Number(estornosRes?.total_centavos ?? 0),
      estornosFeitosQtd: Number(estornosRes?.qtd ?? 0),
    },
    destinacao: {
      lojasCentavos: repasseLojasCentavos,
      entregadoresCentavos: repasseEntregadoresCentavos,
      plataformaBrutaCentavos: receitaPropriaBrutaCentavos,
    },
    receitaPropria: {
      comissoesPrevistasCentavos,
      comissoesConfirmadasCentavos,
      comissoesRevertidasCentavos,
      taxaOnlineConfirmadaCentavos,
      mensalidadesCentavos,
      totalBrutoCentavos: receitaPropriaBrutaCentavos,
    },
    repasses: repassesPorStatus,
    despesas: {
      variaveisCentavos: despesasVariaveisCentavos,
      fixasCentavos: despesasFixasCentavos,
      totalCentavos: despesasVariaveisCentavos + despesasFixasCentavos,
      porCategoria: despesasPorCategoria,
    },
    resultado: {
      contribuicaoPedidosCentavos,
      contribuicaoAntesFixosCentavos,
      resultadoLiquidoEstimadoCentavos,
      margemLiquidaPercentual,
      observacao:
        receitaPropriaBrutaCentavos <= 0
          ? 'sem base'
          : despesas.length === 0
            ? 'Sem despesas operacionais lançadas no período; resultado é estimativa parcial.'
            : null,
    },
    operacao: {
      lojasCadastradas: Number(opLojas?.cadastradas ?? 0),
      lojasAbertas: Number(opLojas?.abertas ?? 0),
      lojasComVendas: lojasComVenda.size,
      entregadoresCadastrados: Number(opEntregadores?.cadastrados ?? 0),
      entregadoresOnline: Number(opEntregadores?.online ?? 0),
      pedidosTotal,
      pedidosPagos: pedidosPagosOuAlem,
      pedidosEntregues,
      pedidosEmAndamento,
      pedidosCanceladosOuRecusados,
      motivosCancelamento,
      alertasEmergenciaAbertos: Number(alertasAbertos?.total ?? 0),
    },
    demanda: {
      produtosMaisVendidos: [...produtosMap.values()].sort((a, b) => b.quantidade - a.quantidade).slice(0, 10),
      tamanhosMaisProcurados: [...tamanhosMap.entries()]
        .map(([variacao, quantidade]) => ({ variacao, quantidade }))
        .sort((a, b) => b.quantidade - a.quantidade)
        .slice(0, 10),
      bairros: [...bairrosMap.entries()]
        .map(([bairro, dados]) => ({ bairro, ...dados }))
        .sort((a, b) => b.tentativas - a.tentativas)
        .slice(0, 10),
    },
    conversaoEFidelidade: {
      pedidosCriados: pedidosTotal,
      pedidosPagos: pedidosPagosOuAlem,
      pedidosEntregues,
      taxaPagamentoPercentual: pedidosTotal > 0 ? Number(((pedidosPagosOuAlem / pedidosTotal) * 100).toFixed(2)) : null,
      taxaConclusaoPercentual: pedidosPagosOuAlem > 0 ? Number(((pedidosEntregues / pedidosPagosOuAlem) * 100).toFixed(2)) : null,
      clientesUnicosNoPeriodo: clientesComPedidoValido.size,
      clientesRecorrentes,
      observacao: pedidosTotal === 0 ? 'sem base' : null,
    },
  };
}

// ---------------------------------------------------------------- Sistema 07: Qualidade das lojas (visão interna e privada ao lojista)

export async function qualidadeLojas(banco: Banco, filtros: { de?: string; ate?: string; lojaId?: string } = {}) {
  const dataValida = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
  const hojeSp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const de = dataValida(filtros.de) ?? new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const ate = dataValida(filtros.ate) ?? hojeSp;
  exigir(de <= ate, 'Data inicial deve ser anterior ou igual à final.');

  const temLoja = Boolean(filtros.lojaId && ehUuid(filtros.lojaId));
  const lojas = await banco.query(
    `select l.id, l.nome_fantasia, l.situacao, l.ultima_sincronizacao_estoque_em
       from lojas l where not l.ficticia ${temLoja ? 'and l.id = $1' : ''} order by l.nome_fantasia asc`,
    temLoja ? [filtros.lojaId] : [],
  );

  const resultados = [];
  for (const l of lojas) {
    const [ped] = await banco.query(
      `select count(*)::int as total,
              count(*) filter (where status='ENTREGUE')::int as entregues,
              count(*) filter (where status='RECUSADO' or (status='CANCELADO' and cancelamento_motivo='LOJA_SEM_RESPOSTA_SLA'))::int as cancelamentos_loja,
              count(*) filter (where status='CANCELADO' and coalesce(cancelamento_motivo,'') <> 'LOJA_SEM_RESPOSTA_SLA')::int as cancelamentos_outros,
              count(*) filter (where status='PROBLEMA_NA_ENTREGA')::int as problemas_entrega,
              count(*) filter (where status='PAGAMENTO_RECUSADO')::int as falhas_pagamento
         from pedidos
        where not teste and loja_id=$1
          and (criado_em at time zone 'America/Sao_Paulo')::date >= $2::date
          and (criado_em at time zone 'America/Sao_Paulo')::date <= $3::date`,
      [l.id, de, ate],
    );
    const [tempos] = await banco.query(
      `with tempos_p as (
         select p.id,
                min(h.em) filter (where h.para='PAGO') as em_pago,
                min(h.em) filter (where h.para='ACEITO') as em_aceito,
                min(h.em) filter (where h.para='PRONTO') as em_pronto
           from pedidos p join historico_pedido h on h.pedido_id=p.id
          where not p.teste and p.loja_id=$1
            and (p.criado_em at time zone 'America/Sao_Paulo')::date >= $2::date
            and (p.criado_em at time zone 'America/Sao_Paulo')::date <= $3::date
          group by p.id
       )
       select round(avg(extract(epoch from (em_aceito - em_pago))) filter (where em_aceito is not null and em_pago is not null))::int as aceite_seg,
              round(avg(extract(epoch from (em_pronto - em_aceito))) filter (where em_pronto is not null and em_aceito is not null))::int as preparo_seg
         from tempos_p`,
      [l.id, de, ate],
    );
    const [aval] = await banco.query(
      `select coalesce(round(avg(nota)::numeric, 2), 0) as media, count(*)::int as qtd
         from avaliacoes where loja_id=$1`,
      [l.id],
    );
    const [pv] = await banco.query(
      `select count(*) filter (where status in ('ABERTA','APROVADA'))::int as abertas,
              count(*) filter (where status in ('CONCLUIDA','REJEITADA'))::int as resolvidas
         from solicitacoes_pos_venda where loja_id=$1`,
      [l.id],
    );
    const [balcao] = await banco.query(
      `select count(*)::int as total from baixas_balcao where loja_id=$1`,
      [l.id],
    );
    const total = Number(ped?.total ?? 0);
    resultados.push({
      lojaId: l.id,
      nome: l.nome_fantasia,
      situacao: l.situacao,
      periodo: { de, ate },
      pedidosTotal: total,
      pedidosEntregues: Number(ped?.entregues ?? 0),
      baseMinimaAtingida: total >= 10,
      avisoAmostra: total < 10 ? 'Amostra pequena (< 10 pedidos); evitar conclusões precipitadas.' : null,
      tempoMedioAceiteSegundos: tempos?.aceite_seg == null ? null : Number(tempos.aceite_seg),
      tempoMedioPreparoSegundos: tempos?.preparo_seg == null ? null : Number(tempos.preparo_seg),
      problemasPorOrigem: {
        loja: Number(ped?.cancelamentos_loja ?? 0),
        entrega: Number(ped?.problemas_entrega ?? 0),
        clienteOuOutros: Number(ped?.cancelamentos_outros ?? 0),
        provedorPagamento: Number(ped?.falhas_pagamento ?? 0),
      },
      avaliacoes: { media: Number(aval?.media ?? 0), quantidade: Number(aval?.qtd ?? 0) },
      posVenda: { abertas: Number(pv?.abertas ?? 0), resolvidas: Number(pv?.resolvidas ?? 0) },
      baixasBalcaoRegistradas: Number(balcao?.total ?? 0),
      ultimaSincronizacaoEstoqueEm: l.ultima_sincronizacao_estoque_em ?? null,
    });
  }
  return resultados;
}

// ---------------------------------------------------------------- Sistema 08: Compatibilidade e atualização obrigatória

const PACOTES_VALIDOS = ['com.ilook.app', 'com.ilook.entregador'] as const;

export async function listarVersoesApp(banco: Banco) {
  return banco.query('select * from config_versoes_app order by pacote asc');
}

export async function atualizarVersaoApp(banco: Banco, adminId: string, pacote: string, corpo: any) {
  exigir((PACOTES_VALIDOS as readonly string[]).includes(pacote), 'Pacote Android inválido.');
  const minimo = Number(corpo?.versionCodeMinimo);
  const recomendado = Number(corpo?.versionCodeRecomendado);
  const substitutaPublicada = corpo?.substitutaPublicada === true;
  const mensagem = typeof corpo?.mensagemAtualizacao === 'string' ? corpo.mensagemAtualizacao.trim().slice(0, 300) : '';
  exigir(Number.isInteger(minimo) && minimo >= 1, 'versionCodeMinimo inválido.');
  exigir(Number.isInteger(recomendado) && recomendado >= minimo, 'versionCodeRecomendado deve ser >= mínimo.');

  const [r] = await banco.query(
    `update config_versoes_app
        set version_code_minimo=$2, version_code_recomendado=$3, substituta_publicada=$4,
            mensagem_atualizacao=case when $5 <> '' then $5 else mensagem_atualizacao end,
            atualizado_por=$6, atualizado_em=now()
      where pacote=$1 returning *`,
    [pacote, minimo, recomendado, substitutaPublicada, mensagem, adminId],
  );
  return r;
}

export async function verificarVersaoApp(banco: Banco, pacoteBruto: unknown, versionCodeBruto: unknown) {
  const pacote = typeof pacoteBruto === 'string' ? pacoteBruto.trim() : '';
  exigir((PACOTES_VALIDOS as readonly string[]).includes(pacote), 'Informe um pacote Android válido.');
  const versionCode = Number(versionCodeBruto);
  exigir(Number.isInteger(versionCode) && versionCode >= 1, 'Informe um versionCode inteiro positivo.');

  const [cfg] = await banco.query('select * from config_versoes_app where pacote=$1', [pacote]);
  if (!cfg) {
    return {
      pacote,
      versionCodeInformado: versionCode,
      minimo: 1,
      recomendado: 1,
      status: 'ATUALIZADO' as const,
      obrigatoria: false,
      substitutaPublicada: false,
      urlLoja: `https://play.google.com/store/apps/details?id=${pacote}`,
      mensagem: '',
    };
  }
  const minimo = Number(cfg.version_code_minimo);
  const recomendado = Number(cfg.version_code_recomendado);
  const publicada = !!cfg.substituta_publicada;

  let status: 'ATUALIZADO' | 'RECOMENDADA' | 'OBRIGATORIA' = 'ATUALIZADO';
  if (versionCode < minimo) {
    // Nunca bloqueia o app inteiro se a versão substituta ainda não foi confirmada como publicada na Play Store.
    status = publicada ? 'OBRIGATORIA' : 'RECOMENDADA';
  } else if (versionCode < recomendado) {
    status = 'RECOMENDADA';
  }

  return {
    pacote,
    versionCodeInformado: versionCode,
    minimo,
    recomendado,
    status,
    obrigatoria: status === 'OBRIGATORIA',
    substitutaPublicada: publicada,
    urlLoja: cfg.url_loja,
    mensagem: status === 'ATUALIZADO' ? '' : cfg.mensagem_atualizacao,
  };
}
