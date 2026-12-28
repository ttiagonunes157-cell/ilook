/**
 * Motor Financeiro e Tesouraria V7 do iLook:
 * - Saques do Fundador via Pix (Mensalidades, Comissões ou Conjunto) para conta verificada do próprio iLook;
 * - Liquidação e conciliação histórica de mensalidades (faturas_assinatura) e comissões (separadas da tarifa online);
 * - Teto único de recursos próprios livres preservando integralmente saldos de lojistas e entregadores;
 * - Saques parciais e integrais do Lojista (somente proprietário, vinculados aos repasses) e Entregador;
 * - Baixa manual externa conciliada por identificador único de extrato e trilha de auditoria imutável.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  calcularComissaoCentavos,
  calcularTaxaPagamentoOnlineCentavos,
  identificarChavePix,
  mascararChavePix,
  validarChavePix,
  validarTitularidadeChavePix,
  somenteDigitos,
  validarCPF,
  validarCNPJ,
} from '@ilook/shared';
import type { Banco } from '../banco';
import type { Config } from '../config';
import { cifrar, decifrar, decifrarRecebimento } from '../cofre';
import { conflito, exigir, naoEncontrado, proibido, ErroHttp } from '../erros';
import { conferirSenha } from '../seguranca';
import { registrarOuAtualizarAlerta } from './operacao-piloto';
import {
  ProvedorPixSaidaSimulado,
  type ProvedorPixSaida,
} from '../pagamentos/provedor-pix-saida';

export type ContextoTesouraria = {
  banco: Banco;
  config: Config;
  provedorPix?: ProvedorPixSaida | null;
  simulador?: ProvedorPixSaidaSimulado;
  log: { info: (o: object, m?: string) => void; warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void };
};

export const SELO_SIMULACAO = 'SIMULAÇÃO — SEM VALOR BANCÁRIO';
const CONTA_ORIGEM_PADRAO = 'MP_PRINCIPAL';
const MAX_IDADE_CONCILIACAO_MS = 24 * 60 * 60 * 1000;

export function alocarTarifaEntreOrigens(
  tarifaCentavos: number,
  valorMensalidades: number,
  valorComissoes: number,
): { tarifaMensalidades: number; tarifaComissoes: number } {
  if (tarifaCentavos <= 0) return { tarifaMensalidades: 0, tarifaComissoes: 0 };
  if (valorMensalidades <= 0) return { tarifaMensalidades: 0, tarifaComissoes: tarifaCentavos };
  if (valorComissoes <= 0) return { tarifaMensalidades: tarifaCentavos, tarifaComissoes: 0 };
  const total = valorMensalidades + valorComissoes;
  const baseMens = Math.floor((tarifaCentavos * valorMensalidades) / total);
  const baseCom = Math.floor((tarifaCentavos * valorComissoes) / total);
  let resto = tarifaCentavos - baseMens - baseCom;
  let tarifaMensalidades = baseMens;
  let tarifaComissoes = baseCom;
  // Regra determinística de centavo residual: vai para a maior parcela (empate: mensalidades).
  if (resto > 0) {
    if (valorMensalidades >= valorComissoes) tarifaMensalidades += resto;
    else tarifaComissoes += resto;
  }
  return { tarifaMensalidades, tarifaComissoes };
}

export async function exigirFundadorFinanceiro(banco: Banco, usuarioId: string) {
  const [u] = await banco.query(
    'select id, nome, email, senha_hash, admin, fundador_financeiro from usuarios where id=$1 and excluido_em is null',
    [usuarioId],
  );
  if (!u || !u.admin || !u.fundador_financeiro) {
    throw proibido('Acesso restrito: permissão financeira exclusiva do fundador é obrigatória para movimentar receitas do iLook.');
  }
  return u;
}

export async function exigirProprietarioLoja(banco: Banco, usuarioId: string) {
  const [l] = await banco.query('select * from lojas where dono_id=$1', [usuarioId]);
  if (!l) {
    throw proibido('Somente o proprietário da loja pode consultar dados bancários ou movimentar saques.');
  }
  return l;
}

async function registrarAuditoria(
  tx: Banco,
  entrada: {
    entidade: 'FUNDADOR' | 'LOJA' | 'ENTREGADOR' | 'CONTA_DESTINO' | 'CONCILIACAO' | 'BAIXA_MANUAL';
    entidadeId: string;
    atorId?: string | null;
    acao: string;
    origem?: string | null;
    valorCentavos?: number | null;
    destinoMascarado?: string | null;
    provedor?: string | null;
    identificadorExterno?: string | null;
    detalhe?: Record<string, unknown>;
  },
) {
  await tx.query(
    `insert into auditoria_saques_v7
       (entidade, entidade_id, ator_id, acao, origem, valor_centavos, destino_mascarado, provedor, identificador_externo, detalhe)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      entrada.entidade,
      entrada.entidadeId,
      entrada.atorId ?? null,
      entrada.acao,
      entrada.origem ?? null,
      entrada.valorCentavos ?? null,
      entrada.destinoMascarado ?? null,
      entrada.provedor ?? null,
      entrada.identificadorExterno ?? null,
      JSON.stringify(entrada.detalhe ?? {}),
    ],
  );
}

// ============================================================================
// 1. CONTA DESTINO VERIFICADA DO ILOOK (SEM CHAVE ARBITRÁRIA NO SAQUE)
// ============================================================================

export async function obterContaDestinoIlook(banco: Banco) {
  const [c] = await banco.query("select * from conta_destino_ilook where id='PRINCIPAL'");
  if (!c) return null;
  return {
    id: c.id,
    titularNome: c.titular_nome,
    tipoDocumento: c.tipo_documento,
    tipoChavePix: c.tipo_chave_pix,
    chaveMascarada: c.chave_mascarada,
    instituicao: c.instituicao ?? null,
    verificada: !!c.verificada_em && (!c.suspensa_ate || new Date(c.suspensa_ate) <= new Date()),
    verificadaEm: c.verificada_em instanceof Date ? c.verificada_em.toISOString() : c.verificada_em ?? null,
    suspensaAte: c.suspensa_ate instanceof Date ? c.suspensa_ate.toISOString() : c.suspensa_ate ?? null,
    pausadoPorDivergencia: !!c.pausado_por_divergencia,
    motivoPausa: c.motivo_pausa ?? null,
    versao: Number(c.versao),
    atualizadoEm: c.atualizado_em instanceof Date ? c.atualizado_em.toISOString() : c.atualizado_em,
  };
}

export async function salvarContaDestinoIlook(
  banco: Banco,
  usuarioId: string,
  corpo: { titularNome?: unknown; tipoDocumento?: unknown; documento?: unknown; chavePix?: unknown; instituicao?: unknown },
) {
  await exigirFundadorFinanceiro(banco, usuarioId);
  const titularNome = typeof corpo.titularNome === 'string' ? corpo.titularNome.trim() : '';
  const tipoDocumento = corpo.tipoDocumento === 'CNPJ' ? 'CNPJ' : corpo.tipoDocumento === 'CPF' ? 'CPF' : '';
  const doc = somenteDigitos(typeof corpo.documento === 'string' ? corpo.documento : '');
  const chavePix = typeof corpo.chavePix === 'string' ? corpo.chavePix.trim() : '';
  const instituicao = typeof corpo.instituicao === 'string' && corpo.instituicao.trim() ? corpo.instituicao.trim().slice(0, 120) : null;

  exigir(titularNome.length >= 3 && titularNome.length <= 160, 'Informe o nome ou razão social titular do iLook.');
  exigir(tipoDocumento === 'CPF' || tipoDocumento === 'CNPJ', 'Informe CPF ou CNPJ titular.');
  exigir(tipoDocumento === 'CPF' ? validarCPF(doc) : validarCNPJ(doc), `${tipoDocumento} titular inválido.`);
  const fmt = validarChavePix(chavePix);
  exigir(fmt.ok, !fmt.ok ? fmt.erro : 'Chave Pix inválida.');
  const tit = validarTitularidadeChavePix(chavePix, doc);
  exigir(tit.ok, !tit.ok ? tit.erro : 'A chave Pix precisa corresponder ao titular do iLook.');
  const tipoChave = identificarChavePix(chavePix);
  const mascarada = mascararChavePix(chavePix, tipoChave);

  return banco.transacao(async (tx) => {
    const [atual] = await tx.query("select * from conta_destino_ilook where id='PRINCIPAL' for update");
    const trocouChave = !!atual && String(decifrar(atual.chave_pix_cifrada)) !== chavePix;
    const novaVersao = atual ? Number(atual.versao) + 1 : 1;
    // Ao trocar a chave, suspende novos envios até nova verificação explícita de titularidade!
    const verificadaEm = null;
    await tx.query(
      `insert into conta_destino_ilook
         (id, titular_nome, tipo_documento, documento_cifrado, chave_pix_cifrada, tipo_chave_pix, chave_mascarada,
          instituicao, verificada_em, verificada_por, suspensa_ate, versao, atualizado_em)
       values ('PRINCIPAL',$1,$2,$3,$4,$5,$6,$7,$8,null,null,$9,now())
       on conflict (id) do update set
         titular_nome=excluded.titular_nome, tipo_documento=excluded.tipo_documento, documento_cifrado=excluded.documento_cifrado,
         chave_pix_cifrada=excluded.chave_pix_cifrada, tipo_chave_pix=excluded.tipo_chave_pix, chave_mascarada=excluded.chave_mascarada,
         instituicao=excluded.instituicao, verificada_em=null, verificada_por=null,
         versao=conta_destino_ilook.versao+1, atualizado_em=now()`,
      [titularNome, tipoDocumento, cifrar(doc), cifrar(chavePix), tipoChave, mascarada, instituicao, verificadaEm, novaVersao],
    );
    await registrarAuditoria(tx, {
      entidade: 'CONTA_DESTINO',
      entidadeId: 'PRINCIPAL',
      atorId: usuarioId,
      acao: trocouChave ? 'CHAVE_ALTERADA_SUSPENSA_ATE_VERIFICACAO' : 'CONTA_DESTINO_CADASTRADA',
      destinoMascarado: mascarada,
      detalhe: { tipoDocumento, tipoChave, instituicao, versao: novaVersao },
    });
    return obterContaDestinoIlook(tx);
  });
}

export async function verificarContaDestinoIlook(banco: Banco, usuarioId: string) {
  await exigirFundadorFinanceiro(banco, usuarioId);
  return banco.transacao(async (tx) => {
    const [atual] = await tx.query("select * from conta_destino_ilook where id='PRINCIPAL' for update");
    if (!atual) throw naoEncontrado('Cadastre a conta de destino do iLook antes de verificar.');
    await tx.query(
      `update conta_destino_ilook
          set verificada_em=now(), verificada_por=$1, suspensa_ate=null, pausado_por_divergencia=false, motivo_pausa=null,
              versao=versao+1, atualizado_em=now()
        where id='PRINCIPAL'`,
      [usuarioId],
    );
    await registrarAuditoria(tx, {
      entidade: 'CONTA_DESTINO',
      entidadeId: 'PRINCIPAL',
      atorId: usuarioId,
      acao: 'CONTA_DESTINO_VERIFICADA',
      destinoMascarado: atual.chave_mascarada,
    });
    return obterContaDestinoIlook(tx);
  });
}

export async function pausarEnviosPorDivergencia(banco: Banco, atorId: string | null, motivo: string) {
  await banco.transacao(async (tx) => {
    await tx.query(
      `update conta_destino_ilook set pausado_por_divergencia=true, motivo_pausa=$1, atualizado_em=now() where id='PRINCIPAL'`,
      [motivo.slice(0, 400)],
    );
    await registrarAuditoria(tx, {
      entidade: 'CONTA_DESTINO',
      entidadeId: 'PRINCIPAL',
      atorId,
      acao: 'PAUSA_DIVERGENCIA',
      detalhe: { motivo },
    });
  });
  await registrarOuAtualizarAlerta(banco, {
    chaveOcorrencia: `DIVERGENCIA_TESOURARIA:${new Date().toISOString().slice(0, 10)}`,
    tipo: 'DIVERGENCIA_FINANCEIRA',
    urgencia: 'CRITICA',
    titulo: 'Novos saques pausados por divergência financeira',
    resumo: motivo.slice(0, 400),
    proximaAcao: 'Conciliar extrato do provedor e verificar conta de destino antes de retomar novos saques.',
  });
}

// ============================================================================
// 2. CONCILIAÇÃO DE SALDO NA CONTA DE ORIGEM
// ============================================================================

export async function registrarConciliacaoOrigem(
  banco: Banco,
  usuarioId: string,
  corpo: {
    contaOrigem?: string;
    provedor?: string;
    saldoTotalCentavos: number;
    saldoDisponivelProvedorCentavos: number;
    terceirosJaExcluidos?: boolean;
    reservaRiscoCentavos?: number;
    despesasPendentesCentavos?: number;
    divergente?: boolean;
    motivoDivergencia?: string | null;
    fonteConciliacao?: 'API_SALDO' | 'EXTRATO_PROVEDOR' | 'SIMULACAO';
    conciliadoEm?: string;
  },
) {
  await exigirFundadorFinanceiro(banco, usuarioId);
  const contaOrigem = (corpo.contaOrigem || CONTA_ORIGEM_PADRAO).trim();
  exigir(Number.isSafeInteger(corpo.saldoTotalCentavos) && corpo.saldoTotalCentavos >= 0, 'Saldo total inválido.');
  exigir(Number.isSafeInteger(corpo.saldoDisponivelProvedorCentavos) && corpo.saldoDisponivelProvedorCentavos >= 0, 'Saldo disponível do provedor inválido.');
  const reservaRisco = corpo.reservaRiscoCentavos ?? 0;
  const despesasPendentes = corpo.despesasPendentesCentavos ?? 0;
  exigir(Number.isSafeInteger(reservaRisco) && reservaRisco >= 0, 'Reserva de risco inválida.');
  exigir(Number.isSafeInteger(despesasPendentes) && despesasPendentes >= 0, 'Despesas pendentes inválidas.');
  const fonte = corpo.fonteConciliacao ?? 'EXTRATO_PROVEDOR';
  const conciliadoEm = corpo.conciliadoEm ? new Date(corpo.conciliadoEm).toISOString() : new Date().toISOString();

  await banco.transacao(async (tx) => {
    await tx.query(
      `insert into saldos_origem_provedor
         (conta_origem, provedor, saldo_total_centavos, saldo_disponivel_provedor_centavos, terceiros_ja_excluidos,
          reserva_risco_centavos, despesas_pendentes_centavos, divergente, motivo_divergencia, fonte_conciliacao,
          conciliado_em, conciliado_por, atualizado_em)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
       on conflict (conta_origem) do update set
         provedor=excluded.provedor, saldo_total_centavos=excluded.saldo_total_centavos,
         saldo_disponivel_provedor_centavos=excluded.saldo_disponivel_provedor_centavos,
         terceiros_ja_excluidos=excluded.terceiros_ja_excluidos,
         reserva_risco_centavos=excluded.reserva_risco_centavos,
         despesas_pendentes_centavos=excluded.despesas_pendentes_centavos,
         divergente=excluded.divergente, motivo_divergencia=excluded.motivo_divergencia,
         fonte_conciliacao=excluded.fonte_conciliacao,
         conciliado_em=excluded.conciliado_em, conciliado_por=excluded.conciliado_por,
         versao=saldos_origem_provedor.versao+1, atualizado_em=now()`,
      [
        contaOrigem,
        corpo.provedor ?? 'MERCADOPAGO',
        corpo.saldoTotalCentavos,
        corpo.saldoDisponivelProvedorCentavos,
        !!corpo.terceirosJaExcluidos,
        reservaRisco,
        despesasPendentes,
        !!corpo.divergente,
        corpo.motivoDivergencia ?? null,
        fonte,
        conciliadoEm,
        usuarioId,
      ],
    );
    await registrarAuditoria(tx, {
      entidade: 'CONCILIACAO',
      entidadeId: contaOrigem,
      atorId: usuarioId,
      acao: corpo.divergente ? 'CONCILIACAO_DIVERGENTE' : 'CONCILIACAO_REGISTRADA',
      valorCentavos: corpo.saldoDisponivelProvedorCentavos,
      provedor: corpo.provedor ?? 'MERCADOPAGO',
      detalhe: { reservaRisco, despesasPendentes, terceirosJaExcluidos: !!corpo.terceirosJaExcluidos, fonte },
    });
  });

  if (corpo.divergente) {
    await pausarEnviosPorDivergencia(banco, usuarioId, corpo.motivoDivergencia || 'Divergência identificada na conciliação da conta de origem.');
  }
  return { ok: true, contaOrigem, conciliadoEm };
}

// ============================================================================
// 3. MENSALIDADES DOS LOJISTAS — LIQUIDAÇÃO, LIBERAÇÃO E ESTORNO (SEÇÃO 2)
// ============================================================================

export async function registrarFaturaMensalidade(
  banco: Banco,
  entrada: {
    mpFaturaId: string;
    mpAssinaturaId: string;
    mpPagamentoId?: string | null;
    lojaId: string;
    plano: string;
    competencia: string; // YYYY-MM
    provedor?: string;
    contaRecebedora?: string;
    moeda?: string;
    brutoCentavos: number;
    descontoCentavos?: number;
    tarifaProvedorCentavos?: number;
    status: string;
    resumido?: string | null;
    situacaoLiquidacao:
      | 'PENDENTE'
      | 'APROVADA_A_LIBERAR'
      | 'LIBERADA'
      | 'BLOQUEADA'
      | 'ESTORNADA_PARCIAL'
      | 'ESTORNADA_TOTAL'
      | 'CONTESTADA'
      | 'DIVERGENCIA';
    ficticia?: boolean;
    ativacaoTecnica?: boolean;
    cobradaEm?: string;
    liberadaEm?: string | null;
    simulado?: boolean;
    observacao?: string | null;
  },
) {
  const provedor = entrada.provedor ?? 'MERCADOPAGO';
  const contaRecebedora = entrada.contaRecebedora ?? CONTA_ORIGEM_PADRAO;
  const moeda = entrada.moeda ?? 'BRL';
  exigir(moeda === 'BRL', 'Somente cobranças em BRL podem compor saldo.');
  const bruto = entrada.brutoCentavos;
  const desconto = entrada.descontoCentavos ?? 0;
  const tarifa = entrada.tarifaProvedorCentavos ?? 0;
  const liquido = Math.max(0, bruto - desconto - tarifa);

  return banco.transacao(async (tx) => {
    // 1. Unicidade por (provedor, conta_recebedora, mp_pagamento_id)
    if (entrada.mpPagamentoId) {
      const [dup] = await tx.query(
        `select mp_fatura_id from faturas_assinatura
          where provedor=$1 and conta_recebedora=$2 and mp_pagamento_id=$3 and mp_fatura_id<>$4`,
        [provedor, contaRecebedora, entrada.mpPagamentoId, entrada.mpFaturaId],
      );
      if (dup) {
        return { resultado: 'duplicado_ignorado', faturaId: dup.mp_fatura_id };
      }
    }

    // 2. Verificar se outra cobrança distinta aparenta quitar a mesma assinatura + competência
    let situacao = entrada.situacaoLiquidacao;
    let obs = entrada.observacao ?? null;
    if (['APROVADA_A_LIBERAR', 'LIBERADA'].includes(situacao)) {
      const [outra] = await tx.query(
        `select mp_fatura_id, mp_pagamento_id from faturas_assinatura
          where mp_assinatura_id=$1 and competencia=$2 and mp_fatura_id<>$3
            and situacao_liquidacao in ('APROVADA_A_LIBERAR','LIBERADA')`,
        [entrada.mpAssinaturaId, entrada.competencia, entrada.mpFaturaId],
      );
      if (outra && outra.mp_pagamento_id !== entrada.mpPagamentoId) {
        situacao = 'DIVERGENCIA';
        obs = `Divergência: outra fatura (${outra.mp_fatura_id}) já consta paga para a competência ${entrada.competencia}.`;
      }
    }

    await tx.query(
      `insert into faturas_assinatura
         (mp_fatura_id, mp_assinatura_id, mp_pagamento_id, status, resumido, loja_id, plano, competencia,
          provedor, conta_recebedora, moeda, bruto_centavos, desconto_centavos, tarifa_provedor_centavos,
          liquido_centavos, ficticia, ativacao_tecnica, situacao_liquidacao, cobrada_em, liberada_em, conciliada_em, observacao, atualizado_em)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,now())
       on conflict (mp_fatura_id) do update set
         mp_pagamento_id=coalesce(excluded.mp_pagamento_id, faturas_assinatura.mp_pagamento_id),
         status=excluded.status,
         resumido=coalesce(excluded.resumido, faturas_assinatura.resumido),
         tarifa_provedor_centavos=excluded.tarifa_provedor_centavos,
         liquido_centavos=excluded.liquido_centavos,
         situacao_liquidacao=case
           when faturas_assinatura.situacao_liquidacao in ('ESTORNADA_TOTAL','CONTESTADA','DIVERGENCIA') then faturas_assinatura.situacao_liquidacao
           else excluded.situacao_liquidacao
         end,
         liberada_em=coalesce(faturas_assinatura.liberada_em, excluded.liberada_em),
         conciliada_em=coalesce(excluded.conciliada_em, faturas_assinatura.conciliada_em),
         observacao=coalesce(excluded.observacao, faturas_assinatura.observacao),
         atualizado_em=now()`,
      [
        entrada.mpFaturaId,
        entrada.mpAssinaturaId,
        entrada.mpPagamentoId ?? null,
        entrada.status,
        entrada.resumido ?? null,
        entrada.lojaId,
        entrada.plano,
        entrada.competencia,
        provedor,
        contaRecebedora,
        moeda,
        bruto,
        desconto,
        tarifa,
        liquido,
        !!entrada.ficticia,
        !!entrada.ativacaoTecnica,
        situacao,
        entrada.cobradaEm ?? new Date().toISOString(),
        situacao === 'LIBERADA' ? (entrada.liberadaEm ?? new Date().toISOString()) : null,
        situacao === 'LIBERADA' ? new Date().toISOString() : null,
        obs,
      ],
    );

    if (situacao === 'DIVERGENCIA') {
      await registrarOuAtualizarAlerta(tx, {
        chaveOcorrencia: `MENSALIDADE_DIVERGENCIA:${entrada.mpFaturaId}`,
        tipo: 'DIVERGENCIA_FINANCEIRA',
        urgencia: 'ALTA',
        lojaId: entrada.lojaId,
        titulo: `Possível cobrança duplicada na mensalidade ${entrada.competencia}`,
        resumo: obs ?? 'Duas cobranças distintas para a mesma competência.',
        proximaAcao: 'Revisar fatura no provedor antes de liberar crédito.',
      });
      return { resultado: 'retida_divergencia', faturaId: entrada.mpFaturaId, liquidoCentavos: liquido };
    }

    // Somente cobrança aprovada, liquidada, conciliada, com valor > 0, não fictícia e não técnica entra no saldo liberado.
    const elegivel =
      situacao === 'LIBERADA' &&
      entrada.status === 'approved' &&
      liquido > 0 &&
      !entrada.ativacaoTecnica &&
      (!entrada.ficticia || !!entrada.simulado);

    if (elegivel) {
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, bruto_centavos, tarifa_centavos, referencia,
            mp_fatura_id, loja_id, plano, competencia, simulado, observacao)
         values ('MENSALIDADE','CREDITO_LIBERADO',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         on conflict (referencia) do nothing`,
        [
          contaRecebedora,
          liquido,
          bruto,
          tarifa,
          `mensalidade-lib:${entrada.mpFaturaId}`,
          entrada.mpFaturaId,
          entrada.lojaId,
          entrada.plano,
          entrada.competencia,
          !!entrada.simulado,
          `Mensalidade ${entrada.plano} (${entrada.competencia}) liberada e conciliada`,
        ],
      );
    }

    return { resultado: elegivel ? 'liberada' : situacao.toLowerCase(), faturaId: entrada.mpFaturaId, liquidoCentavos: liquido };
  });
}

export async function estornarOuContestarMensalidade(
  banco: Banco,
  entrada: {
    mpFaturaId: string;
    tipo: 'ESTORNO_PARCIAL' | 'ESTORNO_TOTAL' | 'CONTESTACAO';
    valorCentavos: number;
    chaveEvento: string;
    motivo: string;
  },
) {
  exigir(Number.isSafeInteger(entrada.valorCentavos) && entrada.valorCentavos > 0, 'Valor do ajuste inválido.');
  return banco.transacao(async (tx) => {
    const [f] = await tx.query('select * from faturas_assinatura where mp_fatura_id=$1 for update', [entrada.mpFaturaId]);
    if (!f) throw naoEncontrado('Fatura não encontrada.');
    const liquidoFatura = Number(f.liquido_centavos ?? 0);
    const jaAjustado = Number(f.ajuste_centavos ?? 0);
    const maxAjuste = Math.max(0, liquidoFatura - jaAjustado);
    const efetivo = Math.min(entrada.valorCentavos, maxAjuste);
    if (efetivo <= 0) return { ok: true, ajustadoCentavos: 0, jaAplicado: true };

    const ref = `mensalidade-estorno:${entrada.mpFaturaId}:${entrada.chaveEvento}`;
    const [jaExiste] = await tx.query('select id from receitas_ilook_lancamentos where referencia=$1', [ref]);
    if (jaExiste) return { ok: true, ajustadoCentavos: 0, jaAplicado: true };

    const novaSituacao =
      entrada.tipo === 'CONTESTACAO'
        ? 'CONTESTADA'
        : jaAjustado + efetivo >= liquidoFatura
          ? 'ESTORNADA_TOTAL'
          : 'ESTORNADA_PARCIAL';

    await tx.query(
      `update faturas_assinatura set ajuste_centavos=ajuste_centavos+$2, situacao_liquidacao=$3, observacao=$4, atualizado_em=now()
        where mp_fatura_id=$1`,
      [entrada.mpFaturaId, efetivo, novaSituacao, entrada.motivo.slice(0, 400)],
    );

    // Só debita o ledger de liberado se a fatura já havia gerado crédito liberado
    const [cred] = await tx.query(
      "select id from receitas_ilook_lancamentos where referencia=$1",
      [`mensalidade-lib:${entrada.mpFaturaId}`],
    );
    let saldoAposAjuste = 0;
    if (cred) {
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, referencia, mp_fatura_id, loja_id, plano, competencia, observacao)
         values ('MENSALIDADE',$1,$2,$3,$4,$5,$6,$7,$8,$9)
         on conflict (referencia) do nothing`,
        [
          entrada.tipo === 'CONTESTACAO' ? 'CONTESTACAO_BLOQUEIO' : 'ESTORNO_ORIGEM',
          f.conta_recebedora ?? CONTA_ORIGEM_PADRAO,
          -efetivo,
          ref,
          entrada.mpFaturaId,
          f.loja_id,
          f.plano,
          f.competencia,
          entrada.motivo.slice(0, 400),
        ],
      );
      const [s] = await tx.query(
        "select coalesce(sum(valor_centavos),0)::int as saldo from receitas_ilook_lancamentos where origem='MENSALIDADE' and conta_origem=$1",
        [f.conta_recebedora ?? CONTA_ORIGEM_PADRAO],
      );
      saldoAposAjuste = Number(s?.saldo ?? 0);
      if (saldoAposAjuste < 0) {
        await registrarOuAtualizarAlerta(tx, {
          chaveOcorrencia: `ESTORNO_APOS_SAQUE:${entrada.mpFaturaId}`,
          tipo: 'DIVERGENCIA_FINANCEIRA',
          urgencia: 'CRITICA',
          lojaId: f.loja_id ?? null,
          titulo: `Estorno/contestação de mensalidade já sacada (${entrada.mpFaturaId})`,
          resumo: `Ajuste pendente de ${efetivo} centavos; saldo próprio de mensalidades ficou em ${saldoAposAjuste} centavos. Saldos de terceiros preservados.`,
          proximaAcao: 'Compensar com futuras receitas próprias do iLook; nunca utilizar saldo de lojistas ou entregadores.',
        });
      }
    }

    return { ok: true, ajustadoCentavos: efetivo, novaSituacao, saldoMensalidadesApos: saldoAposAjuste };
  });
}

// ============================================================================
// 4. COMISSÕES DE PEDIDOS — LIQUIDAÇÃO SEPARADA DA TARIFA ONLINE (SEÇÃO 3)
// ============================================================================

export async function registrarOuLiberarComissaoPedido(
  banco: Banco,
  entrada: {
    pedidoId: string;
    situacao: 'EM_GARANTIA' | 'APROVADO_A_LIBERAR' | 'LIBERADA' | 'BLOQUEADA' | 'ESTORNADA_PARCIAL' | 'ESTORNADA_TOTAL' | 'CONTESTADA';
    contaOrigem?: string;
    modeloRecebimento?: 'CENTRALIZADO' | 'SPLIT';
    custoMeioPagamentoCentavos?: number;
    estornoComissaoCentavos?: number;
    motivoIndisponibilidade?: string | null;
    simulado?: boolean;
  },
) {
  return banco.transacao(async (tx) => {
    const [p] = await tx.query(
      `select p.*, l.plano as plano_atual_loja from pedidos p join lojas l on l.id=p.loja_id where p.id=$1 for update of p`,
      [entrada.pedidoId],
    );
    if (!p) throw naoEncontrado('Pedido não encontrado.');
    const baseMercadoria = Math.max(0, Number(p.subtotal_centavos) - Number(p.desconto_centavos ?? 0));
    // Sempre usa os bps históricos gravados no pedido (alteração futura de plano da loja não muda comissão antiga).
    const comissaoBruta = calcularComissaoCentavos(baseMercadoria, Number(p.comissao_bps));
    const tarifaOnline = calcularTaxaPagamentoOnlineCentavos(baseMercadoria, Number(p.taxa_pagamento_online_bps ?? 0));
    const contaOrigem = entrada.contaOrigem ?? CONTA_ORIGEM_PADRAO;
    const estornoComissao = Math.min(comissaoBruta, Math.max(0, entrada.estornoComissaoCentavos ?? 0));
    const liquidoComissao = Math.max(0, comissaoBruta - estornoComissao);

    // Verifica estorno total ou contestação aberta no pedido
    const [contestacao] = await tx.query(
      "select id from contestacoes_mp where pedido_id=$1 and status in ('ABERTA','LOJA_DESFAVORAVEL') limit 1",
      [p.id],
    );
    let situacaoEfetiva = entrada.situacao;
    let motivo = entrada.motivoIndisponibilidade ?? null;
    if (contestacao && situacaoEfetiva === 'LIBERADA') {
      situacaoEfetiva = 'CONTESTADA';
      motivo = 'Contestação aberta no provedor; comissão bloqueada.';
    }
    if (p.status !== 'ENTREGUE' && situacaoEfetiva === 'LIBERADA') {
      situacaoEfetiva = 'EM_GARANTIA';
      motivo = 'Pedido ainda não entregue; comissão em garantia.';
    }

    const [existente] = await tx.query('select plano from comissoes_pedido_liquidacao where pedido_id=$1', [p.id]);
    const planoHistorico = existente?.plano ?? (Number(p.comissao_bps) === 300 ? 'PROFISSIONAL' : 'ESSENCIAL');

    await tx.query(
      `insert into comissoes_pedido_liquidacao
         (pedido_id, loja_id, plano, conta_origem, modelo_recebimento, comissao_bruta_centavos, tarifa_online_centavos,
          custo_meio_pagamento_centavos, estorno_comissao_centavos, situacao, motivo_indisponibilidade, liberada_em, conciliada_em, ficticio, atualizado_em)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())
       on conflict (pedido_id) do update set
         custo_meio_pagamento_centavos=excluded.custo_meio_pagamento_centavos,
         estorno_comissao_centavos=greatest(comissoes_pedido_liquidacao.estorno_comissao_centavos, excluded.estorno_comissao_centavos),
         situacao=excluded.situacao,
         motivo_indisponibilidade=excluded.motivo_indisponibilidade,
         liberada_em=coalesce(comissoes_pedido_liquidacao.liberada_em, excluded.liberada_em),
         conciliada_em=coalesce(excluded.conciliada_em, comissoes_pedido_liquidacao.conciliada_em),
         atualizado_em=now()`,
      [
        p.id,
        p.loja_id,
        planoHistorico,
        contaOrigem,
        entrada.modeloRecebimento ?? 'CENTRALIZADO',
        comissaoBruta,
        tarifaOnline,
        entrada.custoMeioPagamentoCentavos ?? 0,
        estornoComissao,
        situacaoEfetiva,
        motivo,
        situacaoEfetiva === 'LIBERADA' ? new Date().toISOString() : null,
        situacaoEfetiva === 'LIBERADA' ? new Date().toISOString() : null,
        !!p.teste,
      ],
    );

    const elegivel =
      situacaoEfetiva === 'LIBERADA' &&
      liquidoComissao > 0 &&
      (!p.teste || !!entrada.simulado);

    if (elegivel) {
      // A tarifa online NUNCA entra como comissão sacável! Apenas comissaoBruta (menos eventual estorno).
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, bruto_centavos, tarifa_centavos, referencia,
            pedido_id, loja_id, plano, simulado, observacao)
         values ('COMISSAO','CREDITO_LIBERADO',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         on conflict (referencia) do nothing`,
        [
          contaOrigem,
          comissaoBruta,
          comissaoBruta,
          0,
          `comissao-lib:${p.id}`,
          p.id,
          p.loja_id,
          planoHistorico,
          !!entrada.simulado,
          `Comissão do pedido #${p.numero} liberada e conciliada (tarifa online separada: ${tarifaOnline}c)`,
        ],
      );
    }

    if (estornoComissao > 0) {
      const [cred] = await tx.query('select id from receitas_ilook_lancamentos where referencia=$1', [`comissao-lib:${p.id}`]);
      if (cred) {
        const refEst = `comissao-estorno:${p.id}:${estornoComissao}`;
        await tx.query(
          `insert into receitas_ilook_lancamentos
             (origem, tipo, conta_origem, valor_centavos, referencia, pedido_id, loja_id, plano, simulado, observacao)
           values ('COMISSAO','ESTORNO_ORIGEM',$1,$2,$3,$4,$5,$6,$7,$8)
           on conflict (referencia) do nothing`,
          [contaOrigem, -estornoComissao, refEst, p.id, p.loja_id, planoHistorico, !!entrada.simulado, `Estorno de comissão no pedido #${p.numero}`],
        );
      }
    }

    return { pedidoId: p.id, comissaoBrutaCentavos: comissaoBruta, tarifaOnlineCentavos: tarifaOnline, situacao: situacaoEfetiva };
  });
}

// ============================================================================
// 5. RESUMO E TETO ÚNICO DE RECEITAS PRÓPRIAS DO FUNDADOR (SEÇÕES 1, 2, 3)
// ============================================================================

export type FiltrosReceitasFundador = {
  contaOrigem?: string;
  origem?: 'MENSALIDADE' | 'COMISSAO' | '';
  de?: string;
  ate?: string;
  lojaId?: string;
  plano?: string;
  competencia?: string;
  faturaId?: string;
  pedidoNumero?: string;
  situacao?: string;
};

export async function resumoReceitasFundador(banco: Banco, config: Config, filtros: FiltrosReceitasFundador = {}) {
  const contaOrigem = (filtros.contaOrigem || CONTA_ORIGEM_PADRAO).trim();
  const [contaDestino] = await banco.query("select * from conta_destino_ilook where id='PRINCIPAL'");
  const [snap] = await banco.query('select * from saldos_origem_provedor where conta_origem=$1', [contaOrigem]);

  // --- Mensalidades (agregado total da conta de origem para cálculo de saldo real) ---
  const [fatAgg] = await banco.query(
    `select
       coalesce(sum(bruto_centavos) filter (where status='approved' and not ativacao_tecnica), 0)::bigint as bruto_pago,
       coalesce(sum(tarifa_provedor_centavos) filter (where status='approved' and not ativacao_tecnica), 0)::bigint as taxas,
       coalesce(sum(liquido_centavos - ajuste_centavos) filter (where situacao_liquidacao='APROVADA_A_LIBERAR' and not ativacao_tecnica), 0)::bigint as a_liberar,
       coalesce(sum(liquido_centavos - ajuste_centavos) filter (where situacao_liquidacao in ('BLOQUEADA','CONTESTADA','DIVERGENCIA') and not ativacao_tecnica), 0)::bigint as bloqueado
     from faturas_assinatura
     where conta_recebedora=$1`,
    [contaOrigem],
  );

  // --- Comissões (agregado total da conta de origem; tarifa_online mantida separada!) ---
  const [comAgg] = await banco.query(
    `select
       coalesce(sum(comissao_bruta_centavos) filter (where situacao not in ('ESTORNADA_TOTAL')), 0)::bigint as bruto_pago,
       coalesce(sum(custo_meio_pagamento_centavos), 0)::bigint as taxas_meio_pagamento,
       coalesce(sum(tarifa_online_centavos), 0)::bigint as tarifa_online_separada,
       coalesce(sum(comissao_bruta_centavos - estorno_comissao_centavos) filter (where situacao in ('EM_GARANTIA','APROVADO_A_LIBERAR')), 0)::bigint as a_liberar,
       coalesce(sum(comissao_bruta_centavos - estorno_comissao_centavos) filter (where situacao in ('BLOQUEADA','CONTESTADA')), 0)::bigint as bloqueado
     from comissoes_pedido_liquidacao
     where conta_origem=$1`,
    [contaOrigem],
  );

  // --- Ledger imutável por origem ---
  const ledgerRows = await banco.query(
    `select origem,
       coalesce(sum(valor_centavos), 0)::bigint as saldo_contabil,
       coalesce(sum(valor_centavos) filter (where tipo='CREDITO_LIBERADO'), 0)::bigint as creditado,
       coalesce(sum(-valor_centavos) filter (where tipo in ('ESTORNO_ORIGEM','CONTESTACAO_BLOQUEIO')), 0)::bigint as devolucoes,
       coalesce(sum(valor_centavos) filter (where tipo in ('AJUSTE','DEVOLUCAO_BANCARIA','CONTESTACAO_LIBERACAO')), 0)::bigint as ajustes,
       coalesce(sum(-valor_centavos) filter (where tipo='BAIXA_MANUAL_EXTERNA'), 0)::bigint as baixa_manual
     from receitas_ilook_lancamentos
     where conta_origem=$1
     group by origem`,
    [contaOrigem],
  );
  const ledgerPorOrigem = Object.fromEntries(ledgerRows.map((r) => [r.origem, r]));

  // --- Saques do fundador (em andamento e concluídos por origem) ---
  const [saqAgg] = await banco.query(
    `select
       coalesce(sum(valor_mensalidades_centavos + alocacao_tarifa_mensalidades_centavos) filter (where status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO')), 0)::bigint as res_mens,
       coalesce(sum(valor_comissoes_centavos + alocacao_tarifa_comissoes_centavos) filter (where status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO')), 0)::bigint as res_com,
       coalesce(sum(valor_mensalidades_centavos) filter (where status='PAGO'), 0)::bigint as pago_mens,
       coalesce(sum(valor_comissoes_centavos) filter (where status='PAGO'), 0)::bigint as pago_com,
       coalesce(sum(tarifa_transferencia_centavos) filter (where status='PAGO'), 0)::bigint as tarifas_transferencia_pagas
     from saques_fundador
     where conta_origem=$1`,
    [contaOrigem],
  );

  // O saldo contábil do ledger já desconta RESERVA_SAQUE e devolve ESTORNO_RESERVA!
  const elegivelMensalidades = Number(ledgerPorOrigem.MENSALIDADE?.saldo_contabil ?? 0);
  const elegivelComissoes = Number(ledgerPorOrigem.COMISSAO?.saldo_contabil ?? 0);
  const elegivelMensalidadesPositivo = Math.max(0, elegivelMensalidades);
  const elegivelComissoesPositivo = Math.max(0, elegivelComissoes);
  const deficitProprioPendente = Math.abs(Math.min(0, elegivelMensalidades)) + Math.abs(Math.min(0, elegivelComissoes));

  // --- Obrigações de terceiros (Lojas + Entregadores) mantidas na conta de origem ---
  // 1. Pedidos pagos ainda em garantia (não entregues e não cancelados/estornados)
  const [garantiaRow] = await banco.query(
    `select coalesce(sum(
       (greatest(0, subtotal_centavos - coalesce(desconto_centavos,0))
        - round((greatest(0, subtotal_centavos - coalesce(desconto_centavos,0)) * comissao_bps)::numeric / 10000)::int
        - round((greatest(0, subtotal_centavos - coalesce(desconto_centavos,0)) * coalesce(taxa_pagamento_online_bps,0))::numeric / 10000)::int)
       + case when tipo_entrega='ENTREGA' then taxa_entrega_centavos else 0 end
     ), 0)::bigint as total_terceiros_garantia
     from pedidos
     where pago_em is not null and status not in ('AGUARDANDO_PAGAMENTO','ENTREGUE','CANCELADO','RECUSADO','PAGAMENTO_RECUSADO')`,
  );

  // 2. Repasses de lojas ainda não pagos (deduzindo apenas o que já saiu em saques_loja PAGO)
  const [repassesAbertos] = await banco.query(
    `select coalesce(sum(
       greatest(0, r.valor_centavos - coalesce((
         select sum(slr.valor_alocado_centavos)
         from saques_loja_repasses slr
         join saques_loja sl on sl.id = slr.saque_loja_id
         where slr.repasse_id = r.id and slr.ativo and sl.status = 'PAGO'
       ), 0))
     ), 0)::bigint as total
     from repasses r
     where r.status in ('A_PAGAR','ENVIANDO','ENVIADO','BLOQUEADO','FALHOU')`,
  );

  // 3. Carteira de entregadores + saques em andamento + ganhos pendentes fora da carteira
  const [carteiraEnt] = await banco.query(
    `select coalesce(sum(valor_centavos), 0)::bigint as disponivel from carteira_entregador_lancamentos`,
  );
  const [saquesEntEmCurso] = await banco.query(
    `select coalesce(sum(valor_centavos), 0)::bigint as pendente from saques_entregador where status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO')`,
  );
  const [ganhosLegado] = await banco.query(
    `select coalesce(sum(valor_centavos), 0)::bigint as pendente from ganhos_entregador where status in ('A_PAGAR','ENVIANDO','ENVIADO','BLOQUEADO','FALHOU')`,
  );

  const obrigacoesLojasCentavos = Number(repassesAbertos?.total ?? 0);
  const obrigacoesEntregadoresCentavos =
    Math.max(0, Number(carteiraEnt?.disponivel ?? 0)) +
    Number(saquesEntEmCurso?.pendente ?? 0) +
    Number(ganhosLegado?.pendente ?? 0);
  const obrigacoesGarantiaCentavos = Number(garantiaRow?.total_terceiros_garantia ?? 0);
  const obrigacoesTerceirosTotalCentavos = obrigacoesLojasCentavos + obrigacoesEntregadoresCentavos + obrigacoesGarantiaCentavos;

  // --- Cálculo do teto único de recursos próprios livres na conta de origem ---
  const reservasFundadorEmAndamento = Number(saqAgg?.res_mens ?? 0) + Number(saqAgg?.res_com ?? 0);
  const motivosIndisponibilidade: string[] = [];

  let conciliacaoValida = false;
  let recursosPropriosLivresCentavos = 0;

  if (!snap) {
    motivosIndisponibilidade.push('Conciliação da conta de origem ausente: registre ou atualize o saldo conciliado antes de sacar.');
  } else {
    const idadeMs = Date.now() - new Date(snap.conciliado_em).getTime();
    if (snap.divergente) {
      motivosIndisponibilidade.push(`Conciliação marcada como divergente: ${snap.motivo_divergencia ?? 'revisar extrato do provedor'}.`);
    } else if (idadeMs > MAX_IDADE_CONCILIACAO_MS) {
      motivosIndisponibilidade.push('Conciliação da conta de origem desatualizada (mais de 24h). Atualize o extrato conciliado.');
    } else {
      conciliacaoValida = true;
      const versaoSnap = Number(snap.versao ?? 1);
      // Desconta também saques PAGO executados DEPOIS desta versão de conciliação (antes de um novo extrato),
      // garantindo teto único imune a concorrência e mantendo invariante quando terceiros sacam antes de nova conciliação!
      const [pagosFundSnap] = await banco.query(
        `select coalesce(sum(debito_total_centavos), 0)::bigint as total
           from saques_fundador
          where conta_origem=$1 and status='PAGO' and conciliacao_versao=$2`,
        [contaOrigem, versaoSnap],
      );
      let pagosTerceirosSnap = 0;
      if (!snap.terceiros_ja_excluidos) {
        const [pagosLojaSnap] = await banco.query(
          `select coalesce(sum(valor_centavos + tarifa_centavos), 0)::bigint as total
             from saques_loja where status='PAGO' and conciliacao_versao=$1`,
          [versaoSnap],
        );
        const [pagosEntSnap] = await banco.query(
          `select coalesce(sum(valor_centavos), 0)::bigint as total
             from saques_entregador where status='PAGO' and conciliacao_versao=$1`,
          [versaoSnap],
        );
        pagosTerceirosSnap = Number(pagosLojaSnap?.total ?? 0) + Number(pagosEntSnap?.total ?? 0);
      }
      // Preserva terceiros somente se o provedor ainda os incluir no saldo disponível informado (evita duplo desconto!).
      const terceirosNoSaldo = snap.terceiros_ja_excluidos ? 0 : obrigacoesTerceirosTotalCentavos;
      // Despesas operacionais pendentes e reserva de risco são descontadas uma única vez aqui.
      const livreBruto =
        Number(snap.saldo_disponivel_provedor_centavos) -
        Number(pagosFundSnap?.total ?? 0) -
        pagosTerceirosSnap -
        terceirosNoSaldo -
        Number(snap.reserva_risco_centavos) -
        Number(snap.despesas_pendentes_centavos) -
        reservasFundadorEmAndamento -
        deficitProprioPendente;
      recursosPropriosLivresCentavos = Math.max(0, livreBruto);
    }
  }

  if (!contaDestino) {
    motivosIndisponibilidade.push('Conta bancária/Pix de destino do iLook ainda não cadastrada.');
  } else {
    if (!contaDestino.verificada_em) motivosIndisponibilidade.push('Conta de destino do iLook aguardando verificação de titularidade.');
    if (contaDestino.pausado_por_divergencia) {
      motivosIndisponibilidade.push(`Envios pausados por divergência: ${contaDestino.motivo_pausa ?? 'revisão necessária'}.`);
    }
  }

  // Teto único compartilhado entre as duas origens (nunca soma dois tetos que dependem do mesmo caixa!)
  const limiteGlobal = conciliacaoValida ? recursosPropriosLivresCentavos : 0;
  const disponivelMensalidadesCentavos = Math.min(elegivelMensalidadesPositivo, limiteGlobal);
  const disponivelComissoesCentavos = Math.min(elegivelComissoesPositivo, limiteGlobal);
  const disponivelAgoraTotalCentavos = Math.min(elegivelMensalidadesPositivo + elegivelComissoesPositivo, limiteGlobal);

  if (conciliacaoValida && elegivelMensalidadesPositivo + elegivelComissoesPositivo > limiteGlobal) {
    motivosIndisponibilidade.push(
      `Saldo livre próprio na conta de origem (${limiteGlobal} centavos) é menor que o total elegível; saque limitado ao caixa livre sem tocar valores de terceiros.`,
    );
  }

  // --- Listas detalhadas filtráveis (faturas, comissões, lançamentos e histórico de saques) ---
  const faturasConds = ['f.conta_recebedora = $1'];
  const faturasParams: any[] = [contaOrigem];
  if (filtros.lojaId) { faturasParams.push(filtros.lojaId); faturasConds.push(`f.loja_id = $${faturasParams.length}`); }
  if (filtros.plano) { faturasParams.push(filtros.plano); faturasConds.push(`f.plano = $${faturasParams.length}`); }
  if (filtros.competencia) { faturasParams.push(filtros.competencia); faturasConds.push(`f.competencia = $${faturasParams.length}`); }
  if (filtros.faturaId) { faturasParams.push(filtros.faturaId); faturasConds.push(`f.mp_fatura_id = $${faturasParams.length}`); }
  if (filtros.situacao) { faturasParams.push(filtros.situacao); faturasConds.push(`f.situacao_liquidacao = $${faturasParams.length}`); }
  if (filtros.de) { faturasParams.push(filtros.de); faturasConds.push(`coalesce(f.cobrada_em, f.atualizado_em)::date >= $${faturasParams.length}::date`); }
  if (filtros.ate) { faturasParams.push(filtros.ate); faturasConds.push(`coalesce(f.cobrada_em, f.atualizado_em)::date <= $${faturasParams.length}::date`); }

  const faturasDetalhe = await banco.query(
    `select f.*, l.nome_fantasia as loja_nome
       from faturas_assinatura f
       left join lojas l on l.id = f.loja_id
      where ${faturasConds.join(' and ')}
      order by coalesce(f.cobrada_em, f.atualizado_em) desc limit 100`,
    faturasParams,
  );

  const lancConds = ['r.conta_origem = $1'];
  const lancParams: any[] = [contaOrigem];
  if (filtros.origem === 'MENSALIDADE' || filtros.origem === 'COMISSAO') {
    lancParams.push(filtros.origem);
    lancConds.push(`r.origem = $${lancParams.length}`);
  }
  if (filtros.lojaId) { lancParams.push(filtros.lojaId); lancConds.push(`r.loja_id = $${lancParams.length}`); }
  if (filtros.plano) { lancParams.push(filtros.plano); lancConds.push(`r.plano = $${lancParams.length}`); }
  if (filtros.competencia) { lancParams.push(filtros.competencia); lancConds.push(`r.competencia = $${lancParams.length}`); }
  if (filtros.faturaId) { lancParams.push(filtros.faturaId); lancConds.push(`r.mp_fatura_id = $${lancParams.length}`); }
  if (filtros.pedidoNumero && /^\d+$/.test(filtros.pedidoNumero)) {
    lancParams.push(Number(filtros.pedidoNumero));
    lancConds.push(`p.numero = $${lancParams.length}`);
  }
  if (filtros.de) { lancParams.push(filtros.de); lancConds.push(`r.criado_em::date >= $${lancParams.length}::date`); }
  if (filtros.ate) { lancParams.push(filtros.ate); lancConds.push(`r.criado_em::date <= $${lancParams.length}::date`); }

  const lancamentos = await banco.query(
    `select r.*, l.nome_fantasia as loja_nome, p.numero as pedido_numero
       from receitas_ilook_lancamentos r
       left join lojas l on l.id = r.loja_id
       left join pedidos p on p.id = r.pedido_id
      where ${lancConds.join(' and ')}
      order by r.criado_em desc limit 200`,
    lancParams,
  );

  const historicoSaques = await banco.query(
    `select id, modalidade, conta_origem, valor_mensalidades_centavos, valor_comissoes_centavos,
            valor_solicitado_centavos, tarifa_transferencia_centavos, alocacao_tarifa_mensalidades_centavos,
            alocacao_tarifa_comissoes_centavos, debito_total_centavos, valor_liquido_centavos,
            titular_nome, chave_mascarada, tipo_chave_pix, instituicao, prazo_estimado, provedor,
            status, comprovante, end_to_end_id, simulado, erro, criado_em, enviado_em, pago_em
       from saques_fundador
      where conta_origem=$1
      order by criado_em desc limit 100`,
    [contaOrigem],
  );

  return {
    contaOrigem,
    disponivelParaSacarAgoraCentavos: disponivelAgoraTotalCentavos,
    recursosPropriosLivresCentavos,
    obrigacoesTerceirosProtegidasCentavos: obrigacoesTerceirosTotalCentavos,
    detalheTerceiros: {
      lojasCentavos: obrigacoesLojasCentavos,
      entregadoresCentavos: obrigacoesEntregadoresCentavos,
      emGarantiaCentavos: obrigacoesGarantiaCentavos,
    },
    separadoForaDoSaque: {
      tarifaOnlineCentavos: Number(comAgg?.tarifa_online_separada ?? 0),
      custoMeioPagamentoPedidosCentavos: Number(comAgg?.taxas_meio_pagamento ?? 0),
      tarifasTransferenciaPagasCentavos: Number(saqAgg?.tarifas_transferencia_pagas ?? 0),
      reservaRiscoCentavos: Number(snap?.reserva_risco_centavos ?? 0),
      despesasPendentesCentavos: Number(snap?.despesas_pendentes_centavos ?? 0),
    },
    ultimaConciliacao: snap
      ? {
          conciliadoEm: snap.conciliado_em instanceof Date ? snap.conciliado_em.toISOString() : snap.conciliado_em,
          fonte: snap.fonte_conciliacao,
          provedor: snap.provedor,
          saldoDisponivelProvedorCentavos: Number(snap.saldo_disponivel_provedor_centavos),
          divergente: !!snap.divergente,
          valida: conciliacaoValida,
        }
      : null,
    motivosIndisponibilidade,
    saquesReaisHabilitados: config.saquesPixHabilitados,
    simulacaoDisponivel: config.rotasDev,
    contaDestino: await obterContaDestinoIlook(banco),
    cartoes: {
      mensalidades: {
        titulo: 'Mensalidades dos lojistas',
        brutoPagoCentavos: Number(fatAgg?.bruto_pago ?? 0),
        taxasCentavos: Number(fatAgg?.taxas ?? 0),
        liquidoALiberarCentavos: Number(fatAgg?.a_liberar ?? 0),
        bloqueiosCentavos: Number(fatAgg?.bloqueado ?? 0),
        elegivelRemanescenteCentavos: elegivelMensalidadesPositivo,
        disponivelCentavos: disponivelMensalidadesCentavos,
        reservadoEmAndamentoCentavos: Number(saqAgg?.res_mens ?? 0),
        saquesConcluidosCentavos: Number(saqAgg?.pago_mens ?? 0) + Number(ledgerPorOrigem.MENSALIDADE?.baixa_manual ?? 0),
        devolucoesCentavos: Number(ledgerPorOrigem.MENSALIDADE?.devolucoes ?? 0),
        ajustesCentavos: Number(ledgerPorOrigem.MENSALIDADE?.ajustes ?? 0) - Math.abs(Math.min(0, elegivelMensalidades)),
      },
      comissoes: {
        titulo: 'Comissões das vendas',
        brutoPagoCentavos: Number(comAgg?.bruto_pago ?? 0),
        taxasCentavos: Number(comAgg?.taxas_meio_pagamento ?? 0),
        liquidoALiberarCentavos: Number(comAgg?.a_liberar ?? 0),
        bloqueiosCentavos: Number(comAgg?.bloqueado ?? 0),
        elegivelRemanescenteCentavos: elegivelComissoesPositivo,
        disponivelCentavos: disponivelComissoesCentavos,
        reservadoEmAndamentoCentavos: Number(saqAgg?.res_com ?? 0),
        saquesConcluidosCentavos: Number(saqAgg?.pago_com ?? 0) + Number(ledgerPorOrigem.COMISSAO?.baixa_manual ?? 0),
        devolucoesCentavos: Number(ledgerPorOrigem.COMISSAO?.devolucoes ?? 0),
        ajustesCentavos: Number(ledgerPorOrigem.COMISSAO?.ajustes ?? 0) - Math.abs(Math.min(0, elegivelComissoes)),
      },
    },
    faturasMensalidades: faturasDetalhe.map((f) => ({
      mpFaturaId: f.mp_fatura_id,
      mpAssinaturaId: f.mp_assinatura_id,
      mpPagamentoId: f.mp_pagamento_id ?? null,
      lojaId: f.loja_id ?? null,
      lojaNome: f.loja_nome ?? null,
      plano: f.plano ?? null,
      competencia: f.competencia ?? null,
      contaRecebedora: f.conta_recebedora,
      moeda: f.moeda,
      brutoCentavos: Number(f.bruto_centavos ?? 0),
      descontoCentavos: Number(f.desconto_centavos ?? 0),
      tarifaProvedorCentavos: Number(f.tarifa_provedor_centavos ?? 0),
      liquidoCentavos: Number(f.liquido_centavos ?? 0),
      ajusteCentavos: Number(f.ajuste_centavos ?? 0),
      status: f.status,
      situacaoLiquidacao: f.situacao_liquidacao,
      cobradaEm: f.cobrada_em instanceof Date ? f.cobrada_em.toISOString() : f.cobrada_em ?? null,
      liberadaEm: f.liberada_em instanceof Date ? f.liberada_em.toISOString() : f.liberada_em ?? null,
      observacao: f.observacao ?? null,
    })),
    extrato: lancamentos.map((l) => ({
      id: l.id,
      origem: l.origem,
      tipo: l.tipo,
      valorCentavos: Number(l.valor_centavos),
      brutoCentavos: l.bruto_centavos != null ? Number(l.bruto_centavos) : null,
      tarifaCentavos: Number(l.tarifa_centavos ?? 0),
      referencia: l.referencia,
      lojaNome: l.loja_nome ?? null,
      plano: l.plano ?? null,
      competencia: l.competencia ?? null,
      mpFaturaId: l.mp_fatura_id ?? null,
      pedidoNumero: l.pedido_numero ?? null,
      simulado: !!l.simulado,
      observacao: l.observacao ?? null,
      em: l.criado_em instanceof Date ? l.criado_em.toISOString() : l.criado_em,
    })),
    historicoSaques: historicoSaques.map((s) => ({
      id: s.id,
      modalidade: s.modalidade,
      valorMensalidadesCentavos: Number(s.valor_mensalidades_centavos),
      valorComissoesCentavos: Number(s.valor_comissoes_centavos),
      valorSolicitadoCentavos: Number(s.valor_solicitado_centavos),
      tarifaTransferenciaCentavos: Number(s.tarifa_transferencia_centavos),
      alocacaoTarifaMensalidadesCentavos: Number(s.alocacao_tarifa_mensalidades_centavos),
      alocacaoTarifaComissoesCentavos: Number(s.alocacao_tarifa_comissoes_centavos),
      debitoTotalCentavos: Number(s.debito_total_centavos),
      valorLiquidoCentavos: Number(s.valor_liquido_centavos),
      titularNome: s.titular_nome,
      chaveMascarada: s.chave_mascarada,
      instituicao: s.instituicao ?? null,
      prazoEstimado: s.prazo_estimado ?? null,
      provedor: s.provedor,
      status: s.status,
      comprovante: s.comprovante ?? null,
      endToEndId: s.end_to_end_id ?? null,
      simulado: !!s.simulado,
      seloSimulacao: s.simulado ? SELO_SIMULACAO : null,
      erro: s.erro ?? null,
      criadoEm: s.criado_em instanceof Date ? s.criado_em.toISOString() : s.criado_em,
      pagoEm: s.pago_em instanceof Date ? s.pago_em.toISOString() : s.pago_em ?? null,
    })),
  };
}

// ============================================================================
// 6. PRÉVIA, CONFIRMAÇÃO REFORÇADA E EXECUÇÃO ATÔMICA DE SAQUE DO FUNDADOR
// ============================================================================

function resolverProvedorParaSaque(ctx: ContextoTesouraria, simulado: boolean): ProvedorPixSaida {
  if (simulado) {
    if (!ctx.config.rotasDev) throw proibido('Saque simulado permitido apenas em ambiente de desenvolvimento/teste.');
    return ctx.simulador ?? new ProvedorPixSaidaSimulado();
  }
  if (!ctx.config.saquesPixHabilitados || !ctx.provedorPix) {
    throw conflito('Saques Pix reais estão desligados até homologação e autorização do provedor. Nenhuma transferência bancária foi iniciada.');
  }
  return ctx.provedorPix;
}

function hashConfirmacao(dados: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(dados)).digest('hex');
}

export async function preVisualizarSaqueFundador(
  ctx: ContextoTesouraria,
  usuarioId: string,
  corpo: {
    modalidade?: unknown;
    contaOrigem?: string;
    valorMensalidadesCentavos?: unknown;
    valorComissoesCentavos?: unknown;
    sacarTudo?: unknown;
    simulado?: unknown;
  },
) {
  await exigirFundadorFinanceiro(ctx.banco, usuarioId);
  const modalidade = corpo.modalidade;
  exigir(
    modalidade === 'MENSALIDADE' || modalidade === 'COMISSAO' || modalidade === 'CONJUNTO',
    'Escolha uma modalidade válida: MENSALIDADE, COMISSAO ou CONJUNTO.',
  );
  const simulado = corpo.simulado === true;
  const provedor = resolverProvedorParaSaque(ctx, simulado);
  const contaOrigem = (corpo.contaOrigem || CONTA_ORIGEM_PADRAO).trim();

  const resumo = await resumoReceitasFundador(ctx.banco, ctx.config, { contaOrigem });
  if (!resumo.ultimaConciliacao?.valida) {
    throw conflito(resumo.motivosIndisponibilidade[0] || 'Conciliação da conta de origem inválida ou ausente.');
  }
  if (!resumo.contaDestino) throw conflito('Cadastre a conta bancária/Pix verificada do iLook antes de sacar.');
  if (!resumo.contaDestino.verificada) throw conflito('A conta de destino do iLook precisa ser verificada após o cadastro ou troca de chave.');
  if (resumo.contaDestino.pausadoPorDivergencia) {
    throw conflito(`Novos saques pausados por divergência: ${resumo.contaDestino.motivoPausa ?? 'revisão obrigatória'}.`);
  }

  const dispMens = resumo.cartoes.mensalidades.disponivelCentavos;
  const dispCom = resumo.cartoes.comissoes.disponivelCentavos;
  const elegMens = resumo.cartoes.mensalidades.elegivelRemanescenteCentavos;
  const elegCom = resumo.cartoes.comissoes.elegivelRemanescenteCentavos;
  const tetoLivre = resumo.recursosPropriosLivresCentavos;
  const sacarTudo = corpo.sacarTudo === true;

  let valMens = 0;
  let valCom = 0;

  if (modalidade === 'MENSALIDADE') {
    if (sacarTudo) {
      const tarifaEst = provedor.tarifaPrevistaCentavos(dispMens, true);
      valMens = Math.max(0, dispMens - tarifaEst);
    } else {
      valMens = Number(corpo.valorMensalidadesCentavos ?? 0);
      exigir(Number.isSafeInteger(valMens) && valMens > 0, 'Informe um valor positivo de mensalidades.');
      if (valMens > elegMens) {
        throw conflito(`Valor solicitado (${valMens}c) excede o saldo liberado de mensalidades (${elegMens}c). Comissões livres não são usadas nesta opção.`);
      }
      if (valMens > dispMens) {
        throw conflito(`Valor solicitado (${valMens}c) excede o limite disponível agora para mensalidades (${dispMens}c).`);
      }
    }
  } else if (modalidade === 'COMISSAO') {
    if (sacarTudo) {
      const tarifaEst = provedor.tarifaPrevistaCentavos(dispCom, true);
      valCom = Math.max(0, dispCom - tarifaEst);
    } else {
      valCom = Number(corpo.valorComissoesCentavos ?? 0);
      exigir(Number.isSafeInteger(valCom) && valCom > 0, 'Informe um valor positivo de comissões.');
      if (valCom > elegCom) {
        throw conflito(`Valor solicitado (${valCom}c) excede o saldo liberado de comissões (${elegCom}c). Mensalidades livres não são usadas nesta opção.`);
      }
      if (valCom > dispCom) {
        throw conflito(`Valor solicitado (${valCom}c) excede o limite disponível agora para comissões (${dispCom}c).`);
      }
    }
  } else {
    // CONJUNTO
    if (sacarTudo) {
      const totalDisp = Math.min(elegMens + elegCom, tetoLivre);
      const tarifaEst = provedor.tarifaPrevistaCentavos(totalDisp, true);
      let liquidoDisp = Math.max(0, totalDisp - tarifaEst);
      valMens = Math.min(elegMens, liquidoDisp);
      valCom = Math.min(elegCom, Math.max(0, liquidoDisp - valMens));
    } else {
      valMens = Number(corpo.valorMensalidadesCentavos ?? 0);
      valCom = Number(corpo.valorComissoesCentavos ?? 0);
      exigir(Number.isSafeInteger(valMens) && valMens >= 0 && Number.isSafeInteger(valCom) && valCom >= 0, 'Valores inválidos para saque conjunto.');
      exigir(valMens > 0 || valCom > 0, 'Informe pelo menos um valor positivo para sacar.');
      if (valMens > elegMens) throw conflito(`Parcela de mensalidades (${valMens}c) excede o saldo liberado de mensalidades (${elegMens}c).`);
      if (valCom > elegCom) throw conflito(`Parcela de comissões (${valCom}c) excede o saldo liberado de comissões (${elegCom}c).`);
    }
  }

  const valorSolicitado = valMens + valCom;
  exigir(valorSolicitado > 0, 'Não há saldo disponível suficiente para saque após considerar limites e tarifas.');
  if (valorSolicitado < provedor.valorMinimoCentavos) {
    throw conflito(`O valor mínimo para transferência neste provedor é ${provedor.valorMinimoCentavos} centavos.`);
  }

  const tarifaTransferencia = provedor.tarifaPrevistaCentavos(valorSolicitado, true);
  const { tarifaMensalidades, tarifaComissoes } = alocarTarifaEntreOrigens(tarifaTransferencia, valMens, valCom);
  const debitoTotal = valorSolicitado + tarifaTransferencia;

  if (valMens + tarifaMensalidades > elegMens) {
    throw conflito(`Débito total em mensalidades (${valMens + tarifaMensalidades}c, incluindo tarifa) excede o saldo liberado de mensalidades (${elegMens}c).`);
  }
  if (valCom + tarifaComissoes > elegCom) {
    throw conflito(`Débito total em comissões (${valCom + tarifaComissoes}c, incluindo tarifa) excede o saldo liberado de comissões (${elegCom}c).`);
  }
  if (debitoTotal > tetoLivre) {
    throw conflito(`Débito total (${debitoTotal}c) excede os recursos próprios livres na conta de origem (${tetoLivre}c). Saldos de terceiros protegidos.`);
  }

  const payloadHash = {
    modalidade,
    contaOrigem,
    valMens,
    valCom,
    tarifaTransferencia,
    debitoTotal,
    destinoVersao: resumo.contaDestino.versao,
    provedor: provedor.nome,
  };
  const cHash = hashConfirmacao(payloadHash);
  const [conf] = await ctx.banco.query<{ id: string }>(
    `insert into confirmacoes_saque_fundador
       (usuario_id, modalidade, conta_origem, valor_mensalidades_centavos, valor_comissoes_centavos,
        tarifa_transferencia_centavos, debito_total_centavos, destino_versao, confirmacao_hash, expira_em)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+interval '5 minutes') returning id`,
    [usuarioId, modalidade, contaOrigem, valMens, valCom, tarifaTransferencia, debitoTotal, resumo.contaDestino.versao, cHash],
  );

  return {
    confirmacaoId: conf.id,
    confirmacaoHash: cHash,
    modalidade,
    contaOrigem,
    pixUnico: true,
    valorMensalidadesCentavos: valMens,
    valorComissoesCentavos: valCom,
    valorSolicitadoCentavos: valorSolicitado,
    tarifaTransferenciaCentavos: tarifaTransferencia,
    alocacaoTarifaMensalidadesCentavos: tarifaMensalidades,
    alocacaoTarifaComissoesCentavos: tarifaComissoes,
    debitoTotalCentavos: debitoTotal,
    valorLiquidoPrevistoCentavos: valorSolicitado,
    saldoRestanteMensalidadesCentavos: elegMens - (valMens + tarifaMensalidades),
    saldoRestanteComissoesCentavos: elegCom - (valCom + tarifaComissoes),
    destino: {
      titularNome: resumo.contaDestino.titularNome,
      chaveMascarada: resumo.contaDestino.chaveMascarada,
      instituicao: resumo.contaDestino.instituicao,
      versao: resumo.contaDestino.versao,
    },
    prazoEstimado: provedor.prazoEstimado,
    provedor: provedor.nome,
    simulado,
    seloSimulacao: simulado ? SELO_SIMULACAO : null,
  };
}

export async function confirmarSaqueFundador(
  ctx: ContextoTesouraria,
  usuarioId: string,
  corpo: {
    confirmacaoId?: unknown;
    senha?: unknown;
    idempotencia?: unknown;
    simulado?: unknown;
  },
) {
  const fundador = await exigirFundadorFinanceiro(ctx.banco, usuarioId);
  exigir(typeof corpo.confirmacaoId === 'string' && corpo.confirmacaoId.length > 10, 'Confirmação prévia obrigatória.');
  exigir(typeof corpo.senha === 'string' && corpo.senha.length >= 6, 'Informe sua senha para autenticação reforçada.');
  const senhaOk = await conferirSenha(corpo.senha, fundador.senha_hash);
  if (!senhaOk) throw proibido('Autenticação reforçada recusada: senha incorreta.');

  const simulado = corpo.simulado === true;
  const provedor = resolverProvedorParaSaque(ctx, simulado);
  const idempotencia =
    typeof corpo.idempotencia === 'string' && corpo.idempotencia.trim().length >= 8
      ? corpo.idempotencia.trim().slice(0, 100)
      : `fundador-${corpo.confirmacaoId}`;

  // Se já existe um saque criado com a mesma chave de idempotência, devolve sem duplicar reserva!
  const [jaCriado] = await ctx.banco.query('select * from saques_fundador where idempotencia=$1', [idempotencia]);
  if (jaCriado) {
    return formatarSaqueFundador(jaCriado);
  }

  // Reserva atômica sob trava transacional + recálculo integral no servidor
  const reservado = await ctx.banco.transacao(async (tx) => {
    const [dest] = await tx.query("select * from conta_destino_ilook where id='PRINCIPAL' for update");
    if (!dest || !dest.verificada_em) throw conflito('Conta de destino não verificada. Refaça a verificação.');
    if (dest.pausado_por_divergencia) throw conflito('Novos saques pausados por divergência financeira.');

    const [conf] = await tx.query(
      'select * from confirmacoes_saque_fundador where id=$1 and usuario_id=$2 for update',
      [corpo.confirmacaoId, usuarioId],
    );
    if (!conf) throw naoEncontrado('Prévia de confirmação não encontrada.');
    if (conf.usado_em) throw conflito('Esta confirmação já foi utilizada.');
    if (new Date(conf.expira_em) <= new Date()) throw conflito('Confirmação expirada. Gere uma nova prévia.');

    // Trava também o saldo da conta de origem contra concorrência entre duas abas!
    const [snapLock] = await tx.query('select versao from saldos_origem_provedor where conta_origem=$1 for update', [conf.conta_origem]);
    const versaoConciliacao = Number(snapLock?.versao ?? 0);

    if (Number(dest.versao) !== Number(conf.destino_versao)) {
      throw conflito('A conta de destino foi alterada após a prévia. Solicite nova confirmação.');
    }

    const resumoAtual = await resumoReceitasFundador(tx, ctx.config, { contaOrigem: conf.conta_origem });
    if (!resumoAtual.ultimaConciliacao?.valida) {
      throw conflito('Conciliação da conta de origem inválida no momento da confirmação.');
    }

    const valMens = Number(conf.valor_mensalidades_centavos);
    const valCom = Number(conf.valor_comissoes_centavos);
    const valSolicitado = valMens + valCom;
    const tarifaAtual = provedor.tarifaPrevistaCentavos(valSolicitado, true);
    if (tarifaAtual !== Number(conf.tarifa_transferencia_centavos)) {
      throw conflito('A tarifa de transferência mudou. Gere uma nova prévia para confirmar.');
    }

    const { tarifaMensalidades, tarifaComissoes } = alocarTarifaEntreOrigens(tarifaAtual, valMens, valCom);
    const debitoTotal = valSolicitado + tarifaAtual;
    const elegMens = resumoAtual.cartoes.mensalidades.elegivelRemanescenteCentavos;
    const elegCom = resumoAtual.cartoes.comissoes.elegivelRemanescenteCentavos;
    const tetoLivre = resumoAtual.recursosPropriosLivresCentavos;

    if (valMens + tarifaMensalidades > elegMens) {
      throw conflito(`Saldo liberado de mensalidades insuficiente no recálculo (${elegMens}c disponíveis).`);
    }
    if (valCom + tarifaComissoes > elegCom) {
      throw conflito(`Saldo liberado de comissões insuficiente no recálculo (${elegCom}c disponíveis).`);
    }
    if (debitoTotal > tetoLivre) {
      throw conflito(`Recursos próprios livres insuficientes no recálculo (${tetoLivre}c disponíveis). Saldos de terceiros preservados.`);
    }

    const saqueId = randomUUID();
    const [saque] = await tx.query(
      `insert into saques_fundador
         (id, solicitado_por, modalidade, conta_origem, valor_mensalidades_centavos, valor_comissoes_centavos,
          valor_solicitado_centavos, tarifa_transferencia_centavos, alocacao_tarifa_mensalidades_centavos,
          alocacao_tarifa_comissoes_centavos, debito_total_centavos, valor_liquido_centavos,
          titular_nome, chave_pix_cifrada, chave_mascarada, tipo_chave_pix, instituicao, prazo_estimado,
          provedor, status, idempotencia, simulado, confirmacao_hash, conciliacao_versao)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'ENVIANDO',$20,$21,$22,$23)
       returning *`,
      [
        saqueId,
        usuarioId,
        conf.modalidade,
        conf.conta_origem,
        valMens,
        valCom,
        valSolicitado,
        tarifaAtual,
        tarifaMensalidades,
        tarifaComissoes,
        debitoTotal,
        valSolicitado,
        dest.titular_nome,
        dest.chave_pix_cifrada,
        dest.chave_mascarada,
        dest.tipo_chave_pix,
        dest.instituicao ?? null,
        provedor.prazoEstimado,
        provedor.nome,
        idempotencia,
        simulado,
        conf.confirmacao_hash,
        versaoConciliacao,
      ],
    );

    // Reserva atômica separada por origem no ledger (mesmo no Pix conjunto, preserva o histórico de cada origem!)
    if (valMens + tarifaMensalidades > 0) {
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, tarifa_centavos, referencia, saque_fundador_id, simulado, observacao)
         values ('MENSALIDADE','RESERVA_SAQUE',$1,$2,$3,$4,$5,$6,$7)`,
        [
          conf.conta_origem,
          -(valMens + tarifaMensalidades),
          tarifaMensalidades,
          `saque-fundador-res-mens:${saqueId}`,
          saqueId,
          simulado,
          simulado ? `Reserva de mensalidades (${SELO_SIMULACAO})` : 'Reserva de mensalidades para transferência Pix à conta do iLook',
        ],
      );
      await tx.query(
        `insert into saques_fundador_alocacoes (saque_fundador_id, origem, valor_centavos, tarifa_alocada_centavos)
         values ($1,'MENSALIDADE',$2,$3)`,
        [saqueId, valMens, tarifaMensalidades],
      );
    }

    if (valCom + tarifaComissoes > 0) {
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, tarifa_centavos, referencia, saque_fundador_id, simulado, observacao)
         values ('COMISSAO','RESERVA_SAQUE',$1,$2,$3,$4,$5,$6,$7)`,
        [
          conf.conta_origem,
          -(valCom + tarifaComissoes),
          tarifaComissoes,
          `saque-fundador-res-com:${saqueId}`,
          saqueId,
          simulado,
          simulado ? `Reserva de comissões (${SELO_SIMULACAO})` : 'Reserva de comissões para transferência Pix à conta do iLook',
        ],
      );
      await tx.query(
        `insert into saques_fundador_alocacoes (saque_fundador_id, origem, valor_centavos, tarifa_alocada_centavos)
         values ($1,'COMISSAO',$2,$3)`,
        [saqueId, valCom, tarifaComissoes],
      );
    }

    await tx.query('update confirmacoes_saque_fundador set usado_em=now() where id=$1', [conf.id]);
    await registrarAuditoria(tx, {
      entidade: 'FUNDADOR',
      entidadeId: saqueId,
      atorId: usuarioId,
      acao: 'SAQUE_RESERVADO_E_ENVIANDO',
      origem: conf.modalidade,
      valorCentavos: valSolicitado,
      destinoMascarado: dest.chave_mascarada,
      provedor: provedor.nome,
      detalhe: { valMens, valCom, tarifaAtual, debitoTotal, simulado },
    });

    return { saque, chavePixClara: String(decifrar(dest.chave_pix_cifrada)) };
  });

  // Envio externo / simulado FORA da transação do banco
  const s = reservado.saque;
  try {
    const resp = await provedor.criarTransferenciaPix({
      referenciaInterna: `fundador_${s.id}`,
      valorCentavos: Number(s.valor_solicitado_centavos),
      tipoChave: s.tipo_chave_pix,
      chavePix: reservado.chavePixClara,
      idempotencia: s.idempotencia,
      descricao: `Transferencia iLook (${s.modalidade})`,
      mesmaTitularidade: true,
    });

    const [atualizado] = await ctx.banco.query(
      `update saques_fundador
          set status=$2, provedor_lote_id=$3, provedor_transacao_id=$4, end_to_end_id=$5,
              comprovante=$6, enviado_em=now(), pago_em=case when $2='PAGO' then now() else pago_em end,
              tentativas=tentativas+1, atualizado_em=now()
        where id=$1 returning *`,
      [
        s.id,
        resp.statusInicial,
        resp.loteId,
        resp.transacaoId,
        resp.endToEndId ?? null,
        resp.statusInicial === 'PAGO'
          ? (resp.simulado ? `${SELO_SIMULACAO} · ${resp.endToEndId ?? resp.transacaoId}` : (resp.endToEndId ?? `${resp.loteId}/${resp.transacaoId}`))
          : null,
      ],
    );
    await registrarAuditoria(ctx.banco, {
      entidade: 'FUNDADOR',
      entidadeId: s.id,
      atorId: usuarioId,
      acao: `ENVIO_${resp.statusInicial}`,
      origem: s.modalidade,
      valorCentavos: Number(s.valor_solicitado_centavos),
      destinoMascarado: s.chave_mascarada,
      provedor: resp.provedor,
      identificadorExterno: resp.transacaoId,
    });
    return formatarSaqueFundador(atualizado);
  } catch (erro: any) {
    // Se a resposta for incerta (perda de rede após envio), MANTÉM RESERVADO em EM_CONCILIACAO!
    if (erro?.respostaIncerta) {
      const [conc] = await ctx.banco.query(
        `update saques_fundador
            set status='EM_CONCILIACAO', provedor_lote_id=coalesce($2, provedor_lote_id),
                provedor_transacao_id=coalesce($3, provedor_transacao_id),
                erro=$4, enviado_em=coalesce(enviado_em, now()), tentativas=tentativas+1, atualizado_em=now()
          where id=$1 returning *`,
        [s.id, erro.loteId ?? null, erro.transacaoId ?? null, String(erro.message ?? 'Resposta incerta; aguardando conciliação').slice(0, 400)],
      );
      await registrarAuditoria(ctx.banco, {
        entidade: 'FUNDADOR',
        entidadeId: s.id,
        atorId: usuarioId,
        acao: 'EM_CONCILIACAO_RESPOSTA_INCERTA',
        origem: s.modalidade,
        valorCentavos: Number(s.valor_solicitado_centavos),
        destinoMascarado: s.chave_mascarada,
        provedor: provedor.nome,
        identificadorExterno: erro.transacaoId ?? null,
      });
      return formatarSaqueFundador(conc);
    }

    // Falha definitiva antes da efetivação: devolve reserva uma única vez às origens corretas!
    await devolverReservaSaqueFundador(ctx.banco, s.id, String(erro?.message ?? erro), usuarioId);
    const [falho] = await ctx.banco.query('select * from saques_fundador where id=$1', [s.id]);
    return formatarSaqueFundador(falho);
  }
}

export async function devolverReservaSaqueFundador(banco: Banco, saqueId: string, motivo: string, atorId?: string | null) {
  await banco.transacao(async (tx) => {
    const [s] = await tx.query(
      "select * from saques_fundador where id=$1 and status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO') for update",
      [saqueId],
    );
    if (!s) return;
    await tx.query(
      "update saques_fundador set status='FALHOU', erro=$2, atualizado_em=now() where id=$1",
      [saqueId, motivo.slice(0, 500)],
    );
    const devMens = Number(s.valor_mensalidades_centavos) + Number(s.alocacao_tarifa_mensalidades_centavos);
    const devCom = Number(s.valor_comissoes_centavos) + Number(s.alocacao_tarifa_comissoes_centavos);
    if (devMens > 0) {
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, referencia, saque_fundador_id, simulado, observacao)
         values ('MENSALIDADE','ESTORNO_RESERVA',$1,$2,$3,$4,$5,$6) on conflict (referencia) do nothing`,
        [s.conta_origem, devMens, `saque-fundador-est-mens:${saqueId}`, saqueId, !!s.simulado, `Devolução de reserva (falha definitiva): ${motivo.slice(0, 200)}`],
      );
    }
    if (devCom > 0) {
      await tx.query(
        `insert into receitas_ilook_lancamentos
           (origem, tipo, conta_origem, valor_centavos, referencia, saque_fundador_id, simulado, observacao)
         values ('COMISSAO','ESTORNO_RESERVA',$1,$2,$3,$4,$5,$6) on conflict (referencia) do nothing`,
        [s.conta_origem, devCom, `saque-fundador-est-com:${saqueId}`, saqueId, !!s.simulado, `Devolução de reserva (falha definitiva): ${motivo.slice(0, 200)}`],
      );
    }
    await registrarAuditoria(tx, {
      entidade: 'FUNDADOR',
      entidadeId: saqueId,
      atorId: atorId ?? null,
      acao: 'RESERVA_DEVOLVIDA_FALHA_DEFINITIVA',
      origem: s.modalidade,
      valorCentavos: Number(s.debito_total_centavos),
      destinoMascarado: s.chave_mascarada,
      provedor: s.provedor,
      detalhe: { devMens, devCom, motivo },
    });
  });
}

/** Concilia saque do fundador via consulta autenticada ao provedor original (nunca aciona segundo provedor!). */
export async function conciliarSaqueFundador(ctx: ContextoTesouraria, saqueId: string, atorId?: string | null) {
  const [s] = await ctx.banco.query('select * from saques_fundador where id=$1', [saqueId]);
  if (!s) throw naoEncontrado('Saque não encontrado.');
  if (['PAGO', 'FALHOU', 'CANCELADO'].includes(s.status)) return formatarSaqueFundador(s);
  const provedor = resolverProvedorParaSaque(ctx, !!s.simulado);
  if (!s.provedor_lote_id || !s.provedor_transacao_id) {
    return formatarSaqueFundador(s);
  }
  const estado = await provedor.consultarTransferencia(s.provedor_lote_id, s.provedor_transacao_id, {
    referencia: `fundador_${s.id}`,
    valorCentavos: Number(s.valor_solicitado_centavos),
  });
  if (estado.status === 'PAGO') {
    const comprovante = s.simulado
      ? `${SELO_SIMULACAO} · ${estado.endToEndId ?? s.provedor_transacao_id}`
      : (estado.endToEndId ?? `${s.provedor_lote_id}/${s.provedor_transacao_id}`);
    const [pago] = await ctx.banco.query(
      `update saques_fundador set status='PAGO', end_to_end_id=coalesce($2, end_to_end_id), comprovante=$3,
          pago_em=coalesce(pago_em, now()), erro=null, atualizado_em=now()
        where id=$1 and status in ('ENVIADO','EM_CONCILIACAO','ENVIANDO') returning *`,
      [s.id, estado.endToEndId ?? null, comprovante],
    );
    if (pago) {
      await registrarAuditoria(ctx.banco, {
        entidade: 'FUNDADOR',
        entidadeId: s.id,
        atorId,
        acao: 'CONCILIACAO_CONFIRMADA_PAGO',
        origem: s.modalidade,
        valorCentavos: Number(s.valor_solicitado_centavos),
        destinoMascarado: s.chave_mascarada,
        provedor: s.provedor,
        identificadorExterno: estado.endToEndId ?? s.provedor_transacao_id,
      });
      return formatarSaqueFundador(pago);
    }
  } else if (estado.status === 'FALHOU') {
    await devolverReservaSaqueFundador(ctx.banco, s.id, estado.detalhe || 'Recusado pelo provedor', atorId);
  } else if (estado.status === 'DEVOLVIDO') {
    await registrarDevolucaoBancariaSaqueFundador(ctx.banco, s.id, estado.detalhe || 'Devolução bancária Pix', atorId);
  }
  const [atual] = await ctx.banco.query('select * from saques_fundador where id=$1', [saqueId]);
  return formatarSaqueFundador(atual);
}

