import type { FormEndereco, IdPlano, StatusPedido, TipoChavePix, IdDocumento } from '@ilook/shared';

/** Formatos que a API do Ilook devolve (apps/api/src/servicos/formatos.ts). */

export type Loja = {
  id: string;
  nome: string;
  categoria: string;
  descricao: string;
  bairro: string;
  cidade: string;
  uf?: string;
  municipioIbge?: string | null;
  entregaNaCidade?: boolean | null;
  aberta: boolean;
  abertaAgora?: boolean;
  retiradaHabilitada?: boolean;
  entregaNacionalDisponivel?: boolean;
  entregaPropriaHabilitada?: boolean;
  ufsAtendidas?: string[];
  prazoPreparacaoDias?: number;
  notaMedia?: number;
  totalAvaliacoes?: number;
  taxaEntregaCentavos: number;
  /** Taxa por distância: o valor acima é o mínimo ("a partir de"); o certo sai no checkout. */
  taxaEntregaAPartirDe?: boolean;
  tempoMinutos: [number, number];
  ficticia: boolean;
  /** Caminho na API (ex.: /imagens/…). Use enderecoImagem() para mostrar. */
  logoUrl: string | null;
  capaUrl: string | null;
};

export type Estado = { codigo: string; sigla: string; nome: string; regiao: string };
export type Municipio = { codigo: string; nome: string; uf: string; estado: string; regiao: string };
export type PreferenciaLocalizacao = { municipio: Municipio; modoBusca: 'LOCAL' | 'NACIONAL' };

export type MinhaLoja = Loja & {
  tipoDocumento: 'CPF' | 'CNPJ';
  documento: string;
  razaoSocial: string;
  telefone: string;
  endereco: FormEndereco;
  plano: IdPlano;
  recebimento: { tipo: 'PIX'; chave: string; tipoChave: TipoChavePix } | { tipo: 'CONTA'; banco: string; agencia: string; conta: string };
  situacao: 'EM_ANALISE' | 'APROVADA' | 'REPROVADA';
  assinaturaStatus: 'PENDENTE' | 'AGUARDANDO_PAGAMENTO' | 'ATIVA' | 'EM_TOLERANCIA' | 'SUSPENSA' | 'CANCELADA';
  assinaturaGraceAte: string | null;
  assinaturaTemRecorrencia?: boolean;
  pixValidado: boolean;
  motivoReprovacao: string | null;
  ativada: boolean;
  retiradaHabilitada?: boolean;
  ufsAtendidas?: string[];
  prazoPreparacaoDias?: number;
  horarios?: Record<string,{abre?:string;fecha?:string;fechado?:boolean}>;
  membro?: boolean;
  permissao?: 'PEDIDOS'|'PRODUTOS'|'PEDIDOS_E_PRODUTOS';
  acrescimoMaximoEntregadorCentavos?: number;
  frete?: { modo: 'FIXA' | 'DISTANCIA'; taxaFixaCentavos: number; baseCentavos: number; kmIncluidos: number; porKmCentavos: number; raioKm: number };
  localizacaoDefinida?: boolean;
  /** Só vem em GET/PATCH /minha-loja: o servidor consegue medir distâncias (serviço de mapas ligado). */
  mapasLigados?: boolean;
};

/** Quanto fica a entrega num endereço (POST /lojas/:id/frete). */
export type Frete = { modo: 'FIXA' | 'DISTANCIA'; taxaCentavos: number; distanciaMetros: number | null; estimada: boolean };

export type OpcaoFreteNacional = {
  id: string;
  servicoId: string;
  transportadoraId: string;
  transportadora: string;
  modalidade: string;
  precoCentavos: number;
  prazoDias: number;
  pacotes: unknown[];
};
export type CotacaoFreteNacional = { cotacaoId: string; expiraEm: string; opcoes: OpcaoFreteNacional[] };

/** Onde está o entregador (GET /pedidos/:id/rastreio). */
export type Rastreio = {
  status: StatusPedido;
  entregador: { nome: string; veiculo: 'BICICLETA' | 'MOTO' | 'CARRO' } | null;
  posicao: { lat: number; lng: number; em: string } | null;
  tipo?: 'NACIONAL';
  envio?: { status:string; codigoRastreio:string|null; urlRastreio:string|null; transportadora:string|null; modalidade:string|null; previsaoEntrega:string|null; ultimaAtualizacao:string|null;
    eventos:{status:string;descricao:string;local:string|null;em:string|null}[] } | null;
};

