/**
 * Identidade Sonora Oficial do iLook e iLook Entregador (V5).
 * Tonalidade da marca: Ré Maior (Dmaj9).
 *
 * Recursos:
 * - Preferências persistidas (notificações, vibrações, microinterações, alertas, respeitar modo silencioso);
 * - Anti-sobreposição (encerra efeito anterior antes de iniciar outro) e debounce contra duplicidade;
 * - Vibrações sincronizadas por evento importante;
 * - Suporte a escolha da proposta principal (Provisória: Versão B — Premium).
 */
import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { lerValor, salvarValor } from '../armazenamento';

export type CategoriaSom = 'microinteracao' | 'confirmacao' | 'notificacao' | 'alerta' | 'assinatura';
export type PerfilSom = 'proposta' | 'cliente' | 'lojista' | 'entregador';

export type IdSom =
  | 'proposta_a_divertida_ai_luk'
  | 'proposta_a_divertida_i_luk'
  | 'proposta_b_premium'
  | 'proposta_c_energetica'
  | 'cli_carrinho'
  | 'cli_favorito'
  | 'cli_pagamento_aprovado'
  | 'cli_pedido_confirmado'
  | 'cli_pedido_aceito'
  | 'cli_saiu_entrega'
  | 'cli_entregador_chegando'
  | 'cli_entrega_concluida'
  | 'cli_reserva_confirmada'
  | 'cli_rewards_pontos'
  | 'cli_rewards_nivel'
  | 'loja_novo_pedido'
  | 'loja_lembrete_aceite'
  | 'loja_nova_reserva'
  | 'loja_entregador_coleta'
  | 'loja_venda_concluida'
  | 'loja_estoque_baixo'
  | 'ent_nova_corrida'
  | 'ent_corrida_aceita'
  | 'ent_chegada_loja'
  | 'ent_coleta_confirmada'
  | 'ent_aproximacao_destino'
  | 'ent_entrega_concluida'
  | 'ent_ganhos_carteira';

export type MetaSom = {
  id: IdSom;
  titulo: string;
  descricao: string;
  perfil: PerfilSom;
  categoria: CategoriaSom;
  duracaoMs: number;
  vibracao?: number | number[];
  fonte: number;
};

