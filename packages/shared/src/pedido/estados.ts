import { falha, ok, type Resultado } from '../validacao/resultado';

/**
 * Os 15 status do pedido. Regra da v1: um pedido tem uma única loja.
 * O dinheiro fica EM GARANTIA de PAGO até ENTREGUE (ou é estornado se o pedido for cancelado/recusado).
 */
export type StatusPedido =
  | 'AGUARDANDO_PAGAMENTO'
  | 'PAGAMENTO_RECUSADO'
  | 'PAGO'
  | 'ACEITO'
  | 'RECUSADO'
  | 'EM_PREPARO'
  | 'PRONTO'
  | 'AGUARDANDO_POSTAGEM'
  | 'EM_TRANSPORTE'
  | 'BUSCANDO_ENTREGADOR'
  | 'ENTREGADOR_A_CAMINHO'
  | 'ENTREGADOR_NA_LOJA'
  | 'EM_ROTA'
  | 'ENTREGADOR_NO_DESTINO'
  | 'ENTREGUE'
  | 'PROBLEMA_NA_ENTREGA'
  | 'CANCELADO';

export type Ator = 'CLIENTE' | 'LOJA' | 'ENTREGADOR' | 'SISTEMA' | 'ADMIN';

type InfoStatus = {
  /** Texto curto para a loja e para o entregador. */
  rotulo: string;
  /** Texto que o cliente vê no acompanhamento. */
  paraCliente: string;
  final: boolean;
};

export const INFO_STATUS: Record<StatusPedido, InfoStatus> = {
  AGUARDANDO_PAGAMENTO: { rotulo: 'Aguardando pagamento', paraCliente: 'Aguardando a confirmação do pagamento', final: false },
  PAGAMENTO_RECUSADO: { rotulo: 'Pagamento recusado', paraCliente: 'O pagamento não foi aprovado', final: true },
  PAGO: { rotulo: 'Novo pedido', paraCliente: 'Pagamento confirmado. Aguardando a loja aceitar', final: false },
  ACEITO: { rotulo: 'Aceito', paraCliente: 'A loja aceitou seu pedido', final: false },
  RECUSADO: { rotulo: 'Recusado pela loja', paraCliente: 'A loja não pôde atender. O valor será devolvido', final: true },
  EM_PREPARO: { rotulo: 'Em separação', paraCliente: 'A loja está separando seu pedido', final: false },
  PRONTO: { rotulo: 'Pronto', paraCliente: 'Pedido pronto. Chamando um entregador', final: false },
  AGUARDANDO_POSTAGEM: { rotulo: 'Aguardando postagem', paraCliente: 'A etiqueta foi comprada. A loja vai postar seu pedido', final: false },
  EM_TRANSPORTE: { rotulo: 'Em transporte', paraCliente: 'A transportadora está com seu pedido', final: false },
  BUSCANDO_ENTREGADOR: { rotulo: 'Buscando entregador', paraCliente: 'Procurando um entregador perto da loja', final: false },
  ENTREGADOR_A_CAMINHO: { rotulo: 'Entregador a caminho da loja', paraCliente: 'Um entregador está indo buscar seu pedido', final: false },
  ENTREGADOR_NA_LOJA: { rotulo: 'Entregador na loja', paraCliente: 'O entregador chegou na loja', final: false },
  EM_ROTA: { rotulo: 'Saiu para entrega', paraCliente: 'Seu pedido saiu para entrega', final: false },
  ENTREGADOR_NO_DESTINO: { rotulo: 'Entregador no local', paraCliente: 'O entregador chegou. Informe o código de entrega', final: false },
  ENTREGUE: { rotulo: 'Entregue', paraCliente: 'Pedido entregue', final: true },
  PROBLEMA_NA_ENTREGA: { rotulo: 'Problema na entrega', paraCliente: 'Tivemos um problema com a entrega. O suporte está cuidando', final: false },
  CANCELADO: { rotulo: 'Cancelado', paraCliente: 'Pedido cancelado', final: true },
};

export type Transicao = {
  de: StatusPedido;
  para: StatusPedido;
  atores: Ator[];
  /** Texto do botão que faz essa mudança. */
  acao: string;
};