export type Produto = {
  id: string;
  lojaId: string;
  nome: string;
  descricao: string;
  precoCentavos: number;
  disponivel: boolean;
  variacoes: string[];
  fotoUrl: string | null;
  /** Só nos produtos da própria loja: código interno (SKU, referência). */
  codigo?: string;
  estoqueControlado?: boolean;
  estoque?: number | null;
  estoqueVariacoes?: Record<string, number>;
  pesoGramas?: number | null;
  alturaCm?: number | null;
  larguraCm?: number | null;
  comprimentoCm?: number | null;
};

export type ItemCarrinho = {
  videoId?: string;
  produto: Produto;
  quantidade: number;
  variacao?: string;
  observacao?: string;
};

export type ItemPedido = {
  produtoId: string;
  nome: string;
  precoCentavos: number;
  quantidade: number;
  variacao: string | null;
  observacao: string | null;
  /** Imagem da peça no momento da compra, quando a loja cadastrou uma. */
  fotoUrl?: string | null;
};

export type FormaPagamento = 'PIX' | 'CARTAO';

type PedidoBase = {
  id: string;
  numero: number;
  lojaId: string;
  lojaNome: string;
  teste: boolean;
  status: StatusPedido;
  itens: ItemPedido[];
  subtotalCentavos: number;
  taxaEntregaCentavos: number;
  descontoCentavos?: number;
  tipoEntrega?: 'ENTREGA' | 'RETIRADA';
  frete?: {
    id: string;
    servicoId: string;
    transportadoraId: string;
    transportadora: string;
    modalidade: string;
    provedor?: string | null;
    prazoDias: number;
    prazoPreparacaoDias: number;
    pacotes: unknown[];
  } | null;
  totalCentavos: number;
  endereco: FormEndereco;
  pagamentoForma: FormaPagamento | null;
  historico: { status: StatusPedido; em: string }[];
  criadoEm: string;
  distanciaMetros?: number | null;
  pagoEm?: string | null;
  entregueEm?: string | null;
};

export type Pedido = PedidoBase & {
  codigoEntrega: string;
  pagamento: {
    forma: FormaPagamento;
    pixCopiaECola: string | null;
    pixQrBase64: string | null;
    /** Página do Pix no Mercado Pago (QR Code e copia e cola). Útil quando a imagem do QR não vem. */
    pixLink: string | null;
    checkoutUrl: string | null;
    expiraEm: string | null;
  };
};

export type PedidoDaLoja = PedidoBase & { clienteNome: string; codigoRetirada?: string | null; envio?: { status:string;valorCentavos:number|null;etiquetaUrl:string|null;codigoRastreio:string|null;urlRastreio:string|null;transportadora:string|null;modalidade:string|null;previsaoEntrega:string|null } | null };

export type Usuario = {
  id: string;
  nome: string;
  email: string;
  celular: string;
  cpf: string;
  admin: boolean;
  loja: { id: string; nomeFantasia: string; situacao: MinhaLoja['situacao']; ativada: boolean; aberta: boolean; membro?: boolean; permissao?: 'PEDIDOS'|'PRODUTOS'|'PEDIDOS_E_PRODUTOS' } | null;
  entregador?: { id: string; situacao: 'EM_ANALISE' | 'APROVADO' | 'REPROVADO' | 'BLOQUEADO'; disponivel: boolean; veiculo: 'BICICLETA'|'MOTO'|'CARRO' } | null;
  /** Termos ou política com versão nova ainda não aceita: o app pede o aceite antes de continuar. */
  aceitesPendentes?: IdDocumento[];
};

export type Financeiro = {
  plano: IdPlano;
  emGarantiaCentavos: number;
  pedidosEmGarantia: number;
  aReceberCentavos: number;
  recebidoCentavos: number;
  repasses: {
    id: string;
    pedidoNumero: number;
    valorCentavos: number;
    comissaoCentavos: number;
    confirmacao?: 'PAYOUTS' | 'MANUAL' | null;
    transacaoPix?: string | null;
    status: 'A_PAGAR' | 'ENVIANDO' | 'ENVIADO' | 'PAGO' | 'BLOQUEADO' | 'FALHOU' | 'CANCELADO';
    taxaPagamentoOnlineCentavos: number;
    previstoPara: string;
    pagoEm: string | null;
  }[];
};