export const CATALOGO_SONS: Record<IdSom, MetaSom> = {
  // Propostas da assinatura principal
  proposta_a_divertida_ai_luk: {
    id: 'proposta_a_divertida_ai_luk',
    titulo: 'Versão A — Divertida ("Ai-Lúk!")',
    descricao: 'Marimba alegre + guia vocal feminino (pronúncia Ai-Lúk)',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2050,
    vibracao: [0, 80, 60, 120],
    fonte: require('../../assets/sons/proposta_a_divertida_ai_luk.m4a'),
  },
  proposta_a_divertida_i_luk: {
    id: 'proposta_a_divertida_i_luk',
    titulo: 'Versão A — Divertida ("I-Lúk!")',
    descricao: 'Marimba alegre + guia vocal feminino (pronúncia I-Lúk)',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2050,
    vibracao: [0, 80, 60, 120],
    fonte: require('../../assets/sons/proposta_a_divertida_i_luk.m4a'),
  },
  proposta_b_premium: {
    id: 'proposta_b_premium',
    titulo: 'Versão B — Premium (Adotada provisoriamente)',
    descricao: 'Minimalista e elegante em Ré Maior 9 (Rhodes + Marimba + Celesta)',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1950,
    vibracao: [0, 90, 70, 140],
    fonte: require('../../assets/sons/proposta_b_premium.m4a'),
  },
  proposta_c_energetica: {
    id: 'proposta_c_energetica',
    titulo: 'Versão C — Energética',
    descricao: 'Groove moderno, pluck percussivo e personalidade fashion',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1950,
    vibracao: [0, 70, 50, 70, 50, 130],
    fonte: require('../../assets/sons/proposta_c_energetica.m4a'),
  },

  // Cliente (11 eventos)
  cli_carrinho: {
    id: 'cli_carrinho',
    titulo: 'Produto adicionado ao carrinho',
    descricao: 'Microinteração leve e quente em 2 notas ascendentes',
    perfil: 'cliente',
    categoria: 'microinteracao',
    duracaoMs: 280,
    vibracao: 18,
    fonte: require('../../assets/sons/cli_carrinho.m4a'),
  },
  cli_favorito: {
    id: 'cli_favorito',
    titulo: 'Produto adicionado aos favoritos',
    descricao: 'Microinteração cintilante em celesta',
    perfil: 'cliente',
    categoria: 'microinteracao',
    duracaoMs: 320,
    vibracao: 16,
    fonte: require('../../assets/sons/cli_favorito.m4a'),
  },
  cli_pagamento_aprovado: {
    id: 'cli_pagamento_aprovado',
    titulo: 'Pagamento aprovado',
    descricao: 'Confirmação cristalina em acorde Dmaj9',
    perfil: 'cliente',
    categoria: 'confirmacao',
    duracaoMs: 1000,
    vibracao: [0, 45, 55, 70],
    fonte: require('../../assets/sons/cli_pagamento_aprovado.m4a'),
  },
  cli_pedido_confirmado: {
    id: 'cli_pedido_confirmado',
    titulo: 'Pedido confirmado',
    descricao: 'Motivo DNA iLook em marimba e brilho suave',
    perfil: 'cliente',
    categoria: 'notificacao',
    duracaoMs: 900,
    vibracao: [0, 40, 50, 60],
    fonte: require('../../assets/sons/cli_pedido_confirmado.m4a'),
  },
  cli_pedido_aceito: {
    id: 'cli_pedido_aceito',
    titulo: 'Pedido aceito pela loja',
    descricao: 'Cadência calorosa de boas-vindas',
    perfil: 'cliente',
    categoria: 'notificacao',
    duracaoMs: 800,
    vibracao: [0, 35, 45, 50],
    fonte: require('../../assets/sons/cli_pedido_aceito.m4a'),
  },
  cli_saiu_entrega: {
    id: 'cli_saiu_entrega',
    titulo: 'Pedido saiu para entrega',
    descricao: 'Movimento rítmico ascendente indicando saída',
    perfil: 'cliente',
    categoria: 'notificacao',
    duracaoMs: 920,
    vibracao: [0, 40, 60, 40],
    fonte: require('../../assets/sons/cli_saiu_entrega.m4a'),
  },
  cli_entregador_chegando: {
    id: 'cli_entregador_chegando',
    titulo: 'Entregador chegando',
    descricao: 'Duplo toque caloroso para atenção imediata',
    perfil: 'cliente',
    categoria: 'alerta',
    duracaoMs: 1100,
    vibracao: [0, 120, 90, 160],
    fonte: require('../../assets/sons/cli_entregador_chegando.m4a'),
  },
  cli_entrega_concluida: {
    id: 'cli_entrega_concluida',
    titulo: 'Entrega concluída',
    descricao: 'Acorde pleno celebrativo Dmaj9',
    perfil: 'cliente',
    categoria: 'confirmacao',
    duracaoMs: 1280,
    vibracao: [0, 50, 60, 90],
    fonte: require('../../assets/sons/cli_entrega_concluida.m4a'),
  },
  cli_reserva_confirmada: {
    id: 'cli_reserva_confirmada',
    titulo: 'Reserva confirmada',
    descricao: 'Timbre boutique de piano elétrico + cristal',
    perfil: 'cliente',
    categoria: 'confirmacao',
    duracaoMs: 840,
    vibracao: [0, 35, 50, 55],
    fonte: require('../../assets/sons/cli_reserva_confirmada.m4a'),
  },
  cli_rewards_pontos: {
    id: 'cli_rewards_pontos',
    titulo: 'Pontos recebidos no iLook Rewards',
    descricao: 'Arpejo cintilante ascendente',
    perfil: 'cliente',
    categoria: 'confirmacao',
    duracaoMs: 780,
    vibracao: [0, 30, 40, 40],
    fonte: require('../../assets/sons/cli_rewards_pontos.m4a'),
  },
  cli_rewards_nivel: {
    id: 'cli_rewards_nivel',
    titulo: 'Novo nível desbloqueado',
    descricao: 'Fanfarra elegante de 5 notas em celesta e pad',
    perfil: 'cliente',
    categoria: 'confirmacao',
    duracaoMs: 1480,
    vibracao: [0, 60, 50, 60, 50, 120],
    fonte: require('../../assets/sons/cli_rewards_nivel.m4a'),
  },

  // Painel do lojista (6 eventos)
  loja_novo_pedido: {
    id: 'loja_novo_pedido',
    titulo: 'Novo pedido recebido (assinatura principal)',
    descricao: 'Assinatura principal iLook com reforço de clareza para loja',
    perfil: 'lojista',
    categoria: 'alerta',
    duracaoMs: 1950,
    vibracao: [0, 260, 120, 260],
    fonte: require('../../assets/sons/loja_novo_pedido.m4a'),
  },
  loja_lembrete_aceite: {
    id: 'loja_lembrete_aceite',
    titulo: 'Lembrete de pedido aguardando aceite',
    descricao: 'Dois pulsos firmes e educados (SLA 2 min)',
    perfil: 'lojista',
    categoria: 'alerta',
    duracaoMs: 1180,
    vibracao: [0, 180, 100, 180],
    fonte: require('../../assets/sons/loja_lembrete_aceite.m4a'),
  },
  loja_nova_reserva: {
    id: 'loja_nova_reserva',
    titulo: 'Nova reserva',
    descricao: 'Sino refinado de boutique',
    perfil: 'lojista',
    categoria: 'notificacao',
    duracaoMs: 960,
    vibracao: [0, 80, 70, 100],
    fonte: require('../../assets/sons/loja_nova_reserva.m4a'),
  },
  loja_entregador_coleta: {
    id: 'loja_entregador_coleta',
    titulo: 'Entregador chegando para coleta',
    descricao: 'Toque rítmico duplo de balcão',
    perfil: 'lojista',
    categoria: 'alerta',
    duracaoMs: 1060,
    vibracao: [0, 140, 80, 140],
    fonte: require('../../assets/sons/loja_entregador_coleta.m4a'),
  },
  loja_venda_concluida: {
    id: 'loja_venda_concluida',
    titulo: 'Venda concluída',
    descricao: 'Acorde luminoso de caixa moderno',
    perfil: 'lojista',
    categoria: 'confirmacao',
    duracaoMs: 960,
    vibracao: [0, 40, 50, 70],
    fonte: require('../../assets/sons/loja_venda_concluida.m4a'),
  },
  loja_estoque_baixo: {
    id: 'loja_estoque_baixo',
    titulo: 'Alerta de estoque baixo',
    descricao: 'Duas notas descendentes suaves de atenção',
    perfil: 'lojista',
    categoria: 'notificacao',
    duracaoMs: 700,
    vibracao: [0, 70, 70, 70],
    fonte: require('../../assets/sons/loja_estoque_baixo.m4a'),
  },

  // iLook Entregador (7 eventos)
  ent_nova_corrida: {
    id: 'ent_nova_corrida',
    titulo: 'Nova corrida disponível',
    descricao: 'Toque exclusivo em D Major projetado para se destacar no trânsito',
    perfil: 'entregador',
    categoria: 'alerta',
    duracaoMs: 2180,
    vibracao: [0, 320, 110, 320, 110, 220],
    fonte: require('../../assets/sons/ent_nova_corrida.m4a'),
  },
  ent_corrida_aceita: {
    id: 'ent_corrida_aceita',
    titulo: 'Corrida aceita',
    descricao: 'Confirmação rápida e firme',
    perfil: 'entregador',
    categoria: 'confirmacao',
    duracaoMs: 640,
    vibracao: [0, 45, 45, 65],
    fonte: require('../../assets/sons/ent_corrida_aceita.m4a'),
  },
  ent_chegada_loja: {
    id: 'ent_chegada_loja',
    titulo: 'Chegada à loja',
    descricao: 'Toque limpo de checkpoint',
    perfil: 'entregador',
    categoria: 'confirmacao',
    duracaoMs: 560,
    vibracao: 35,
    fonte: require('../../assets/sons/ent_chegada_loja.m4a'),
  },
  ent_coleta_confirmada: {
    id: 'ent_coleta_confirmada',
    titulo: 'Coleta confirmada',
    descricao: 'Impulso ascendente de saída para entrega',
    perfil: 'entregador',
    categoria: 'confirmacao',
    duracaoMs: 740,
    vibracao: [0, 40, 40, 70],
    fonte: require('../../assets/sons/ent_coleta_confirmada.m4a'),
  },
  ent_aproximacao_destino: {
    id: 'ent_aproximacao_destino',
    titulo: 'Aproximação do destino',
    descricao: 'Aviso suave de chegada próxima',
    perfil: 'entregador',
    categoria: 'notificacao',
    duracaoMs: 900,
    vibracao: [0, 90, 80, 90],
    fonte: require('../../assets/sons/ent_aproximacao_destino.m4a'),
  },
  ent_entrega_concluida: {
    id: 'ent_entrega_concluida',
    titulo: 'Entrega concluída',
    descricao: 'Resolução vitoriosa e limpa',
    perfil: 'entregador',
    categoria: 'confirmacao',
    duracaoMs: 1180,
    vibracao: [0, 60, 50, 110],
    fonte: require('../../assets/sons/ent_entrega_concluida.m4a'),
  },
  ent_ganhos_carteira: {
    id: 'ent_ganhos_carteira',
    titulo: 'Ganhos adicionados à carteira',
    descricao: 'Brilho quente + acorde positivo de saldo creditado',
    perfil: 'entregador',
    categoria: 'confirmacao',
    duracaoMs: 940,
    vibracao: [0, 40, 50, 80],
    fonte: require('../../assets/sons/ent_ganhos_carteira.m4a'),
  },
};