export async function registrarDevolucaoBancariaSaqueFundador(banco: Banco, saqueId: string, motivo: string, atorId?: string | null) {
  await banco.transacao(async (tx) => {
    const [s] = await tx.query("select * from saques_fundador where id=$1 and status in ('PAGO','ENVIADO','EM_CONCILIACAO') for update", [saqueId]);
    if (!s) return;
    await tx.query("update saques_fundador set status='DEVOLVIDO', erro=$2, atualizado_em=now() where id=$1", [saqueId, motivo.slice(0, 400)]);
    const devMens = Number(s.valor_mensalidades_centavos);
    const devCom = Number(s.valor_comissoes_centavos);
    if (devMens > 0) {
      await tx.query(
        `insert into receitas_ilook_lancamentos (origem, tipo, conta_origem, valor_centavos, referencia, saque_fundador_id, simulado, observacao)
         values ('MENSALIDADE','DEVOLUCAO_BANCARIA',$1,$2,$3,$4,$5,$6) on conflict (referencia) do nothing`,
        [s.conta_origem, devMens, `saque-fundador-devb-mens:${saqueId}`, saqueId, !!s.simulado, `Devolução bancária conciliada: ${motivo.slice(0, 200)}`],
      );
    }
    if (devCom > 0) {
      await tx.query(
        `insert into receitas_ilook_lancamentos (origem, tipo, conta_origem, valor_centavos, referencia, saque_fundador_id, simulado, observacao)
         values ('COMISSAO','DEVOLUCAO_BANCARIA',$1,$2,$3,$4,$5,$6) on conflict (referencia) do nothing`,
        [s.conta_origem, devCom, `saque-fundador-devb-com:${saqueId}`, saqueId, !!s.simulado, `Devolução bancária conciliada: ${motivo.slice(0, 200)}`],
      );
    }
    await registrarAuditoria(tx, {
      entidade: 'FUNDADOR',
      entidadeId: saqueId,
      atorId,
      acao: 'DEVOLUCAO_BANCARIA_CONCILIADA',
      origem: s.modalidade,
      valorCentavos: Number(s.valor_solicitado_centavos),
      destinoMascarado: s.chave_mascarada,
      provedor: s.provedor,
    });
  });
}

