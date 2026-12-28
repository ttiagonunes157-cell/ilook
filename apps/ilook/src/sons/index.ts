/**
 * Identidade Sonora Oficial do iLook e iLook Entregador (V5).
 * Tonalidade da marca: Ré Maior (Dmaj9).
 *
 * Catálogo completo:
 * - 12 propostas de assinatura sonora (Grupos A, B, C + Especiais Editorial, Local e Flash);
 * - 34 eventos sonoros exclusivos (15 Cliente, 9 Lojista, 9 Entregador, 1 Admin);
 * - Assinatura provisória ativa: Proposta 04 — Versão B Premium Instrumental.
 *
 * Recursos:
 * - Preferências persistidas (notificações, vibrações, microinterações, alertas, modo silencioso);
 * - Anti-sobreposição (encerra efeito anterior antes de iniciar outro) e debounce contra duplicidade;
 * - Vibrações sincronizadas nos eventos críticos;
 * - Estúdio sonoro liberado em DEV e builds de homologação (EXPO_PUBLIC_STUDIO_SONS=1),
 *   mantido estritamente desativado em produção.
 */
import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { lerValor, salvarValor } from '../armazenamento';

/** Libera o estúdio sonoro em desenvolvimento local e APKs preview; bloqueado em produção. */
export const ESTUDIO_SONS_ATIVO =
  __DEV__ || process.env.EXPO_PUBLIC_STUDIO_SONS === '1';

export type CategoriaSom = 'microinteracao' | 'confirmacao' | 'notificacao' | 'alerta' | 'assinatura';
export type PerfilSom = 'proposta' | 'cliente' | 'lojista' | 'entregador' | 'admin';

export type IdSom =
  // 12 Propostas da assinatura principal
  | 'prop_01_divertida_ai_luk'
  | 'prop_02_divertida_i_luk'
  | 'prop_03_divertida_instrumental'
  | 'prop_04_premium_instrumental'
  | 'prop_05_premium_ai_luk'
  | 'prop_06_premium_i_luk'
  | 'prop_07_energetica_instrumental'
  | 'prop_08_energetica_ai_luk'
  | 'prop_09_energetica_i_luk'
  | 'prop_10_fashion_minimal'
  | 'prop_11_calor_mineiro'
  | 'prop_12_assinatura_flash'
  // 15 Eventos do Cliente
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
  | 'cli_busca_foto_encontrada'
  | 'cli_cupom_aplicado'
  | 'cli_pagamento_pix_gerado'
  | 'cli_erro_aviso'
  // 9 Eventos do Lojista
  | 'loja_novo_pedido'
  | 'loja_lembrete_aceite'
  | 'loja_nova_reserva'
  | 'loja_entregador_coleta'
  | 'loja_venda_concluida'
  | 'loja_estoque_baixo'
  | 'loja_baixa_balcao'
  | 'loja_pedido_cancelado'
  | 'loja_repasse_recebido'
  // 9 Eventos do Entregador
  | 'ent_nova_corrida'
  | 'ent_corrida_aceita'
  | 'ent_chegada_loja'
  | 'ent_coleta_confirmada'
  | 'ent_aproximacao_destino'
  | 'ent_entrega_concluida'
  | 'ent_ganhos_carteira'
  | 'ent_online_ativado'
  | 'ent_pin_confirmado'
  // 1 Evento Admin / Central de Emergência
  | 'admin_alerta_emergencia';

export type MetaSom = {
  id: IdSom;
  titulo: string;
  descricao: string;
  perfil: PerfilSom;
  categoria: CategoriaSom;
  duracaoMs: number;
  grupo?: string;
  nota?: string;
  avaliacao?: string;
  adotada?: boolean;
  vibracao?: number | number[];
  fonte: number;
};