export type PreferenciasSom = {
  notificacoes: boolean;
  vibracoes: boolean;
  microinteracoes: boolean;
  alertas: boolean;
  respeitarSilencioso: boolean;
};

export const PREFERENCIAS_PADRAO: PreferenciasSom = {
  notificacoes: true,
  vibracoes: true,
  microinteracoes: true,
  alertas: true,
  respeitarSilencioso: true,
};

const CHAVE_PREFS = 'ilook.sons.preferencias.v1';
let cachePrefs: PreferenciasSom | null = null;
let playerAtual: AudioPlayer | null = null;
let ultimoId: IdSom | null = null;
let ultimoEm = 0;

export async function carregarPreferenciasSom(): Promise<PreferenciasSom> {
  if (cachePrefs) return cachePrefs;
  try {
    const bruto = await lerValor(CHAVE_PREFS);
    if (bruto) {
      const parsed = JSON.parse(bruto);
      cachePrefs = { ...PREFERENCIAS_PADRAO, ...parsed };
      return cachePrefs!;
    }
  } catch {
    // fallback seguro
  }
  cachePrefs = { ...PREFERENCIAS_PADRAO };
  return cachePrefs;
}

export async function salvarPreferenciasSom(prox: Partial<PreferenciasSom>): Promise<PreferenciasSom> {
  const atual = await carregarPreferenciasSom();
  const atualizado: PreferenciasSom = { ...atual, ...prox };
  cachePrefs = atualizado;
  await salvarValor(CHAVE_PREFS, JSON.stringify(atualizado)).catch(() => {});
  return atualizado;
}

