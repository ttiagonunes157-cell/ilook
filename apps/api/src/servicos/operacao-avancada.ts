import type { Banco } from '../banco';
import { conflito, exigir, naoEncontrado } from '../erros';
import { ehUuid } from './lojas';

// ---------------------------------------------------------------- Sistema 04: Prevenção de fraude (revisão humana)

const SINAIS_FRAUDE = ['CANCELAMENTOS_REPETIDOS', 'DEVOLUCOES_ANORMAIS', 'ABUSO_CUPOM', 'VELOCIDADE_PEDIDOS', 'AUTOINDICACAO'] as const;

/**
 * Avalia sinais anormais no servidor (ex.: cancelamentos repetidos em 24h) sem punir definitivamente.
 * Dois clientes legítimos no mesmo endereço NÃO são bloqueados automaticamente.
 */
export async function avaliarSinaisFraudeUsuario(banco: Banco, usuarioId: string, pedidoId?: string | null) {
  exigir(ehUuid(usuarioId), 'Usuário inválido.');
  const [canc] = await banco.query(
    `select count(*)::int as n from pedidos
      where not teste and cliente_id=$1 and status='CANCELADO'
        and criado_em >= now() - interval '24 hours'`,
    [usuarioId],
  );
  const [dev] = await banco.query(
    `select count(*)::int as n from solicitacoes_pos_venda
      where cliente_id=$1 and tipo='DEVOLUCAO'
        and criado_em >= now() - interval '30 days'`,
    [usuarioId],
  );

  const criadas: any[] = [];
  if (Number(canc?.n ?? 0) >= 3) {
    const [jaExiste] = await banco.query(
      `select id from revisoes_fraude where usuario_id=$1 and tipo_sinal='CANCELAMENTOS_REPETIDOS' and status='PENDENTE'`,
      [usuarioId],
    );
    if (!jaExiste) {
      const [r] = await banco.query(
        `insert into revisoes_fraude (usuario_id, pedido_id, tipo_sinal, evidencia_minima)
         values ($1, $2, 'CANCELAMENTOS_REPETIDOS', $3::jsonb) returning *`,
        [usuarioId, pedidoId ?? null, JSON.stringify({ cancelamentos24h: Number(canc.n) })],
      );
      criadas.push(r);
    }
  }
  if (Number(dev?.n ?? 0) >= 3) {
    const [jaExiste] = await banco.query(
      `select id from revisoes_fraude where usuario_id=$1 and tipo_sinal='DEVOLUCOES_ANORMAIS' and status='PENDENTE'`,
      [usuarioId],
    );
    if (!jaExiste) {
      const [r] = await banco.query(
        `insert into revisoes_fraude (usuario_id, pedido_id, tipo_sinal, evidencia_minima)
         values ($1, $2, 'DEVOLUCOES_ANORMAIS', $3::jsonb) returning *`,
        [usuarioId, pedidoId ?? null, JSON.stringify({ devolucoes30d: Number(dev.n) })],
      );
      criadas.push(r);
    }
  }
  return { sinalizado: criadas.length > 0, punicaoAutomatica: false, revisoes: criadas };
}

export async function listarRevisoesFraude(banco: Banco, status?: string) {
  const filtro = status && ['PENDENTE', 'CONFIRMADA', 'FALSO_POSITIVO', 'CONTESTADA'].includes(status) ? status : 'PENDENTE';
  return banco.query(
    `select r.*, split_part(u.nome,' ',1) as usuario_nome
       from revisoes_fraude r left join usuarios u on u.id=r.usuario_id
      where r.status=$1 order by r.criado_em asc limit 100`,
    [filtro],
  );
}