export const TRANSICOES: Transicao[] = [
  { de: 'AGUARDANDO_PAGAMENTO', para: 'PAGO', atores: ['SISTEMA'], acao: 'Pagamento confirmado' },
  { de: 'AGUARDANDO_PAGAMENTO', para: 'PAGAMENTO_RECUSADO', atores: ['SISTEMA'], acao: 'Pagamento recusado' },
  { de: 'AGUARDANDO_PAGAMENTO', para: 'CANCELADO', atores: ['CLIENTE', 'SISTEMA'], acao: 'Cancelar pedido' },

  { de: 'PAGO', para: 'ACEITO', atores: ['LOJA'], acao: 'Aceitar pedido' },
  { de: 'PAGO', para: 'RECUSADO', atores: ['LOJA', 'SISTEMA'], acao: 'Recusar pedido' },
  { de: 'PAGO', para: 'CANCELADO', atores: ['CLIENTE'], acao: 'Cancelar pedido' },

  { de: 'ACEITO', para: 'EM_PREPARO', atores: ['LOJA'], acao: 'Começar a separar' },
  { de: 'ACEITO', para: 'CANCELADO', atores: ['LOJA'], acao: 'Cancelar pedido' },
  { de: 'EM_PREPARO', para: 'PRONTO', atores: ['LOJA'], acao: 'Pedido pronto' },
  { de: 'EM_PREPARO', para: 'CANCELADO', atores: ['LOJA'], acao: 'Cancelar pedido' },
  { de: 'PRONTO', para: 'BUSCANDO_ENTREGADOR', atores: ['LOJA', 'SISTEMA'], acao: 'Chamar entregador' },
  { de: 'PRONTO', para: 'AGUARDANDO_POSTAGEM', atores: ['SISTEMA'], acao: 'Etiqueta comprada' },
  { de: 'PRONTO', para: 'ENTREGUE', atores: ['CLIENTE'], acao: 'Confirmar retirada na loja' },
  { de: 'AGUARDANDO_POSTAGEM', para: 'EM_TRANSPORTE', atores: ['SISTEMA'], acao: 'Transportadora recebeu o pacote' },
  { de: 'AGUARDANDO_POSTAGEM', para: 'PROBLEMA_NA_ENTREGA', atores: ['SISTEMA'], acao: 'Problema no envio' },
  { de: 'EM_TRANSPORTE', para: 'ENTREGUE', atores: ['CLIENTE', 'SISTEMA'], acao: 'Confirmar que recebi' },
  { de: 'EM_TRANSPORTE', para: 'PROBLEMA_NA_ENTREGA', atores: ['SISTEMA'], acao: 'Problema no envio' },

  { de: 'BUSCANDO_ENTREGADOR', para: 'ENTREGADOR_A_CAMINHO', atores: ['ENTREGADOR'], acao: 'Aceitar corrida' },
  { de: 'ENTREGADOR_A_CAMINHO', para: 'ENTREGADOR_NA_LOJA', atores: ['ENTREGADOR'], acao: 'Cheguei na coleta' },
  { de: 'ENTREGADOR_A_CAMINHO', para: 'BUSCANDO_ENTREGADOR', atores: ['ENTREGADOR'], acao: 'Desistir da corrida' },
  { de: 'ENTREGADOR_NA_LOJA', para: 'EM_ROTA', atores: ['ENTREGADOR'], acao: 'Confirmar saída' },
  { de: 'EM_ROTA', para: 'ENTREGADOR_NO_DESTINO', atores: ['ENTREGADOR'], acao: 'Cheguei na entrega' },
  { de: 'EM_ROTA', para: 'PROBLEMA_NA_ENTREGA', atores: ['ENTREGADOR'], acao: 'Relatar problema' },
  { de: 'ENTREGADOR_NO_DESTINO', para: 'ENTREGUE', atores: ['ENTREGADOR'], acao: 'Finalizar com o código' },
  { de: 'ENTREGADOR_NO_DESTINO', para: 'PROBLEMA_NA_ENTREGA', atores: ['ENTREGADOR'], acao: 'Cliente não encontrado' },

  { de: 'PROBLEMA_NA_ENTREGA', para: 'EM_ROTA', atores: ['ADMIN'], acao: 'Retomar entrega' },
  { de: 'PROBLEMA_NA_ENTREGA', para: 'ENTREGUE', atores: ['ADMIN'], acao: 'Marcar como entregue' },
];