function permitidoPelaPreferencia(meta: MetaSom, prefs: PreferenciasSom): boolean {
  if (meta.categoria === 'microinteracao') return prefs.microinteracoes;
  if (meta.categoria === 'alerta') return prefs.alertas;
  if (meta.categoria === 'notificacao' || meta.categoria === 'confirmacao') return prefs.notificacoes;
  return true;
}

/** Para qualquer efeito em reprodução imediatamente (evita sobreposição sonora). */
export function pararSomAtual() {
  if (playerAtual) {
    try {
      playerAtual.pause();
      playerAtual.remove();
    } catch {
      // ignora erro de descarte
    }
    playerAtual = null;
  }
}

/**
 * Reproduz um som oficial do iLook com:
 * - debounce contra disparos duplicados;
 * - interrupção do som anterior (zero sobreposição);
 * - respeito às preferências do usuário e ao modo silencioso do sistema operacional;
 * - vibração sincronizada quando habilitada.
 */
export async function tocarSom(id: IdSom, opcoes: { forcar?: boolean } = {}): Promise<boolean> {
  const meta = CATALOGO_SONS[id];
  if (!meta) return false;

  const agora = Date.now();
  if (!opcoes.forcar && ultimoId === id && agora - ultimoEm < 280) {
    return false;
  }
  ultimoId = id;
  ultimoEm = agora;

  const prefs = await carregarPreferenciasSom();
  const somLiberado = opcoes.forcar || permitidoPelaPreferencia(meta, prefs);

  if (prefs.vibracoes && meta.vibracao && Platform.OS !== 'web') {
    try {
      Vibration.vibrate(meta.vibracao);
    } catch {
      // aparelho sem vibrador
    }
  }

  if (!somLiberado) return false;

  try {
    pararSomAtual();
    if (Platform.OS !== 'web') {
      await setAudioModeAsync({
        playsInSilentMode: !prefs.respeitarSilencioso && meta.categoria === 'alerta',
      }).catch(() => {});
    }
    const player = createAudioPlayer(meta.fonte);
    player.volume = meta.categoria === 'microinteracao' ? 0.72 : 1.0;
    playerAtual = player;
    player.play();
    return true;
  } catch {
    return false;
  }
}