export async function decidirRevisaoFraude(banco: Banco, adminId: string, revisaoId: string, corpo: { decisao?: unknown; parecer?: unknown }) {
  exigir(ehUuid(revisaoId), 'Revisão inválida.');
  exigir(['CONFIRMADA', 'FALSO_POSITIVO', 'CONTESTADA'].includes(String(corpo?.decisao)), 'Decisão inválida.');
  const parecer = typeof corpo?.parecer === 'string' ? corpo.parecer.trim() : '';
  exigir(parecer.length >= 10 && parecer.length <= 500, 'Informe parecer de 10 a 500 caracteres.');
  const [r] = await banco.query(
    `update revisoes_fraude set status=$2, revisado_por=$3, parecer=$4, atualizado_em=now()
      where id=$1 returning *`,
    [revisaoId, corpo.decisao, adminId, parecer],
  );
  if (!r) throw naoEncontrado('Revisão de fraude não encontrada.');
  return r;
}

export async function registrarSinalFraudeManual(banco: Banco, usuarioId: string, tipoSinal: string, evidencia: Record<string, unknown>, pedidoId?: string) {
  exigir(ehUuid(usuarioId), 'Usuário inválido.');
  exigir((SINAIS_FRAUDE as readonly string[]).includes(tipoSinal), 'Tipo de sinal inválido.');
  const [r] = await banco.query(
    `insert into revisoes_fraude (usuario_id, pedido_id, tipo_sinal, evidencia_minima)
     values ($1, $2, $3, $4::jsonb) returning *`,
    [usuarioId, ehUuid(pedidoId) ? pedidoId : null, tipoSinal, JSON.stringify(evidencia ?? {})],
  );
  return r;
}

// ---------------------------------------------------------------- Sistema 06: Análise de comportamento / Funil

const ORIGENS = ['BUSCA', 'FOTO', 'FEED', 'LOJA', 'DIRETO', 'RESERVA'] as const;
const ETAPAS = ['ABERTURA', 'DESCOBERTA', 'PRODUTO', 'CARRINHO', 'CHECKOUT', 'PAGAMENTO_CONFIRMADO', 'ENTREGUE', 'ABANDONO', 'RESERVA_INICIADA', 'RESERVA_CONFIRMADA'] as const;
const CAUSAS_ABANDONO = ['SEM_ESTOQUE', 'FRETE_INDISPONIVEL', 'FALHA_TECNICA', 'PAGAMENTO_RECUSADO', 'SEM_CAUSA'] as const;

export async function registrarEventoFunil(banco: Banco, usuarioId: string | null, corpo: any) {
  // Respeita recusa opcional de telemetria sem jamais prejudicar o fluxo de compra
  if (usuarioId) {
    const [u] = await banco.query('select consentimento_telemetria from usuarios where id=$1', [usuarioId]);
    if (u && u.consentimento_telemetria === false) return { registrado: false, motivo: 'OPT_OUT' };
  }
  const chave = typeof corpo?.chaveEvento === 'string' ? corpo.chaveEvento.trim() : '';
  const sessao = typeof corpo?.sessaoAnonima === 'string' ? corpo.sessaoAnonima.trim() : '';
  const origem = typeof corpo?.origem === 'string' ? corpo.origem.trim() : 'DIRETO';
  const etapa = typeof corpo?.etapa === 'string' ? corpo.etapa.trim() : '';
  const causa = corpo?.causaAbandono == null || corpo?.causaAbandono === '' ? null : String(corpo.causaAbandono).trim();

  exigir(chave.length >= 6 && chave.length <= 120, 'chaveEvento inválida.');
  exigir(sessao.length >= 4 && sessao.length <= 80, 'sessaoAnonima inválida.');
  exigir((ORIGENS as readonly string[]).includes(origem), 'origem inválida.');
  exigir((ETAPAS as readonly string[]).includes(etapa), 'etapa inválida.');
  exigir(causa === null || (CAUSAS_ABANDONO as readonly string[]).includes(causa), 'causaAbandono inválida.');
  const lojaId = ehUuid(corpo?.lojaId) ? corpo.lojaId : null;

  const [r] = await banco.query(
    `insert into eventos_funil (chave_evento, sessao_anonima, usuario_id, origem, etapa, causa_abandono, loja_id)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (chave_evento) do nothing returning id`,
    [chave, sessao, usuarioId, origem, etapa, causa, lojaId],
  );
  return { registrado: !!r, duplicado: !r };
}