function formatarSaqueFundador(s: any) {
  return {
    id: s.id,
    modalidade: s.modalidade,
    contaOrigem: s.conta_origem,
    valorMensalidadesCentavos: Number(s.valor_mensalidades_centavos),
    valorComissoesCentavos: Number(s.valor_comissoes_centavos),
    valorSolicitadoCentavos: Number(s.valor_solicitado_centavos),
    tarifaTransferenciaCentavos: Number(s.tarifa_transferencia_centavos),
    alocacaoTarifaMensalidadesCentavos: Number(s.alocacao_tarifa_mensalidades_centavos),
    alocacaoTarifaComissoesCentavos: Number(s.alocacao_tarifa_comissoes_centavos),
    debitoTotalCentavos: Number(s.debito_total_centavos),
    valorLiquidoCentavos: Number(s.valor_liquido_centavos),
    titularNome: s.titular_nome,
    chaveMascarada: s.chave_mascarada,
    instituicao: s.instituicao ?? null,
    prazoEstimado: s.prazo_estimado ?? null,
    provedor: s.provedor,
    status: s.status,
    comprovante: s.comprovante ?? null,
    endToEndId: s.end_to_end_id ?? null,
    simulado: !!s.simulado,
    seloSimulacao: s.simulado ? SELO_SIMULACAO : null,
    erro: s.erro ?? null,
    criadoEm: s.criado_em instanceof Date ? s.criado_em.toISOString() : s.criado_em,
    pagoEm: s.pago_em instanceof Date ? s.pago_em.toISOString() : s.pago_em ?? null,
  };
}