export function statusFinal(status: StatusPedido): boolean {
  return INFO_STATUS[status].final;
}

/** O admin (suporte) pode cancelar qualquer pedido que ainda não terminou. */
function cancelamentoDoAdmin(de: StatusPedido, para: StatusPedido, ator: Ator): boolean {
  return ator === 'ADMIN' && para === 'CANCELADO' && !statusFinal(de);
}

export function podeMudar(de: StatusPedido, para: StatusPedido, ator: Ator): Resultado {
  if (statusFinal(de)) return falha('Este pedido já foi encerrado.');
  if (cancelamentoDoAdmin(de, para, ator)) return ok();
  if (ator === 'ADMIN' && para === 'ENTREGUE' && ['ENTREGADOR_NO_DESTINO','PROBLEMA_NA_ENTREGA'].includes(de)) return ok();
  const transicao = TRANSICOES.find((t) => t.de === de && t.para === para);
  if (!transicao) return falha(`Não dá para passar de "${INFO_STATUS[de].rotulo}" para "${INFO_STATUS[para].rotulo}".`);
  if (!transicao.atores.includes(ator)) return falha('Você não pode fazer essa mudança neste pedido.');
  return ok();
}

/** Botões que cada pessoa vê para um pedido neste status. */
export function acoesDisponiveis(status: StatusPedido, ator: Ator): Transicao[] {
  const lista = TRANSICOES.filter((t) => t.de === status && t.atores.includes(ator));
  if (ator === 'ADMIN' && !statusFinal(status)) {
    lista.push({ de: status, para: 'CANCELADO', atores: ['ADMIN'], acao: 'Cancelar pedido' });
  }
  return lista;
}

/** Status em que o pagamento já foi confirmado e o dinheiro está retido. */
export const STATUS_COM_DINHEIRO_RETIDO: StatusPedido[] = [
  'PAGO',
  'ACEITO',
  'EM_PREPARO',
  'PRONTO',
  'AGUARDANDO_POSTAGEM',
  'EM_TRANSPORTE',
  'BUSCANDO_ENTREGADOR',
  'ENTREGADOR_A_CAMINHO',
  'ENTREGADOR_NA_LOJA',
  'EM_ROTA',
  'ENTREGADOR_NO_DESTINO',
  'PROBLEMA_NA_ENTREGA',
];

export type EfeitoFinanceiro = 'RETER_EM_GARANTIA' | 'LIBERAR_GARANTIA' | 'ESTORNAR' | null;

/**
 * O que acontece com o dinheiro em cada mudança (o backend executa no gateway):
 * - pagamento confirmado: fica em garantia;
 * - entregue: a garantia é encerrada e o valor vai para a loja e o entregador;
 * - cancelado ou recusado depois de pago: estorno ao cliente.
 */
export function efeitoFinanceiro(de: StatusPedido, para: StatusPedido): EfeitoFinanceiro {
  if (para === 'PAGO') return 'RETER_EM_GARANTIA';
  if (para === 'ENTREGUE') return 'LIBERAR_GARANTIA';
  if ((para === 'CANCELADO' || para === 'RECUSADO') && STATUS_COM_DINHEIRO_RETIDO.includes(de)) return 'ESTORNAR';
  return null;
}

/** Ordem da linha do tempo que o cliente vê. */
export const LINHA_DO_TEMPO: StatusPedido[] = [
  'AGUARDANDO_PAGAMENTO',
  'PAGO',
  'ACEITO',
  'EM_PREPARO',
  'PRONTO',
  'AGUARDANDO_POSTAGEM',
  'EM_TRANSPORTE',
  'BUSCANDO_ENTREGADOR',
  'ENTREGADOR_A_CAMINHO',
  'ENTREGADOR_NA_LOJA',
  'EM_ROTA',
  'ENTREGADOR_NO_DESTINO',
  'ENTREGUE',
];

/** Código de 4 números que o cliente passa ao entregador. Em produção é gerado no backend. */
export function gerarCodigoEntrega(aleatorio: () => number = Math.random): string {
  return Math.floor(aleatorio() * 10000)
    .toString()
    .padStart(4, '0');
}

export function codigoConfere(informado: string, correto: string): boolean {
  return /^\d{4}$/.test(informado ?? '') && informado === correto;
}
