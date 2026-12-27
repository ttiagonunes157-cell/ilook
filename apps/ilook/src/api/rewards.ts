import { chamar } from './index';
import { formatarReais } from '@ilook/shared';

export const TIPOS = {
  COMPRA: 'Compra concluída', PRIMEIRA: 'Primeira compra', INDICACAO: 'Indicação válida',
  PROMOCAO: 'Promoção', PARCEIRA: 'Loja participante', META: 'Meta de compras',
};
export type TipoCampanha = keyof typeof TIPOS;
export type Nivel = { ordem: number; nome: string; minimo: number; multiplicador_bps: number };
export type Beneficio = {
  codigo: string; tipo: 'FIXO' | 'PERCENTUAL'; valor: number; loja: string;
  loja_id: string; minimo_centavos: number; termina_em: string | null; rewards_nivel: number;
};
type Movimento = {
  id: string; valor: number; motivo: string; criado_em: string; origem: TipoCampanha; tipo: string; status: string;
  libera_em: string; expira_em: string;
};
type Campanha = {
  id: string; nome: string; tipo: TipoCampanha; pontos: number; minimo_centavos: number;
  meta: number; dias_liberacao: number; dias_validade: number; loja: string | null; limite_cliente: number;
  limite_total: number; termina_em: string | null; ativa: boolean;
};
export type Rewards = {
  disponivel: number; pendente: number; proxima: string | null; nivel: Nivel; niveis: Nivel[];
  codigo: string; podeIndicar: boolean; lojas: { id: string; nome: string }[]; beneficios: Beneficio[];
  movimentos: Movimento[]; campanhas: Campanha[];
};
export type Painel = {
  niveis: Nivel[];
  campanhas: (Campanha & { usos: number })[];
  lojas: { id: string; nome: string; participante: boolean }[];
  cupons: { id: string; codigo: string; loja: string; tipo: string; valor: number; ativo: boolean; rewards_nivel: number | null; rewards_ativo: boolean }[];
  movimentos: (Omit<Movimento,'libera_em'|'expira_em'> & { cliente_id: string; pedido_id: string; chave: string })[];
  auditoria: { id: string; criado_em: string; acao: string; dados: Record<string,unknown>; usuario_id: string }[];
  resultados: { contas: number; pontos: string; descontos: string; usos: number };
};
export type Recurso = 'niveis' | 'lojas' | 'campanhas' | 'beneficios';
export const meusRewards = () => chamar<Rewards>('GET', '/rewards');
export const beneficiosLoja = (lojaId: string) => chamar<Beneficio[]>('GET', '/rewards/beneficios/' + lojaId);
export const enviarConvite = (codigo: string) => chamar('POST', '/rewards/indicacao', { codigo });
export const painelRewards = (loja: string) => chamar<Painel>('GET', '/admin/rewards?loja=' + encodeURIComponent(loja));
export const salvarRewards = (recurso: Recurso, dados: object) => chamar('PUT', '/admin/rewards/' + recurso, dados);
export const desconto = (c: { tipo: string; valor: number }) => c.tipo === 'FIXO' ? formatarReais(c.valor) : c.valor + '%';
export const data = (valor: string) => new Date(valor).toLocaleDateString('pt-BR');