// ============================================================================
// 7. SAQUES PARCIAIS E INTEGRAIS DA LOJA (SOMENTE PROPRIETÁRIO — SEÇÃO 4)
// ============================================================================

export async function painelFinanceiroLojaV7(banco: Banco, config: Config, usuarioId: string, filtros: { de?: string; ate?: string } = {}) {
  const loja = await exigirProprietarioLoja(banco, usuarioId);

  // Pedidos em garantia
  const [garantia] = await banco.query(
    `select count(*)::int as qtd,
       coalesce(sum(
         greatest(0, subtotal_centavos - coalesce(desconto_centavos,0))
         - round((greatest(0, subtotal_centavos - coalesce(desconto_centavos,0)) * comissao_bps)::numeric / 10000)::int
         - round((greatest(0, subtotal_centavos - coalesce(desconto_centavos,0)) * coalesce(taxa_pagamento_online_bps,0))::numeric / 10000)::int
         - coalesce(acrescimo_entregador_centavos,0)
         + case when frete_provedor='MELHOR_ENVIO' then taxa_entrega_centavos else 0 end
       ), 0)::bigint as total
     from pedidos
     where loja_id=$1 and pago_em is not null and status not in ('AGUARDANDO_PAGAMENTO','ENTREGUE','CANCELADO','RECUSADO','PAGAMENTO_RECUSADO')`,
    [loja.id],
  );

  // Repasses da loja com saldo ainda não alocado em saques_loja ativos
  const repassesRows = await banco.query(
    `select r.*, p.numero as pedido_numero, p.teste as pedido_teste,
       coalesce((select sum(slr.valor_alocado_centavos) from saques_loja_repasses slr where slr.repasse_id=r.id and slr.ativo), 0)::int as alocado_saque_centavos,
       coalesce((select sum(slr.valor_alocado_centavos) from saques_loja_repasses slr join saques_loja sl on sl.id=slr.saque_loja_id where slr.repasse_id=r.id and slr.ativo and sl.status='PAGO'), 0)::int as pago_via_saque_centavos,
       exists(select 1 from contestacoes_mp c where c.pedido_id=r.pedido_id and c.status in ('ABERTA','LOJA_DESFAVORAVEL')) as contestado,
       exists(select 1 from estornos e where e.pedido_id=r.pedido_id) as estornado
     from repasses r
     join pedidos p on p.id = r.pedido_id
     where r.loja_id=$1
     order by r.criado_em desc limit 200`,
    [loja.id],
  );

  const hojeIso = new Date().toISOString().slice(0, 10);
  let aLiberarCentavos = 0;
  let disponivelCentavos = 0;
  let reservadoCentavos = 0;
  let bloqueadoCentavos = 0;
  let recebidoCentavos = 0;

  for (const r of repassesRows) {
    const valor = Number(r.valor_centavos);
    const alocado = Number(r.alocado_saque_centavos ?? 0);
    const pagoSaque = Number(r.pago_via_saque_centavos ?? 0);
    const livreNoRepasse = Math.max(0, valor - alocado);
    const previsto = (r.previsto_para instanceof Date ? r.previsto_para.toISOString() : String(r.previsto_para)).slice(0, 10);

    if (r.status === 'PAGO') {
      recebidoCentavos += valor;
    } else if (r.status === 'BLOQUEADO' || r.contestado || r.estornado) {
      bloqueadoCentavos += livreNoRepasse;
      recebidoCentavos += pagoSaque;
    } else if (r.status === 'ENVIANDO' || r.status === 'ENVIADO') {
      reservadoCentavos += livreNoRepasse;
      recebidoCentavos += pagoSaque;
    } else if (r.status === 'A_PAGAR' || r.status === 'FALHOU') {
      recebidoCentavos += pagoSaque;
      if (previsto > hojeIso) aLiberarCentavos += livreNoRepasse;
      else disponivelCentavos += livreNoRepasse;
    }
  }

  const [saqLojaAgg] = await banco.query(
    `select coalesce(sum(valor_centavos) filter (where status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO')), 0)::bigint as reservado
       from saques_loja where loja_id=$1`,
    [loja.id],
  );
  reservadoCentavos += Number(saqLojaAgg?.reservado ?? 0);

  const saques = await banco.query(
    `select id, valor_centavos, tarifa_centavos, chave_mascarada, tipo_chave_pix, provedor, status,
            comprovante, end_to_end_id, simulado, erro, criado_em, pago_em
       from saques_loja where loja_id=$1 order by criado_em desc limit 100`,
    [loja.id],
  );

  // Série para gráfico por período (diário)
  const graficoConds = ['r.loja_id = $1'];
  const graficoParams: any[] = [loja.id];
  if (filtros.de) { graficoParams.push(filtros.de); graficoConds.push(`r.criado_em::date >= $${graficoParams.length}::date`); }
  if (filtros.ate) { graficoParams.push(filtros.ate); graficoConds.push(`r.criado_em::date <= $${graficoParams.length}::date`); }
  const serieGrafico = await banco.query(
    `select to_char(r.criado_em, 'YYYY-MM-DD') as dia,
            coalesce(sum(r.valor_centavos), 0)::int as liquido_centavos,
            coalesce(sum(r.comissao_centavos), 0)::int as comissao_centavos,
            count(*)::int as pedidos
       from repasses r
      where ${graficoConds.join(' and ')}
      group by 1 order by 1 asc limit 90`,
    graficoParams,
  );

  const rec = loja.recebimento ? decifrarRecebimento<{ tipo?: string; chave?: string; tipoChave?: string }>(loja.recebimento) : null;
  const chaveMascarada = rec?.tipo === 'PIX' && rec.chave ? mascararChavePix(rec.chave, (rec.tipoChave as any) || identificarChavePix(rec.chave)) : null;

  const motivosIndisponibilidade: string[] = [];
  if (loja.situacao !== 'APROVADA') motivosIndisponibilidade.push('Loja ainda não aprovada.');
  if (!chaveMascarada) motivosIndisponibilidade.push('Cadastre uma chave Pix da titularidade da loja.');
  if (!loja.pix_validado_em) motivosIndisponibilidade.push('A chave Pix aguarda validação de titularidade.');
  if (!config.saquesPixHabilitados) motivosIndisponibilidade.push('Saques Pix reais estão desligados no ambiente atual.');

  return {
    lojaId: loja.id,
    lojaNome: loja.nome_fantasia,
    plano: loja.plano,
    emGarantiaCentavos: Number(garantia?.total ?? 0),
    pedidosEmGarantia: Number(garantia?.qtd ?? 0),
    aLiberarCentavos,
    disponivelCentavos,
    reservadoCentavos,
    bloqueadoCentavos,
    recebidoCentavos,
    chavePix: {
      cadastrada: !!chaveMascarada,
      validada: !!loja.pix_validado_em,
      mascarada: chaveMascarada,
      tipo: rec?.tipoChave ?? null,
    },
    saquesReaisHabilitados: config.saquesPixHabilitados,
    simulacaoDisponivel: config.rotasDev,
    motivosIndisponibilidade,
    graficoPeriodo: serieGrafico.map((g) => ({
      dia: g.dia,
      liquidoCentavos: Number(g.liquido_centavos),
      comissaoCentavos: Number(g.comissao_centavos),
      pedidos: Number(g.pedidos),
    })),
    repasses: repassesRows.map((r) => ({
      id: r.id,
      pedidoId: r.pedido_id,
      pedidoNumero: r.pedido_numero,
      valorCentavos: Number(r.valor_centavos),
      alocadoSaqueCentavos: Number(r.alocado_saque_centavos ?? 0),
      disponivelNoRepasseCentavos: Math.max(0, Number(r.valor_centavos) - Number(r.alocado_saque_centavos ?? 0)),
      comissaoCentavos: Number(r.comissao_centavos),
      taxaPagamentoOnlineCentavos: Number(r.taxa_pagamento_online_centavos ?? 0),
      status: r.status,
      previstoPara: (r.previsto_para instanceof Date ? r.previsto_para.toISOString() : String(r.previsto_para)).slice(0, 10),
      pagoEm: r.pago_em instanceof Date ? r.pago_em.toISOString() : r.pago_em ?? null,
    })),
    saques: saques.map((x) => ({
      id: x.id,
      valorCentavos: Number(x.valor_centavos),
      tarifaCentavos: Number(x.tarifa_centavos),
      chaveMascarada: x.chave_mascarada,
      provedor: x.provedor,
      status: x.status,
      comprovante: x.comprovante ?? null,
      endToEndId: x.end_to_end_id ?? null,
      simulado: !!x.simulado,
      seloSimulacao: x.simulado ? SELO_SIMULACAO : null,
      erro: x.erro ?? null,
      criadoEm: x.criado_em instanceof Date ? x.criado_em.toISOString() : x.criado_em,
      pagoEm: x.pago_em instanceof Date ? x.pago_em.toISOString() : x.pago_em ?? null,
    })),
  };
}