export const CATALOGO_SONS: Record<IdSom, MetaSom> = {
  // ---------------- 12 PROPOSTAS DA ASSINATURA SONORA ----------------
  prop_01_divertida_ai_luk: {
    id: 'prop_01_divertida_ai_luk',
    grupo: 'A — Divertida',
    titulo: '01 · Divertida ("Ai-Lúk!")',
    descricao: 'Marimba saltitante + voz feminina natural pronunciando "Ai-Lúk!" com ducking musical.',
    nota: '9.3 / 10',
    avaliacao: 'Alta memorização, sorriso natural na voz e clima acolhedor de varejo moderno.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2100,
    vibracao: [0, 80, 60, 120],
    fonte: require('../../assets/sons/prop_01_divertida_ai_luk.m4a'),
  },
  prop_02_divertida_i_luk: {
    id: 'prop_02_divertida_i_luk',
    grupo: 'A — Divertida',
    titulo: '02 · Divertida ("I-Lúk!")',
    descricao: 'Marimba alegre + voz feminina natural pronunciando "I-Lúk!" à brasileira.',
    nota: '9.4 / 10',
    avaliacao: 'Pronúncia super direta e fácil de fixar pelo público brasileiro comum. Leve e humana.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2100,
    vibracao: [0, 80, 60, 120],
    fonte: require('../../assets/sons/prop_02_divertida_i_luk.m4a'),
  },
  prop_03_divertida_instrumental: {
    id: 'prop_03_divertida_instrumental',
    grupo: 'A — Divertida',
    titulo: '03 · Divertida Instrumental',
    descricao: 'Marimba + kalimba alegre sem voz, destacando o salto melódico de 4 notas.',
    nota: '9.0 / 10',
    avaliacao: 'Contagiante, leve e 100% livre de fadiga em repetições frequentes no dia a dia.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1850,
    vibracao: [0, 70, 50, 110],
    fonte: require('../../assets/sons/prop_03_divertida_instrumental.m4a'),
  },
  prop_04_premium_instrumental: {
    id: 'prop_04_premium_instrumental',
    grupo: 'B — Premium ★',
    titulo: '04 · Premium Minimalista (Provisória ativa)',
    descricao: 'Rhodes aveludado + marimba de vidro + celesta em Dmaj9. Elegante, limpa e atemporal.',
    nota: '9.6 / 10 ★',
    avaliacao: 'Vencedora provisória: transmite confiança de moda/boutique e excelente nitidez no celular.',
    adotada: true,
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1950,
    vibracao: [0, 90, 70, 140],
    fonte: require('../../assets/sons/prop_04_premium_instrumental.m4a'),
  },
  prop_05_premium_ai_luk: {
    id: 'prop_05_premium_ai_luk',
    grupo: 'B — Premium',
    titulo: '05 · Premium Boutique ("Ai-Lúk")',
    descricao: 'Cama Dmaj9 sofisticada com voz feminina aveludada pronunciando "Ai-Lúk".',
    nota: '9.2 / 10',
    avaliacao: 'Requinte da versão B com assinatura falada sedosa. Ótima para campanhas e vídeos.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2150,
    vibracao: [0, 90, 70, 140],
    fonte: require('../../assets/sons/prop_05_premium_ai_luk.m4a'),
  },
  prop_06_premium_i_luk: {
    id: 'prop_06_premium_i_luk',
    grupo: 'B — Premium',
    titulo: '06 · Premium Boutique ("I-Lúk")',
    descricao: 'Cama Dmaj9 sofisticada com voz feminina aveludada pronunciando "I-Lúk".',
    nota: '9.3 / 10',
    avaliacao: 'Sofisticada, limpa e natural para o ouvido brasileiro.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2150,
    vibracao: [0, 90, 70, 140],
    fonte: require('../../assets/sons/prop_06_premium_i_luk.m4a'),
  },
  prop_07_energetica_instrumental: {
    id: 'prop_07_energetica_instrumental',
    grupo: 'C — Energética',
    titulo: '07 · Energética Instrumental',
    descricao: 'Groove moderno sincopado, pluck percussivo, sub-bass quente e acorde final brilhante.',
    nota: '9.4 / 10',
    avaliacao: 'Vice-líder: fura barulho de loja e rua com personalidade jovem e urbana.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1950,
    vibracao: [0, 70, 50, 70, 50, 130],
    fonte: require('../../assets/sons/prop_07_energetica_instrumental.m4a'),
  },
  prop_08_energetica_ai_luk: {
    id: 'prop_08_energetica_ai_luk',
    grupo: 'C — Energética',
    titulo: '08 · Energética ("Ai-Lúk!")',
    descricao: 'Groove marcante da versão C + voz natural vibrante "Ai-Lúk!" sobre a virada.',
    nota: '9.2 / 10',
    avaliacao: 'Muita presença para alertas de pedido em lojas movimentadas.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2100,
    vibracao: [0, 70, 50, 70, 50, 130],
    fonte: require('../../assets/sons/prop_08_energetica_ai_luk.m4a'),
  },
  prop_09_energetica_i_luk: {
    id: 'prop_09_energetica_i_luk',
    grupo: 'C — Energética',
    titulo: '09 · Energética ("I-Lúk!")',
    descricao: 'Groove marcante da versão C + voz natural vibrante "I-Lúk!".',
    nota: '9.3 / 10',
    avaliacao: 'Direta, rítmica, humana e fácil de reconhecer à distância.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 2100,
    vibracao: [0, 70, 50, 70, 50, 130],
    fonte: require('../../assets/sons/prop_09_energetica_i_luk.m4a'),
  },
  prop_10_fashion_minimal: {
    id: 'prop_10_fashion_minimal',
    grupo: 'Especial — Editorial',
    titulo: '10 · Fashion Minimal (Passarela)',
    descricao: 'Dedilhado de harpa/nylon cristalino com estalo orgânico sutil em 1,42 s.',
    nota: '9.1 / 10',
    avaliacao: 'Ultra-chic e discreta — remete a marcas autorais de moda.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1420,
    vibracao: [0, 45, 50, 75],
    fonte: require('../../assets/sons/prop_10_fashion_minimal.m4a'),
  },
  prop_11_calor_mineiro: {
    id: 'prop_11_calor_mineiro',
    grupo: 'Especial — Local',
    titulo: '11 · Calor Local (Divinópolis Acústico)',
    descricao: 'Violão nylon acústico (síntese física) + marimba calorosa em Dmaj9.',
    nota: '9.3 / 10',
    avaliacao: 'Única e humana: conecta tecnologia com o acolhimento das lojas locais.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1880,
    vibracao: [0, 65, 60, 100],
    fonte: require('../../assets/sons/prop_11_calor_mineiro.m4a'),
  },
  prop_12_assinatura_flash: {
    id: 'prop_12_assinatura_flash',
    grupo: 'Especial — Curta',
    titulo: '12 · Assinatura Flash (1,12 s)',
    descricao: 'Versão condensada do DNA de 4 notas para notificações rápidas sem cansar.',
    nota: '9.2 / 10',
    avaliacao: 'Perfeita para notificações push frequentes mantendo 100% do DNA melódico.',
    perfil: 'proposta',
    categoria: 'assinatura',
    duracaoMs: 1120,
    vibracao: [0, 50, 45, 80],
    fonte: require('../../assets/sons/prop_12_assinatura_flash.m4a'),
  },

  // ---------------- CLIENTE (15 EVENTOS) ----------------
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
  cli_busca_foto_encontrada: {
    id: 'cli_busca_foto_encontrada',
    titulo: 'Encontre pela Foto — peças encontradas',
    descricao: 'Brilho ágil de descoberta visual',
    perfil: 'cliente',
    categoria: 'confirmacao',
    duracaoMs: 500,
    vibracao: 24,
    fonte: require('../../assets/sons/cli_busca_foto_encontrada.m4a'),
  },
  cli_cupom_aplicado: {
    id: 'cli_cupom_aplicado',
    titulo: 'Cupom de desconto aplicado',
    descricao: 'Estalo sutil + 2 notas felizes de economia',
    perfil: 'cliente',
    categoria: 'microinteracao',
    duracaoMs: 420,
    vibracao: 20,
    fonte: require('../../assets/sons/cli_cupom_aplicado.m4a'),
  },
  cli_pagamento_pix_gerado: {
    id: 'cli_pagamento_pix_gerado',
    titulo: 'QR Code Pix pronto / copiado',
    descricao: 'Pulso cristalino indicando código pronto para pagar',
    perfil: 'cliente',
    categoria: 'microinteracao',
    duracaoMs: 360,
    vibracao: 18,
    fonte: require('../../assets/sons/cli_pagamento_pix_gerado.m4a'),
  },
  cli_erro_aviso: {
    id: 'cli_erro_aviso',
    titulo: 'Aviso suave de validação',
    descricao: 'Dois tons arredondados descendentes sem soar agressivo',
    perfil: 'cliente',
    categoria: 'microinteracao',
    duracaoMs: 340,
    vibracao: 25,
    fonte: require('../../assets/sons/cli_erro_aviso.m4a'),
  },

  // ---------------- PAINEL DO LOJISTA (9 EVENTOS) ----------------
  loja_novo_pedido: {
    id: 'loja_novo_pedido',
    titulo: 'Novo pedido recebido (Assinatura principal)',
    descricao: 'Assinatura Premium B com reforço de presença para loja',
    perfil: 'lojista',
    categoria: 'alerta',
    duracaoMs: 2050,
    vibracao: [0, 260, 120, 260],
    fonte: require('../../assets/sons/loja_novo_pedido.m4a'),
  },
  loja_lembrete_aceite: {
    id: 'loja_lembrete_aceite',
    titulo: 'Lembrete de pedido aguardando aceite (SLA)',
    descricao: 'Dois pulsos firmes e educados (2 min / 5 min)',
    perfil: 'lojista',
    categoria: 'alerta',
    duracaoMs: 1180,
    vibracao: [0, 180, 100, 180],
    fonte: require('../../assets/sons/loja_lembrete_aceite.m4a'),
  },
  loja_nova_reserva: {
    id: 'loja_nova_reserva',
    titulo: 'Nova reserva na loja',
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
  loja_baixa_balcao: {
    id: 'loja_baixa_balcao',
    titulo: 'Baixa rápida no balcão',
    descricao: 'Confirmação seca e ágil para venda física no balcão',
    perfil: 'lojista',
    categoria: 'microinteracao',
    duracaoMs: 300,
    vibracao: 20,
    fonte: require('../../assets/sons/loja_baixa_balcao.m4a'),
  },
  loja_pedido_cancelado: {
    id: 'loja_pedido_cancelado',
    titulo: 'Pedido cancelado ou devolução',
    descricao: 'Cadência descendente informativa sem alarme estridente',
    perfil: 'lojista',
    categoria: 'notificacao',
    duracaoMs: 580,
    vibracao: [0, 60, 60, 60],
    fonte: require('../../assets/sons/loja_pedido_cancelado.m4a'),
  },
  loja_repasse_recebido: {
    id: 'loja_repasse_recebido',
    titulo: 'Repasse financeiro liquidado',
    descricao: 'Acorde caloroso de crédito na conta da loja',
    perfil: 'lojista',
    categoria: 'confirmacao',
    duracaoMs: 940,
    vibracao: [0, 45, 50, 80],
    fonte: require('../../assets/sons/loja_repasse_recebido.m4a'),
  },

  // ---------------- ILOOK ENTREGADOR (9 EVENTOS) ----------------
  ent_nova_corrida: {
    id: 'ent_nova_corrida',
    titulo: 'Nova corrida disponível',
    descricao: 'Toque exclusivo em Ré Maior projetado para se destacar no trânsito',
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
  ent_online_ativado: {
    id: 'ent_online_ativado',
    titulo: 'Modo disponível (online) ativado',
    descricao: 'Pulso ascendente de prontidão para receber corridas',
    perfil: 'entregador',
    categoria: 'microinteracao',
    duracaoMs: 460,
    vibracao: 30,
    fonte: require('../../assets/sons/ent_online_ativado.m4a'),
  },
  ent_pin_confirmado: {
    id: 'ent_pin_confirmado',
    titulo: 'PIN de coleta/entrega validado',
    descricao: 'Duplo clique cristalino de código validado com sucesso',
    perfil: 'entregador',
    categoria: 'microinteracao',
    duracaoMs: 380,
    vibracao: 24,
    fonte: require('../../assets/sons/ent_pin_confirmado.m4a'),
  },

  // ---------------- ADMIN / CENTRAL DE EMERGÊNCIA (1 EVENTO) ----------------
  admin_alerta_emergencia: {
    id: 'admin_alerta_emergencia',
    titulo: 'Alerta na Central de Emergência',
    descricao: 'Pulso duplo sóbrio e nítido para o operador de suporte',
    perfil: 'admin',
    categoria: 'alerta',
    duracaoMs: 1360,
    vibracao: [0, 220, 100, 220],
    fonte: require('../../assets/sons/admin_alerta_emergencia.m4a'),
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