export async function relatorioFunil(banco: Banco, de?: string, ate?: string) {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const d1 = de && /^\d{4}-\d{2}-\d{2}$/.test(de) ? de : hoje;
  const d2 = ate && /^\d{4}-\d{2}-\d{2}$/.test(ate) ? ate : hoje;

  const porEtapa = await banco.query(
    `select etapa, count(*)::int as eventos, count(distinct sessao_anonima)::int as sessoes
       from eventos_funil
      where (criado_em at time zone 'America/Sao_Paulo')::date >= $1::date
        and (criado_em at time zone 'America/Sao_Paulo')::date <= $2::date
      group by etapa`,
    [d1, d2],
  );
  const porOrigem = await banco.query(
    `select origem, count(distinct sessao_anonima)::int as sessoes
       from eventos_funil
      where (criado_em at time zone 'America/Sao_Paulo')::date >= $1::date
        and (criado_em at time zone 'America/Sao_Paulo')::date <= $2::date
      group by origem`,
    [d1, d2],
  );
  const abandonos = await banco.query(
    `select coalesce(causa_abandono,'SEM_CAUSA') as causa, count(*)::int as qtd
       from eventos_funil
      where etapa='ABANDONO'
        and (criado_em at time zone 'America/Sao_Paulo')::date >= $1::date
        and (criado_em at time zone 'America/Sao_Paulo')::date <= $2::date
      group by 1`,
    [d1, d2],
  );
  return {
    periodo: { de: d1, ate: d2 },
    etapas: Object.fromEntries(porEtapa.map((r) => [r.etapa, { eventos: r.eventos, sessoes: r.sessoes }])),
    origens: Object.fromEntries(porOrigem.map((r) => [r.origem, r.sessoes])),
    abandonosPorCausa: Object.fromEntries(abandonos.map((r) => [r.causa, r.qtd])),
  };
}

// ---------------------------------------------------------------- Sistema 09: Suporte estruturado com triagem + encaminhamento humano

const CATEGORIAS_SUPORTE = ['ENTREGA', 'PAGAMENTO_ESTORNO', 'TROCA_DEVOLUCAO', 'CONTA', 'LOJA', 'OUTROS'] as const;

export async function abrirChamadoSuporte(banco: Banco, usuarioId: string, corpo: any) {
  const categoria = typeof corpo?.categoria === 'string' ? corpo.categoria : 'OUTROS';
  const resumo = typeof corpo?.resumo === 'string' ? corpo.resumo.trim() : '';
  const pedidoId = ehUuid(corpo?.pedidoId) ? corpo.pedidoId : null;
  exigir((CATEGORIAS_SUPORTE as readonly string[]).includes(categoria), 'Categoria de suporte inválida.');
  exigir(resumo.length >= 5 && resumo.length <= 1000, 'Descreva o ocorrido entre 5 e 1.000 caracteres.');

  if (pedidoId) {
    const [p] = await banco.query('select id from pedidos where id=$1 and cliente_id=$2', [pedidoId, usuarioId]);
    if (!p) throw naoEncontrado('Pedido não pertence à sua conta.');
  }

  // Triagem automatizada identificada — NUNCA decide estorno, NUNCA pede PIN, encaminha casos financeiros/incertos a humano
  const ehCritico = categoria === 'PAGAMENTO_ESTORNO' || categoria === 'ENTREGA';
  const prioridade = ehCritico ? 'ALTA' : 'MEDIA';
  const triagem = ehCritico
    ? '[Triagem automática] Caso classificado como prioritário e encaminhado para atendimento humano. Não informe seu PIN de entrega pelo suporte.'
    : '[Triagem automática] Solicitação registrada com protocolo e encaminhada à equipe humana do iLook.';

  const dataStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const sufixo = String(Math.floor(1000 + Math.random() * 9000));
  const protocolo = `ILK-${dataStr}-${sufixo}`;

  const [r] = await banco.query(
    `insert into chamados_suporte (protocolo, usuario_id, pedido_id, categoria, prioridade, resumo_cliente, triagem_automatica, requer_humano)
     values ($1, $2, $3, $4, $5, $6, $7, true) returning *`,
    [protocolo, usuarioId, pedidoId, categoria, prioridade, resumo, triagem],
  );
  return r;
}