export async function solicitarSaqueLoja(
  ctx: ContextoTesouraria,
  usuarioId: string,
  corpo: { valorCentavos?: unknown; sacarTudo?: unknown; idempotencia?: unknown; simulado?: unknown },
) {
  const lojaBase = await exigirProprietarioLoja(ctx.banco, usuarioId);
  const simulado = corpo.simulado === true;
  const provedor = resolverProvedorParaSaque(ctx, simulado);
  const idempotencia =
    typeof corpo.idempotencia === 'string' && corpo.idempotencia.trim().length >= 8
      ? corpo.idempotencia.trim().slice(0, 100)
      : `saque-loja-${randomUUID()}`;

  const [ja] = await ctx.banco.query('select * from saques_loja where idempotencia=$1', [idempotencia]);
  if (ja) return formatarSaqueLoja(ja);

  const reservado = await ctx.banco.transacao(async (tx) => {
    const [loja] = await tx.query('select * from lojas where id=$1 and dono_id=$2 for update', [lojaBase.id, usuarioId]);
    if (!loja || loja.situacao !== 'APROVADA') throw conflito('Somente lojas aprovadas podem solicitar saque.');
    if (!loja.pix_validado_em) throw conflito('A chave Pix da loja precisa estar validada antes do saque.');
    const rec = decifrarRecebimento<{ tipo?: string; chave?: string; tipoChave?: string }>(loja.recebimento);
    if (!rec || rec.tipo !== 'PIX' || !rec.chave) throw conflito('Cadastre uma chave Pix válida da loja.');
    const docLoja = String(decifrar(loja.documento));
    const tit = validarChavePix(rec.chave).ok ? validarTitularidadeChavePix(rec.chave, docLoja) : { ok: false, erro: 'Chave Pix inválida.' };
    if (!tit.ok) throw conflito(tit.erro ?? 'A chave Pix não corresponde ao CPF/CNPJ titular da loja.');
    const tipoChave = identificarChavePix(rec.chave);
    const chaveMascarada = mascararChavePix(rec.chave, tipoChave);

    // Trava todos os repasses elegíveis da loja em ordem determinística (FIFO)
    const elegiveis = await tx.query(
      `select r.id, r.valor_centavos,
         coalesce((select sum(slr.valor_alocado_centavos) from saques_loja_repasses slr where slr.repasse_id=r.id and slr.ativo), 0)::int as ja_alocado
       from repasses r
       join pedidos p on p.id = r.pedido_id
       where r.loja_id=$1 and r.status in ('A_PAGAR','FALHOU') and r.previsto_para <= current_date
         and p.status='ENTREGUE' and p.pago_em is not null
         and ($2::boolean or not p.teste)
         and not exists (select 1 from contestacoes_mp c where c.pedido_id=p.id and c.status in ('ABERTA','LOJA_DESFAVORAVEL'))
         and not exists (select 1 from estornos e where e.pedido_id=p.id)
       order by r.previsto_para asc, r.criado_em asc, r.id asc
       for update of r`,
      [loja.id, simulado],
    );

    const disponivelTotal = elegiveis.reduce((acc, r) => acc + Math.max(0, Number(r.valor_centavos) - Number(r.ja_alocado)), 0);
    const valorSolicitado = corpo.sacarTudo === true ? disponivelTotal : Number(corpo.valorCentavos ?? 0);
    exigir(Number.isSafeInteger(valorSolicitado) && valorSolicitado > 0, 'Informe um valor válido para saque.');
    if (valorSolicitado > disponivelTotal) {
      throw conflito(`Valor solicitado (${valorSolicitado}c) excede o saldo disponível da loja (${disponivelTotal}c).`);
    }
    if (valorSolicitado < provedor.valorMinimoCentavos) {
      throw conflito(`O valor mínimo para envio neste provedor é ${provedor.valorMinimoCentavos} centavos.`);
    }

    const [snapLoja] = await tx.query('select versao from saldos_origem_provedor where conta_origem=$1', [CONTA_ORIGEM_PADRAO]);
    const saqueId = randomUUID();
    const [saque] = await tx.query(
      `insert into saques_loja
         (id, loja_id, solicitado_por, valor_centavos, tarifa_centavos, chave_pix_cifrada, chave_mascarada,
          tipo_chave_pix, provedor, status, idempotencia, simulado, conciliacao_versao)
       values ($1,$2,$3,$4,0,$5,$6,$7,$8,'ENVIANDO',$9,$10,$11) returning *`,
      [saqueId, loja.id, usuarioId, valorSolicitado, cifrar(rec.chave), chaveMascarada, tipoChave, provedor.nome, idempotencia, simulado, Number(snapLoja?.versao ?? 0)],
    );

    // Aloca exatamente valorSolicitado nos repasses de origem (impede dupla utilização com baixa manual/repasse automático!)
    let restante = valorSolicitado;
    for (const r of elegiveis) {
      if (restante <= 0) break;
      const livre = Math.max(0, Number(r.valor_centavos) - Number(r.ja_alocado));
      if (livre <= 0) continue;
      const alocar = Math.min(livre, restante);
      await tx.query(
        'insert into saques_loja_repasses (saque_loja_id, repasse_id, valor_alocado_centavos, ativo) values ($1,$2,$3,true)',
        [saqueId, r.id, alocar],
      );
      restante -= alocar;
    }

    await registrarAuditoria(tx, {
      entidade: 'LOJA',
      entidadeId: saqueId,
      atorId: usuarioId,
      acao: 'SAQUE_LOJA_RESERVADO',
      valorCentavos: valorSolicitado,
      destinoMascarado: chaveMascarada,
      provedor: provedor.nome,
      detalhe: { lojaId: loja.id, simulado },
    });

    return { saque, chavePixClara: rec.chave };
  });

  const s = reservado.saque;
  try {
    const resp = await provedor.criarTransferenciaPix({
      referenciaInterna: `loja_${s.id}`,
      valorCentavos: Number(s.valor_centavos),
      tipoChave: s.tipo_chave_pix,
      chavePix: reservado.chavePixClara,
      idempotencia: s.idempotencia,
      descricao: 'Saque de vendas iLook',
      mesmaTitularidade: false,
    });

    const comprovante =
      resp.statusInicial === 'PAGO'
        ? (resp.simulado ? `${SELO_SIMULACAO} · ${resp.endToEndId ?? resp.transacaoId}` : (resp.endToEndId ?? `${resp.loteId}/${resp.transacaoId}`))
        : null;

    const [atualizado] = await ctx.banco.query(
      `update saques_loja
          set status=$2, provedor_lote_id=$3, provedor_transacao_id=$4, end_to_end_id=$5, comprovante=$6,
              enviado_em=now(), pago_em=case when $2='PAGO' then now() else pago_em end, tentativas=tentativas+1, atualizado_em=now()
        where id=$1 returning *`,
      [s.id, resp.statusInicial, resp.loteId, resp.transacaoId, resp.endToEndId ?? null, comprovante],
    );
    // Se todos os centavos de um repasse vinculado já foram pagos via saques_loja, marca repasse como PAGO
    if (resp.statusInicial === 'PAGO') {
      await concluirRepassesQuitadosPorSaque(ctx.banco, s.id, comprovante ?? s.id);
    }
    return formatarSaqueLoja(atualizado);
  } catch (erro: any) {
    if (erro?.respostaIncerta) {
      const [conc] = await ctx.banco.query(
        `update saques_loja set status='EM_CONCILIACAO', provedor_lote_id=coalesce($2,provedor_lote_id),
            provedor_transacao_id=coalesce($3,provedor_transacao_id), erro=$4, atualizado_em=now()
          where id=$1 returning *`,
        [s.id, erro.loteId ?? null, erro.transacaoId ?? null, String(erro.message ?? 'Resposta incerta').slice(0, 400)],
      );
      return formatarSaqueLoja(conc);
    }
    await devolverReservaSaqueLoja(ctx.banco, s.id, String(erro?.message ?? erro));
    const [falho] = await ctx.banco.query('select * from saques_loja where id=$1', [s.id]);
    return formatarSaqueLoja(falho);
  }
}