export type RepasseAdmin = {
  id: string;
  valor_centavos: number;
  status: 'A_PAGAR' | 'ENVIANDO' | 'ENVIADO' | 'PAGO' | 'BLOQUEADO' | 'FALHOU' | 'CANCELADO';
  erro: string | null;
  taxa_pagamento_online_centavos: number;
  previsto_para: string;
  numero: number;
  nome_fantasia: string;
  documento: string;
  recebimento: MinhaLoja['recebimento'];
};

export type ContestacaoAdmin = {
  mp_caso_id: string;
  mp_pagamento_id: string;
  valor_centavos: number | null;
  motivo: string | null;
  prazo_resposta: string | null;
  numero: number | null;
  nome_fantasia: string | null;
  repasse_status: string | null;
};

export type EntregaRevisaoAdmin = {
  id:string; numero:number; status:'ENTREGADOR_NO_DESTINO'|'PROBLEMA_NA_ENTREGA'; atualizado_em:string;
  loja_nome:string; entregador_id:string|null; entregador_nome:string|null;
  tentativas_otp:number; ultima_revisao:string|null;
};
export type OperacaoCidadeAdmin = {
  municipioIbge:string; nome:string; uf:string; ativo:boolean; centro:{lat:number;lng:number}|null;
  raioCoberturaKm:number; modalidades:('BICICLETA'|'MOTO'|'CARRO')[]; maxEntregadores:number;
  maxPedidosAbertos:number; fusoHorario:string; horarios:Record<string,{abre:string;fecha:string;fechado?:boolean}>;
  revisaoJuridicaExterna:boolean; responsavelRevisao:string|null; referenciaRevisao:string|null;
  atualizadoEm:string; atualizadoPor:string|null;
};

// ---------------------------------------------------------------- Entregador

export type EntregadorEu = {
  localizacaoConsentida?: boolean;
  id: string;
  situacao: 'EM_ANALISE' | 'APROVADO' | 'REPROVADO' | 'BLOQUEADO';
  motivo: string | null;
  veiculo: 'BICICLETA' | 'MOTO' | 'CARRO';
  disponivel: boolean;
  temPosicao: boolean;
  corridaAtualId: string | null;
};

export type OfertaCorrida = {
  pedidoId: string;
  numero: number;
  loja: { nome: string; bairro: string; cidade: string };
  destino: { bairro: string; cidade: string };
  valorCentavos: number;
  acrescimoCentavos: number;
  distanciaColetaMetros: number | null;
  rodada: number;
  itens: number;
};

export type Corrida = {
  pedidoId: string;
  numero: number;
  status: StatusPedido;
  valorCentavos: number;
  loja: { nome: string; telefone: string; endereco: Partial<FormEndereco>; lat: number | null; lng: number | null };
  itens: { nome: string; quantidade: number; variacao: string | null }[];
  /** Antes da retirada: só bairro e cidade. Depois: endereço completo e o primeiro nome do cliente. */
  destino: Partial<FormEndereco> & { clienteNome?: string };
  posicao: {lat:number;lng:number;em:string}|null;
};
export type RotaCorrida = {status:StatusPedido;etapa:'RETIRADA'|'ENTREGA';veiculo:'BICICLETA'|'MOTO'|'CARRO';origem:{lat:number;lng:number}|null;destino:{lat:number;lng:number}|null;rota:{metros:number;segundos:number;polyline:string}|null};

export type GanhosEntregador = {
  aReceberCentavos: number;
  recebidoCentavos: number;
  entregas: { numero: number; valorCentavos: number; status: string; previstoPara: string | null; pagoEm: string | null }[];
};

export type EntregadorAdmin = {
  id: string;
  nome: string;
  email: string;
  celular: string;
  cpf: string;
  situacao: EntregadorEu['situacao'];
  veiculo: EntregadorEu['veiculo'];
  placa: string | null;
  cnh: string | null;
  categoriaCnh: string | null;
  primeiraHabilitacao: string | null;
  chavePix: string;
  documentos: { tipo: string; situacao: 'EM_ANALISE'|'APROVADO'|'CORRECAO'; motivo: string|null }[];
};

export type SaqueEntregadorAdmin = {
  id:string; entregador:string; valorCentavos:number; status:string; erro:string|null;
  criadoEm:string; enviadoEm:string|null; pagoEm:string|null;
};