export async function listarChamadosUsuario(banco: Banco, usuarioId: string) {
  return banco.query('select * from chamados_suporte where usuario_id=$1 order by criado_em desc limit 50', [usuarioId]);
}

export async function listarChamadosAdmin(banco: Banco, status?: string) {
  const filtro = status && ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_CLIENTE', 'RESOLVIDO'].includes(status) ? status : null;
  return banco.query(
    `select c.*, split_part(u.nome,' ',1) as cliente_nome, p.numero as pedido_numero
       from chamados_suporte c join usuarios u on u.id=c.usuario_id left join pedidos p on p.id=c.pedido_id
      ${filtro ? 'where c.status=$1' : ''}
      order by case c.prioridade when 'CRITICA' then 1 when 'ALTA' then 2 when 'MEDIA' then 3 else 4 end, c.criado_em asc
      limit 100`,
    filtro ? [filtro] : [],
  );
}

export async function responderChamadoAdmin(banco: Banco, adminId: string, chamadoId: string, corpo: { status?: unknown; resposta?: unknown }) {
  exigir(ehUuid(chamadoId), 'Chamado inválido.');
  exigir(['EM_ATENDIMENTO', 'AGUARDANDO_CLIENTE', 'RESOLVIDO'].includes(String(corpo?.status)), 'Status inválido.');
  const resposta = typeof corpo?.resposta === 'string' ? corpo.resposta.trim() : '';
  exigir(resposta.length >= 5 && resposta.length <= 1000, 'Informe uma resposta clara (5 a 1.000 caracteres).');
  const [r] = await banco.query(
    `update chamados_suporte set status=$2, responsavel_id=$3, resposta_humana=$4, atualizado_em=now()
      where id=$1 returning *`,
    [chamadoId, corpo.status, adminId, resposta],
  );
  if (!r) throw naoEncontrado('Chamado não encontrado.');
  return r;
}

// ---------------------------------------------------------------- Sistema 10: Recuperação de carrinho (com consentimento e caixa de saída simulada)

export async function atualizarPreferenciasPrivacidade(banco: Banco, usuarioId: string, corpo: { lembretes?: unknown; telemetria?: unknown }) {
  const lembretes = typeof corpo?.lembretes === 'boolean' ? corpo.lembretes : undefined;
  const telemetria = typeof corpo?.telemetria === 'boolean' ? corpo.telemetria : undefined;
  exigir(lembretes !== undefined || telemetria !== undefined, 'Informe ao menos uma preferência.');
  const [u] = await banco.query(
    `update usuarios
        set consentimento_lembretes = coalesce($2, consentimento_lembretes),
            consentimento_telemetria = coalesce($3, consentimento_telemetria)
      where id=$1 returning consentimento_lembretes, consentimento_telemetria`,
    [usuarioId, lembretes ?? null, telemetria ?? null],
  );
  return { lembretes: !!u.consentimento_lembretes, telemetria: !!u.consentimento_telemetria };
}