async function concluirRepassesQuitadosPorSaque(banco: Banco, saqueLojaId: string, comprovante: string) {
  await banco.query(
    `update repasses r
        set status='PAGO', pago_em=coalesce(pago_em, now()), comprovante=coalesce(comprovante, $2), atualizado_em=now()
      where r.id in (select repasse_id from saques_loja_repasses where saque_loja_id=$1 and ativo)
        and r.status in ('A_PAGAR','FALHOU')
        and r.valor_centavos <= coalesce((
          select sum(slr.valor_alocado_centavos)
            from saques_loja_repasses slr join saques_loja sl on sl.id = slr.saque_loja_id
           where slr.repasse_id = r.id and slr.ativo and sl.status = 'PAGO'
        ), 0)`,
    [saqueLojaId, comprovante.slice(0, 120)],
  );
}

export async function devolverReservaSaqueLoja(banco: Banco, saqueLojaId: string, motivo: string) {
  await banco.transacao(async (tx) => {
    const [s] = await tx.query(
      "select id from saques_loja where id=$1 and status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO') for update",
      [saqueLojaId],
    );
    if (!s) return;
    await tx.query("update saques_loja set status='FALHOU', erro=$2, atualizado_em=now() where id=$1", [saqueLojaId, motivo.slice(0, 400)]);
    await tx.query('update saques_loja_repasses set ativo=false where saque_loja_id=$1', [saqueLojaId]);
  });
}

function formatarSaqueLoja(x: any) {
  return {
    id: x.id,
    lojaId: x.loja_id,
    valorCentavos: Number(x.valor_centavos),
    tarifaCentavos: Number(x.tarifa_centavos ?? 0),
    chaveMascarada: x.chave_mascarada,
    provedor: x.provedor,
    status: x.status,
    comprovante: x.comprovante ?? null,
    endToEndId: x.end_to_end_id ?? null,
    simulado: !!x.simulado,
    seloSimulacao: x.simulado ? SELO_SIMULACAO : null,
    erro: x.erro ?? null,
    criadoEm: x.criado_em instanceof Date ? x.criado_em.toISOString() : x.criado_em,
    pagoEm: x.pago_em instanceof Date ? x.pago_em.toISOString() : x.pago_em ?? null,
  };
}

// ============================================================================
// 8. SAQUE SIMULADO / PARCIAL-INTEGRAL DO ENTREGADOR (SEÇÃO 4)
// ============================================================================

export async function solicitarSaqueEntregadorSimulado(
  ctx: ContextoTesouraria,
  usuarioId: string,
  corpo: { valorCentavos?: unknown; sacarTudo?: unknown; idempotencia?: unknown },
) {
  if (!ctx.config.rotasDev) throw proibido('Saque simulado permitido apenas em ambiente de desenvolvimento/teste.');
  const provedor = ctx.simulador ?? new ProvedorPixSaidaSimulado();
  const idempotencia =
    typeof corpo.idempotencia === 'string' && corpo.idempotencia.trim().length >= 8
      ? corpo.idempotencia.trim().slice(0, 100)
      : `saque-ent-sim-${randomUUID()}`;

  const [ja] = await ctx.banco.query('select * from saques_entregador where idempotencia=$1', [idempotencia]);
  if (ja) return { id: ja.id, valorCentavos: Number(ja.valor_centavos), status: ja.status, simulado: true, seloSimulacao: SELO_SIMULACAO, comprovante: ja.comprovante };

  const reservado = await ctx.banco.transacao(async (tx) => {
    const [e] = await tx.query('select * from entregadores where usuario_id=$1 for update', [usuarioId]);
    if (!e) throw proibido('Esta conta não é de entregador.');
    if (e.situacao !== 'APROVADO') throw conflito('Só entregadores aprovados podem solicitar saque.');
    if (!e.identidade_verificada_em || !e.chave_pix_validada_em || !e.chave_pix) {
      throw conflito('Identidade e chave Pix precisam estar validadas antes do saque.');
    }
    const [bloqueio] = await tx.query(
      "select c.id from contestacoes_mp c join pedidos p on p.id=c.pedido_id where p.entregador_id=$1 and c.status='ABERTA' limit 1",
      [e.id],
    );
    if (bloqueio) throw conflito('Há uma contestação em análise bloqueando o saque.');
    const [saldo] = await tx.query('select coalesce(sum(valor_centavos),0)::int as disponivel from carteira_entregador_lancamentos where entregador_id=$1', [e.id]);
    const disponivel = Number(saldo?.disponivel ?? 0);
    const valor = corpo.sacarTudo === true ? disponivel : Number(corpo.valorCentavos ?? 0);
    exigir(Number.isSafeInteger(valor) && valor >= 100, 'Informe um valor de pelo menos R$ 1,00.');
    if (valor > disponivel) throw conflito('O valor solicitado é maior que o saldo disponível.');
    const chave = String(decifrar(e.chave_pix));
    const tipo = identificarChavePix(chave);
    const [snapEnt] = await tx.query('select versao from saldos_origem_provedor where conta_origem=$1', [CONTA_ORIGEM_PADRAO]);
    const saqueId = randomUUID();
    const [saque] = await tx.query(
      `insert into saques_entregador
         (id, entregador_id, valor_centavos, chave_pix_cifrada, tipo_chave_pix, status, idempotencia, provedor, simulado, conciliacao_versao)
       values ($1,$2,$3,$4,$5,'ENVIANDO',$6,$7,true,$8) returning *`,
      [saqueId, e.id, valor, cifrar(chave), tipo, idempotencia, provedor.nome, Number(snapEnt?.versao ?? 0)],
    );
    await tx.query(
      `insert into carteira_entregador_lancamentos (entregador_id, tipo, valor_centavos, referencia, saque_id, observacao)
       values ($1,'RESERVA_SAQUE',$2,$3,$4,$5)`,
      [e.id, -valor, `saque-reserva:${saqueId}`, saqueId, `Valor reservado (${SELO_SIMULACAO})`],
    );
    return { saque, chave, tipo, mascarada: mascararChavePix(chave, tipo) };
  });

  const s = reservado.saque;
  try {
    const resp = await provedor.criarTransferenciaPix({
      referenciaInterna: `saque_${s.id}`,
      valorCentavos: Number(s.valor_centavos),
      tipoChave: reservado.tipo as any,
      chavePix: reservado.chave,
      idempotencia: s.idempotencia,
      descricao: 'Saque simulado iLook Entregador',
      mesmaTitularidade: false,
    });
    const comprovante = resp.statusInicial === 'PAGO' ? `${SELO_SIMULACAO} · ${resp.endToEndId ?? resp.transacaoId}` : null;
    const [upd] = await ctx.banco.query(
      `update saques_entregador
          set status=$2, mp_payout_id=$3, mp_transacao_id=$4, end_to_end_id=$5, comprovante=$6,
              enviado_em=now(), pago_em=case when $2='PAGO' then now() else pago_em end, atualizado_em=now()
        where id=$1 returning *`,
      [s.id, resp.statusInicial, resp.loteId, resp.transacaoId, resp.endToEndId ?? null, comprovante],
    );
    return {
      id: upd.id,
      valorCentavos: Number(upd.valor_centavos),
      status: upd.status,
      simulado: true,
      seloSimulacao: SELO_SIMULACAO,
      comprovante: upd.comprovante,
      chaveMascarada: reservado.mascarada,
    };
  } catch (erro: any) {
    if (erro?.respostaIncerta) {
      const [conc] = await ctx.banco.query(
        "update saques_entregador set status='EM_CONCILIACAO', erro=$2, atualizado_em=now() where id=$1 returning *",
        [s.id, String(erro.message ?? 'Resposta incerta').slice(0, 400)],
      );
      return { id: conc.id, valorCentavos: Number(conc.valor_centavos), status: conc.status, simulado: true, seloSimulacao: SELO_SIMULACAO, comprovante: null };
    }
    await ctx.banco.transacao(async (tx) => {
      await tx.query("update saques_entregador set status='FALHOU', erro=$2, atualizado_em=now() where id=$1", [s.id, String(erro?.message ?? erro).slice(0, 400)]);
      await tx.query(
        `insert into carteira_entregador_lancamentos (entregador_id, tipo, valor_centavos, referencia, saque_id, observacao)
         values ($1,'ESTORNO_SAQUE',$2,$3,$4,'Devolução de saque simulado que falhou') on conflict (referencia) do nothing`,
        [s.entregador_id, Number(s.valor_centavos), `saque-estorno:${s.id}`, s.id],
      );
    });
    return { id: s.id, valorCentavos: Number(s.valor_centavos), status: 'FALHOU', simulado: true, seloSimulacao: SELO_SIMULACAO, comprovante: null };
  }
}