export async function agendarLembreteCarrinho(banco: Banco, usuarioId: string, corpo: { lojaId?: unknown; produtoId?: unknown; variacao?: unknown; minutos?: unknown }) {
  exigir(ehUuid(corpo?.lojaId) && ehUuid(corpo?.produtoId), 'Loja ou produto inválido.');
  const [u] = await banco.query('select consentimento_lembretes from usuarios where id=$1', [usuarioId]);
  if (!u?.consentimento_lembretes) throw conflito('Lembretes de carrinho estão desativados nas suas preferências.');
  const minutos = Number(corpo?.minutos ?? 60);
  exigir(Number.isInteger(minutos) && minutos >= 5 && minutos <= 1440, 'Intervalo inválido.');
  const variacao = typeof corpo?.variacao === 'string' && corpo.variacao.trim() ? corpo.variacao.trim() : null;
  const [r] = await banco.query(
    `insert into lembretes_carrinho (usuario_id, loja_id, produto_id, variacao, agendado_para)
     values ($1, $2, $3, $4, now() + ($5 || ' minutes')::interval) returning *`,
    [usuarioId, corpo.lojaId, corpo.produtoId, variacao, String(minutos)],
  );
  return r;
}

/**
 * Processa a caixa de saída simulada de lembretes de carrinho (sem disparar publicidade real).
 * Revalida: consentimento ativo, horário apropriado (08h–21h SP), frequência (máx 1/24h),
 * compra já concluída, loja aberta e produto com estoque.
 */
export async function processarLembretesCarrinhoSimulado(banco: Banco, agora: Date = new Date()) {
  const horaSp = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(agora));
  const pendentes = await banco.query(
    `select l.*, u.consentimento_lembretes, p.disponivel, p.estoque_controlado, p.estoque, p.estoque_variacoes, lj.aberta
       from lembretes_carrinho l
       join usuarios u on u.id = l.usuario_id
       join produtos p on p.id = l.produto_id
       join lojas lj on lj.id = l.loja_id
      where l.status='AGENDADO' and l.agendado_para <= $1
      order by l.agendado_para asc limit 50`,
    [agora.toISOString()],
  );

  const resultados: Array<{ id: string; status: string }> = [];
  for (const item of pendentes) {
    let novoStatus = 'ENVIADO_SIMULADO';
    let motivo: string | null = null;

    if (!item.consentimento_lembretes) {
      novoStatus = 'CANCELADO_SEM_CONSENTIMENTO';
      motivo = 'Usuário retirou consentimento antes do envio.';
    } else if (horaSp < 8 || horaSp >= 21) {
      novoStatus = 'CANCELADO_FORA_HORARIO';
      motivo = 'Fora da janela apropriada (08h–21h America/Sao_Paulo).';
    } else {
      const [comprou] = await banco.query(
        `select id from pedidos where not teste and cliente_id=$1 and loja_id=$2
          and status not in ('CANCELADO','RECUSADO','PAGAMENTO_RECUSADO') and criado_em >= $3 limit 1`,
        [item.usuario_id, item.loja_id, item.criado_em],
      );
      if (comprou) {
        novoStatus = 'CANCELADO_COMPROU';
        motivo = 'Compra já iniciada ou concluída.';
      } else {
        const [recente] = await banco.query(
          `select id from lembretes_carrinho where usuario_id=$1 and status='ENVIADO_SIMULADO'
            and processado_em >= $2::timestamptz - interval '24 hours' limit 1`,
          [item.usuario_id, agora.toISOString()],
        );
        const semEstoque =
          !item.aberta ||
          !item.disponivel ||
          (item.estoque_controlado &&
            (item.variacao
              ? Number(item.estoque_variacoes?.[item.variacao] ?? 0) <= 0
              : Number(item.estoque ?? 0) <= 0));
        if (recente) {
          novoStatus = 'CANCELADO_LIMITE_FREQUENCIA';
          motivo = 'Limite de 1 lembrete a cada 24h atingido.';
        } else if (semEstoque) {
          novoStatus = 'CANCELADO_SEM_ESTOQUE';
          motivo = 'Loja fechada ou peça indisponível no momento da conferência.';
        }
      }
    }

    await banco.query(
      `update lembretes_carrinho set status=$2, motivo_cancelamento=$3, processado_em=$4 where id=$1`,
      [item.id, novoStatus, motivo, agora.toISOString()],
    );
    resultados.push({ id: item.id, status: novoStatus });
  }
  return resultados;
}