// ============================================================================
// 9. BAIXA MANUAL EXTERNA CONCILIADA POR IDENTIFICADOR DE EXTRATO (SEÇÃO 5.3)
// ============================================================================

export async function registrarBaixaManualExterna(
  banco: Banco,
  usuarioId: string,
  corpo: {
    perfil: 'FUNDADOR_MENSALIDADE' | 'FUNDADOR_COMISSAO' | 'LOJA' | 'ENTREGADOR';
    referenciaAlvoId: string;
    valorCentavos: number;
    identificadorExtrato: string;
    comprovante: string;
    contaOrigem?: string;
    observacao?: string;
  },
) {
  await exigirFundadorFinanceiro(banco, usuarioId);
  exigir(Number.isSafeInteger(corpo.valorCentavos) && corpo.valorCentavos > 0, 'Valor da baixa manual inválido.');
  const idExtrato = String(corpo.identificadorExtrato ?? '').trim();
  const comprovante = String(corpo.comprovante ?? '').trim();
  exigir(idExtrato.length >= 6 && idExtrato.length <= 120, 'Informe o identificador único verificável do extrato bancário.');
  exigir(comprovante.length >= 6 && comprovante.length <= 200, 'Informe o comprovante verificável da transferência externa.');

  return banco.transacao(async (tx) => {
    const [dup] = await tx.query('select id from baixas_manuais_externas where identificador_extrato=$1', [idExtrato]);
    if (dup) throw conflito('Este identificador de extrato já foi conciliado anteriormente.');

    const contaOrigem = (corpo.contaOrigem || CONTA_ORIGEM_PADRAO).trim();

    if (corpo.perfil === 'FUNDADOR_MENSALIDADE' || corpo.perfil === 'FUNDADOR_COMISSAO') {
      const origem = corpo.perfil === 'FUNDADOR_MENSALIDADE' ? 'MENSALIDADE' : 'COMISSAO';
      // Impede baixa manual enquanto existir envio pendente!
      const [emCurso] = await tx.query(
        "select id from saques_fundador where conta_origem=$1 and status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO') limit 1",
        [contaOrigem],
      );
      if (emCurso) throw conflito('Existe saque do fundador em andamento ou em conciliação. Aguarde a conclusão antes de registrar baixa manual externa.');

      const [saldo] = await tx.query(
        'select coalesce(sum(valor_centavos),0)::int as saldo from receitas_ilook_lancamentos where origem=$1 and conta_origem=$2',
        [origem, contaOrigem],
      );
      if (corpo.valorCentavos > Number(saldo?.saldo ?? 0)) {
        throw conflito('Valor da baixa manual excede o saldo elegível da origem.');
      }

      await tx.query(
        `insert into receitas_ilook_lancamentos (origem, tipo, conta_origem, valor_centavos, referencia, observacao)
         values ($1,'BAIXA_MANUAL_EXTERNA',$2,$3,$4,$5)`,
        [origem, contaOrigem, -corpo.valorCentavos, `baixa-manual:${idExtrato}`, `Baixa manual externa (${idExtrato}) · ${comprovante}`],
      );
    } else if (corpo.perfil === 'LOJA') {
      const [rep] = await tx.query('select * from repasses where id=$1 for update', [corpo.referenciaAlvoId]);
      if (!rep) throw naoEncontrado('Repasse não encontrado.');
      if (['PAGO', 'ENVIANDO', 'ENVIADO'].includes(rep.status)) {
        throw conflito('Este repasse já foi pago ou possui envio automático em andamento.');
      }
      const [aloc] = await tx.query(
        'select coalesce(sum(valor_alocado_centavos),0)::int as total from saques_loja_repasses where repasse_id=$1 and ativo',
        [rep.id],
      );
      if (Number(aloc?.total ?? 0) > 0) {
        throw conflito('Este repasse possui valor reservado/utilizado em saque Pix da loja.');
      }
      if (corpo.valorCentavos !== Number(rep.valor_centavos)) {
        throw conflito('O valor da baixa manual precisa bater exatamente com o valor do repasse.');
      }
      await tx.query(
        "update repasses set status='PAGO', pago_em=now(), comprovante=$2, atualizado_em=now() where id=$1",
        [rep.id, `EXT:${idExtrato} | ${comprovante}`.slice(0, 120)],
      );
    }

    const [baixa] = await tx.query(
      `insert into baixas_manuais_externas
         (perfil, referencia_alvo_id, valor_centavos, identificador_extrato, comprovante, autorizado_por, observacao)
       values ($1,$2,$3,$4,$5,$6,$7) returning *`,
      [corpo.perfil, corpo.referenciaAlvoId, corpo.valorCentavos, idExtrato, comprovante, usuarioId, corpo.observacao ?? null],
    );
    await registrarAuditoria(tx, {
      entidade: 'BAIXA_MANUAL',
      entidadeId: baixa.id,
      atorId: usuarioId,
      acao: 'BAIXA_MANUAL_CONCILIADA',
      origem: corpo.perfil,
      valorCentavos: corpo.valorCentavos,
      identificadorExterno: idExtrato,
      detalhe: { referenciaAlvoId: corpo.referenciaAlvoId, comprovante },
    });
    return baixa;
  });
}

/** Exporta extrato CSV sem dados bancários completos (apenas chaves mascaradas). */
export function exportarExtratoCsv(extrato: Awaited<ReturnType<typeof resumoReceitasFundador>>['extrato']): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const cabecalho = ['Data', 'Origem', 'Tipo', 'Valor (R$)', 'Bruto (R$)', 'Tarifa (R$)', 'Loja', 'Plano', 'Competencia', 'Fatura', 'Pedido', 'Simulado', 'Observacao'];
  const linhas = extrato.map((e) => [
    e.em,
    e.origem,
    e.tipo,
    (e.valorCentavos / 100).toFixed(2),
    e.brutoCentavos != null ? (e.brutoCentavos / 100).toFixed(2) : '',
    (e.tarifaCentavos / 100).toFixed(2),
    e.lojaNome ?? '',
    e.plano ?? '',
    e.competencia ?? '',
    e.mpFaturaId ?? '',
    e.pedidoNumero ?? '',
    e.simulado ? SELO_SIMULACAO : 'REAL',
    e.observacao ?? '',
  ].map(esc).join(';'));
  return [cabecalho.join(';'), ...linhas].join('\n');
}
