/**
 * Chamadas à API do Ilook (apps/api).
 * Endereço: variável EXPO_PUBLIC_API_URL. Sem ela, usa http://localhost:3333 (servidor no próprio computador).
 * No celular de verdade, use o IP do computador na rede, ex.: EXPO_PUBLIC_API_URL=http://192.168.0.10:3333
 */
import { aceitesAtuais, type Aceites, type FormCliente, type FormEndereco, type FormEntregador, type FormLoja, type StatusPedido } from '@ilook/shared';
import type {
  Corrida,
  EntregadorAdmin,
  EntregadorEu,
  GanhosEntregador,
  OfertaCorrida,
  Financeiro,
  ContestacaoAdmin,
  EntregaRevisaoAdmin,
  OperacaoCidadeAdmin,
  CotacaoFreteNacional,
  Estado,
  FormaPagamento,
  Frete,
  OpcaoFreteNacional,
  ItemCarrinho,
  Loja,
  MinhaLoja,
  Municipio,
  Pedido,
  PedidoDaLoja,
  PreferenciaLocalizacao,
  Produto,
  Rastreio,
  RotaCorrida,
  RepasseAdmin,
  SaqueEntregadorAdmin,
  Usuario,
} from './tipos';

export const URL_API = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3333').replace(/\/+$/, '');

/** Endereço completo de uma foto que a API devolveu (ex.: /imagens/…). */
export const enderecoImagem = (caminho: string | null | undefined) => (caminho ? `${URL_API}${caminho}` : null);

let tokenAtual: string | null = null;
let aoRevogar: (() => Promise<void>) | undefined;
export function aoPerderSessao(escutar: () => Promise<void>) {
  aoRevogar = escutar;
  return () => { if (aoRevogar === escutar) aoRevogar = undefined; };
}
export const definirToken = (t: string | null) => {
  tokenAtual = t;
};

export class ErroApi extends Error {
  constructor(
    public status: number,
    mensagem: string,
    public campos?: Record<string, string | undefined>,
  ) {
    super(mensagem);
  }
}

export async function chamar<T>(metodo: string, caminho: string, corpo?: unknown, token = tokenAtual): Promise<T> {
  let r: Response;
  const controlador = new AbortController();
  const timeout = setTimeout(() => controlador.abort(), caminho === '/minha-loja/feed' && metodo === 'POST' ? 120_000 : 25_000);
  try {
    r = await fetch(`${URL_API}${caminho}`, {
      method: metodo,
      headers: {
        ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: controlador.signal,
    });
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'AbortError') {
      throw new ErroApi(0, 'O servidor demorou para responder. Confira a conexão e tente de novo.');
    }
    throw new ErroApi(0, 'Sem conexão com o servidor do Ilook. Confira a internet e tente de novo.');
  } finally {
    clearTimeout(timeout);
  }
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => null);
  // Uma resposta atrasada da conta anterior não pode desconectar a próxima.
  if (r.status === 401 && token && token === tokenAtual && caminho !== '/sessoes') {
    tokenAtual = null;
    await aoRevogar?.();
  }
  if (!r.ok) throw new ErroApi(r.status, dados?.erro ?? 'Algo deu errado. Tente de novo.', dados?.campos);
  return dados as T;
}

/** Mensagem de erro para mostrar na tela. */
export const mensagemDeErro = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.');

// ---------------------------------------------------------------- Servidor
export const saude = () => chamar<{ ok: boolean; mercadoPago: 'REAL' | 'FICTICIO'; ambiente: string }>('GET', '/saude');

// ---------------------------------------------------------------- Contas
type Sessao = { token: string; usuario: Usuario };
// O app só deixa enviar depois que a pessoa marca as caixas; então manda o aceite das versões atuais.
export const cadastrarCliente = (form: FormCliente) => chamar<Sessao>('POST', '/contas/cliente', { ...form, aceites: aceitesAtuais('CLIENTE') });
export const cadastrarLojista = (form: FormLoja) =>
  chamar<{ token: string | null; usuario: Usuario }>('POST', '/contas/lojista', { ...form, aceites: aceitesAtuais('LOJISTA'), declaracao: form.aceite });
export const cadastrarEntregador = (form: Partial<FormEntregador>) =>
  chamar<{ token: string | null; usuario: Usuario }>('POST', '/contas/entregador', { ...form, aceites: aceitesAtuais('ENTREGADOR') });
export const aceitarTermos = (aceites: Aceites) => chamar<Usuario>('POST', '/contas/aceites', { aceites });
export const excluirConta = (senha: string) => chamar<void>('POST', '/contas/excluir', { senha });
export const entrar = (email: string, senha: string) => chamar<Sessao>('POST', '/sessoes', { email, senha });
export const sair = () => chamar<void>('DELETE', '/sessoes');
export const sairDeTodos = (senha: string) => chamar<void>('POST', '/sessoes/encerrar-todas', { senha });
export const eu = () => chamar<Usuario>('GET', '/eu');
/** Celular que recebe notificação de pedido novo. */
export const registrarAparelho = (token: string, plataforma: 'android' | 'ios') => chamar<void>('POST', '/aparelhos', { token, plataforma });
export const removerAparelho = (token: string) => chamar<void>('DELETE', '/aparelhos', { token });
export type NotificacaoApp = { id:string; tipo:string; titulo:string; corpo:string; dados:Record<string,unknown>; criadoEm:string; lidaEm:string|null };
export const minhasNotificacoes = () => chamar<NotificacaoApp[]>('GET','/notificacoes');
export const marcarNotificacaoLida = (id:string) => chamar<void>('PATCH',`/notificacoes/${encodeURIComponent(id)}/lida`,{});

// ---------------------------------------------------------------- Vitrine
export const listarLojas = (categoria?: string, filtros: { abertas?: boolean; retirada?: boolean; freteGratis?: boolean; municipioIbge?: string; modoBusca?: 'LOCAL' | 'NACIONAL' } = {}) => {
  const q = new URLSearchParams();
  if (categoria) q.set('categoria', categoria);
  for (const [k,v] of Object.entries(filtros)) if (v === true) q.set(k, 'true');
  if (filtros.municipioIbge) q.set('municipioIbge', filtros.municipioIbge);
  if (filtros.modoBusca) q.set('modoBusca', filtros.modoBusca);
  return chamar<Loja[]>('GET', `/lojas${q.size ? `?${q.toString()}` : ''}`);
};
export const obterLoja = (id: string) => chamar<{ loja: Loja; produtos: Produto[]; avaliacoes: { media:number; quantidade:number; itens:{nota:number;comentario:string;cliente:string;criadoEm:string}[] }; cupons:any[] }>('GET', `/lojas/${id}`);
export const validarCupom = (lojaId:string,codigo:string,subtotalCentavos:number) => chamar<{codigo:string;descontoCentavos:number;tipo:string;valor:number}>('POST',`/lojas/${lojaId}/cupons/validar`,{codigo,subtotalCentavos});
export const obterProduto = (id: string) => chamar<{ produto: Produto; loja: Loja }>('GET', `/produtos/${id}`);
export const buscar = (termo: string, filtros: { municipioIbge?: string; modoBusca?: 'LOCAL' | 'NACIONAL' } = {}) => {
  const q = new URLSearchParams({ q: termo });
  if (filtros.municipioIbge) q.set('municipioIbge', filtros.municipioIbge);
  if (filtros.modoBusca) q.set('modoBusca', filtros.modoBusca);
  return chamar<{ lojas: (Loja & { entregaNaCidade?: boolean | null })[]; produtos: (Produto & { lojaNome: string; lojaMunicipioIbge: string | null; lojaCidade: string; lojaUf: string; entregaNaCidade: boolean | null })[] }>('GET', `/busca?${q}`);
};

export const listarEstados = () => chamar<Estado[]>('GET', '/geografia/estados');
export const buscarMunicipios = (q: string, uf?: string) => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (uf) params.set('uf', uf);
  return chamar<Municipio[]>('GET', `/geografia/municipios?${params}`);
};
export const minhaLocalizacao = () => chamar<PreferenciaLocalizacao | null>('GET', '/localizacao');
export const salvarLocalizacao = (municipioIbge: string, modoBusca: 'LOCAL' | 'NACIONAL') =>
  chamar<PreferenciaLocalizacao>('PUT', '/localizacao', { municipioIbge, modoBusca });

// ---------------------------------------------------------------- Pedidos do cliente
export const criarPedido = (d: { lojaId: string; itens: ItemCarrinho[]; endereco?: FormEndereco; pagamento: FormaPagamento; tipoEntrega?: 'ENTREGA'|'RETIRADA'; cupom?: string; cotacaoFreteId?: string; freteServicoId?: string }) =>
  chamar<Pedido>('POST', '/pedidos', {
    lojaId: d.lojaId,
    pagamento: d.pagamento,
    endereco: d.endereco,
    tipoEntrega: d.tipoEntrega ?? 'ENTREGA',
    cupom: d.cupom,
    cotacaoFreteId: d.cotacaoFreteId,
    freteServicoId: d.freteServicoId,
    itens: d.itens.map((i) => ({ produtoId: i.produto.id, quantidade: i.quantidade, variacao: i.variacao, observacao: i.observacao, videoId: i.videoId })),
  });
/** Quanto fica a entrega neste endereço (mesmo cálculo do pedido; o servidor decide o valor). */
export const cotarFrete = (lojaId: string, endereco: FormEndereco) => chamar<Frete>('POST', `/lojas/${lojaId}/frete`, { endereco });
export const cotarFreteNacional = (lojaId: string, cepDestino: string, ufDestino: string, itens: { produtoId: string; quantidade: number }[]) =>
  chamar<CotacaoFreteNacional>('POST', `/lojas/${lojaId}/cotacoes-frete`, { cepDestino, ufDestino, itens });
/** Onde está o entregador (só depois que ele pega o pedido). */
export const rastreio = (pedidoId: string) => chamar<Rastreio>('GET', `/pedidos/${pedidoId}/rastreio`);
export const renovarCodigoEntrega = (pedidoId: string) => chamar<{codigoEntrega:string;expiraEm:string}>('POST',`/pedidos/${pedidoId}/codigo-entrega/renovar`,{});
export const confirmarEntregaNacional = (pedidoId:string) => chamar<Pedido>('POST',`/pedidos/${pedidoId}/confirmar-entrega-nacional`,{});

export const listarPedidos = () => chamar<Pedido[]>('GET', '/pedidos');
export const obterPedido = (id: string) => chamar<Pedido>('GET', `/pedidos/${id}`);
export const cancelarPedido = (id: string) => chamar<Pedido>('POST', `/pedidos/${id}/cancelar`);
export const confirmarRetirada = (id: string) => chamar<Pedido>('POST', `/pedidos/${id}/confirmar-retirada`, {});
export const repetirPedido = (id: string) => chamar<{lojaId:string;lojaNome:string;itens:{produto:Produto|null;quantidade:number;variacao:string|null;disponivel:boolean}[]}>('GET', `/pedidos/${id}/repetir`);
export const avaliarPedido = (id:string, nota:number, comentario='') => chamar('POST', `/pedidos/${id}/avaliacao`, { nota, comentario });
export const avaliacaoDoPedido = (id:string) => chamar<{nota:number;comentario:string;criadoEm:string}|null>('GET',`/pedidos/${id}/avaliacao`);
export const solicitarPosVenda = (id:string, tipo:'TROCA'|'DEVOLUCAO', motivo:string) => chamar('POST', `/pedidos/${id}/pos-venda`, { tipo, motivo });
export const meusFavoritos = () => chamar<{tipo:'LOJA'|'PRODUTO';id:string;nome:string;disponivel:boolean;precoCentavos:number|null;fotoUrl:string|null;logoUrl:string|null}[]>('GET', '/favoritos');
export const alternarFavorito = (tipo:'LOJA'|'PRODUTO', id:string) => chamar<{favorito:boolean}>('POST', '/favoritos', {tipo,id});
export const enderecosSalvos = () => chamar<{id:string;apelido:string;endereco:FormEndereco;principal:boolean}[]>('GET','/enderecos');
export const salvarEndereco = (apelido:string,endereco:FormEndereco,principal=false,id?:string) => chamar<{id:string;apelido:string;endereco:FormEndereco;principal:boolean}>(id?'PUT':'POST',id?`/enderecos/${id}`:'/enderecos',{apelido,endereco,principal});
export const apagarEndereco = (id:string) => chamar<void>('DELETE',`/enderecos/${id}`);

// ---------------------------------------------------------------- Lojista
export const minhaLoja = () => chamar<MinhaLoja>('GET', '/minha-loja');
export const atualizarMinhaLoja = (d: {
  aberta?: boolean;
  taxaEntregaCentavos?: number;
  tempoMin?: number;
  tempoMax?: number;
  modoTaxa?: 'FIXA' | 'DISTANCIA';
  freteBaseCentavos?: number;
  freteKmIncluidos?: number;
  fretePorKmCentavos?: number;
  raioEntregaKm?: number;
  localizacao?: { lat: number; lng: number };
  acrescimoMaximoEntregadorCentavos?: number;
  retiradaHabilitada?: boolean;
  ufsAtendidas?: string[];
  prazoPreparacaoDias?: number;
  entregaPropriaHabilitada?: boolean;
  horarios?: Record<string,{abre:string;fecha:string;fechado?:boolean}>;
}) =>
  chamar<MinhaLoja>('PATCH', '/minha-loja', d);
export const atualizarChavePix = (chavePix: string) => chamar<MinhaLoja>('PUT', '/minha-loja/recebimento/pix', { chavePix });
export const iniciarConexaoMelhorEnvio = () => chamar<{ url: string }>('GET', '/integracoes/melhor-envio/conectar');
export const estadoLogistica = () => chamar<{ melhorEnvio: { conectado: boolean; expiraEm: string | null; vinculadaEm: string | null }; cepOrigem: string }>('GET', '/minha-loja/logistica');
export const desconectarMelhorEnvio = () => chamar<void>('DELETE', '/minha-loja/logistica/melhor-envio');
export const criarEtiquetaNoCarrinho = (pedidoId:string,dados:{documentoFiscalTipo:'NFE'|'DCE';chaveFiscal:string;inscricaoEstadual?:string}) =>
  chamar<{id:string;status:string;valorCentavos:number;transportadora:string;modalidade:string}>('POST',`/minha-loja/pedidos/${pedidoId}/etiqueta/carrinho`,dados);
export const confirmarCompraEtiqueta = (pedidoId:string) => chamar<{id:string;status:string;valorCentavos:number}>('POST',`/minha-loja/pedidos/${pedidoId}/etiqueta/confirmar`,{});
export const imprimirEtiqueta = (pedidoId:string) => chamar<{url:string}>('POST',`/minha-loja/pedidos/${pedidoId}/etiqueta/imprimir`,{});
export const iniciarAssinatura = () => chamar<{ status: string; checkoutUrl: string | null; mensalidadeCentavos: number }>('POST', '/minha-loja/assinatura', {});
export const cancelarAssinatura = () => chamar<void>('POST', '/minha-loja/assinatura/cancelar', {});
export const meusProdutos = () => chamar<Produto[]>('GET', '/minha-loja/produtos');
type DadosProduto = Omit<Produto, 'id' | 'lojaId' | 'fotoUrl'>;
export const criarProduto = (p: DadosProduto) => chamar<Produto>('POST', '/minha-loja/produtos', p);
export const atualizarProduto = (id: string, p: Partial<DadosProduto>) => chamar<Produto>('PATCH', `/minha-loja/produtos/${id}`, p);
/** Foto em JPEG já reduzida pelo app (src/fotos.ts), em base64. */
export const enviarFotoProduto = (id: string, imagemBase64: string) => chamar<Produto>('PUT', `/minha-loja/produtos/${id}/foto`, { imagemBase64 });
export const removerFotoProduto = (id: string) => chamar<Produto>('DELETE', `/minha-loja/produtos/${id}/foto`);
export const enviarImagemLoja = (qual: 'logo' | 'capa', imagemBase64: string) => chamar<MinhaLoja>('PUT', `/minha-loja/${qual}`, { imagemBase64 });
export const removerImagemLoja = (qual: 'logo' | 'capa') => chamar<MinhaLoja>('DELETE', `/minha-loja/${qual}`);
/** Pedidos pagos esperando a loja aceitar (para o alarme). */
export const pedidosNovos = () => chamar<{ quantidade: number; ultimoNumero: number | null }>('GET', '/minha-loja/novos');
export const removerProduto = (id: string) => chamar<void>('DELETE', `/minha-loja/produtos/${id}`);
export const pedidosDaLoja = () => chamar<PedidoDaLoja[]>('GET', '/minha-loja/pedidos');
export const mudarStatusPedido = (id: string, para: StatusPedido) => chamar<PedidoDaLoja>('POST', `/minha-loja/pedidos/${id}/status`, { para });
export const renovarCodigoRetirada = (id:string) => chamar<{ok:boolean}>('POST',`/minha-loja/pedidos/${id}/codigo-retirada/renovar`,{});
export const criarPedidoTeste = () => chamar<PedidoDaLoja>('POST', '/minha-loja/pedido-teste');
export const financeiro = () => chamar<Financeiro>('GET', '/minha-loja/financeiro');
export const relatorioLoja = (inicio?:string,fim?:string) => chamar<any>('GET', `/minha-loja/relatorios${inicio&&fim?`?inicio=${inicio}&fim=${fim}`:''}`);
export const cuponsDaLoja = () => chamar<any[]>('GET','/minha-loja/cupons');
export const criarCupom = (dados:{codigo:string;tipo:'PERCENTUAL'|'FIXO';valor:number;minimoCentavos:number;limiteUsos?:number|null;limitePorCliente?:number}) => chamar<any>('POST','/minha-loja/cupons',dados);
export const ativarCupom = (id:string,ativo:boolean) => chamar<any>('PATCH',`/minha-loja/cupons/${id}`,{ativo});
export const posVendaDaLoja = () => chamar<any[]>('GET','/minha-loja/pos-venda');
export const responderPosVenda = (id:string,status:'APROVADA'|'REJEITADA'|'CONCLUIDA',resposta='') => chamar<any>('PATCH',`/minha-loja/pos-venda/${id}`,{status,resposta});
export const equipeDaLoja = () => chamar<any[]>('GET','/minha-loja/equipe');
export const adicionarMembroEquipe = (email:string,permissao:'PEDIDOS'|'PRODUTOS'|'PEDIDOS_E_PRODUTOS') => chamar<any>('POST','/minha-loja/equipe',{email,permissao});
export const removerMembroEquipe = (id:string) => chamar<void>('DELETE',`/minha-loja/equipe/${id}`);

// ---------------------------------------------------------------- Administração
export const lojasEmAnalise = () => chamar<MinhaLoja[]>('GET', '/admin/lojas?situacao=EM_ANALISE');
export const lojasPixPendente = () => chamar<MinhaLoja[]>('GET', '/admin/lojas/pix-pendente');
export const validarPixLoja = (id: string) => chamar<MinhaLoja>('POST', `/admin/lojas/${id}/validar-pix`, {});
export const contestacoesAbertas = () => chamar<ContestacaoAdmin[]>('GET', '/admin/contestacoes');
export const entregasParaRevisaoAdmin = () => chamar<EntregaRevisaoAdmin[]>('GET','/admin/entregas-revisao');
export const confirmarEntregaRevisadaAdmin = (id:string,motivo:string) => chamar<{status:'ENTREGUE'}>('POST',`/admin/pedidos/${id}/confirmar-entrega-revisada`,{motivo});
export const operacoesCidadesAdmin = () => chamar<OperacaoCidadeAdmin[]>('GET','/admin/operacoes/cidades');
export const salvarOperacaoCidadeAdmin = (dados:{municipioIbge:string;ativo:boolean;centro:{lat:number;lng:number};raioCoberturaKm:number;modalidades:('BICICLETA'|'MOTO'|'CARRO')[];maxEntregadores:number;maxPedidosAbertos:number;fusoHorario:string;horarios:Record<string,{abre:string;fecha:string;fechado?:boolean}>;revisaoJuridicaExterna:boolean;responsavelRevisao:string;referenciaRevisao?:string}) => chamar<OperacaoCidadeAdmin>('PUT','/admin/operacoes/cidades',dados);
export const resumoAdmin = () => chamar<any>('GET','/admin/resumo');
export const painelFundadorAdmin = (filtros: { de?: string; ate?: string; cidadeIbge?: string; lojaId?: string } = {}) => {
  const q = new URLSearchParams();
  if (filtros.de) q.set('de', filtros.de);
  if (filtros.ate) q.set('ate', filtros.ate);
  if (filtros.cidadeIbge) q.set('cidadeIbge', filtros.cidadeIbge);
  if (filtros.lojaId) q.set('lojaId', filtros.lojaId);
  return chamar<any>('GET', `/admin/fundador${q.size ? `?${q.toString()}` : ''}`);
};
export const centralEmergenciaAdmin = (status?: string) =>
  chamar<any[]>('GET', `/admin/emergencias${status ? `?status=${encodeURIComponent(status)}` : ''}`);
export const assumirAlertaEmergencia = (id: string, versao: number) =>
  chamar<any>('POST', `/admin/emergencias/${id}/assumir`, { versao });
export const resolverAlertaEmergencia = (id: string, motivo: string, versao: number) =>
  chamar<any>('POST', `/admin/emergencias/${id}/resolver`, { motivo, versao });
export const registrarVendaBalcao = (produtoId: string, dados: { variacao?: string | null; quantidade?: number; pausarVariante?: boolean }) =>
  chamar<{ produtoId: string; variacao: string | null; saldoRestante: number; disponivel: boolean; pausadoPorEstoque: boolean }>('POST', `/minha-loja/produtos/${produtoId}/baixa-balcao`, dados);
export const qualidadeMinhaLoja = () => chamar<any>('GET', '/minha-loja/qualidade');
export const verificarVersaoApp = (pacote: 'com.ilook.app' | 'com.ilook.entregador', versionCode: number) =>
  chamar<{ status: 'ATUALIZADO' | 'RECOMENDADA' | 'OBRIGATORIA'; obrigatoria: boolean; urlLoja: string; mensagem: string }>('GET', `/app/versao?pacote=${encodeURIComponent(pacote)}&versionCode=${versionCode}`);
export const decidirLoja = (id: string, aprovar: boolean, motivo?: string) => chamar<MinhaLoja>('POST', `/admin/lojas/${id}/decisao`, { aprovar, motivo });
export const repassesAPagar = () => chamar<RepasseAdmin[]>('GET', '/admin/repasses?status=A_PAGAR');
export const marcarRepassePago = (id: string, comprovante: string) => chamar<void>('POST', `/admin/repasses/${id}/pago`, { comprovante });

// ---------------------------------------------------------------- Entregador
export const meuEntregador = () => chamar<EntregadorEu>('GET', '/entregador/eu');
export const consentirLocalizacaoEntregador = () => chamar<{consentido:boolean;versao:string}>('POST','/entregador/localizacao/consentimento',{aceito:true});
export const revogarLocalizacaoEntregador = () => chamar<{consentido:boolean}>('POST','/entregador/localizacao/consentimento',{aceito:false});
export const ficarDisponivel = (disponivel: boolean) => chamar<EntregadorEu>('PATCH', '/entregador/eu', { disponivel });
export const enviarPosicao = (lat: number, lng: number, simulada = false, precisaoMetros?: number) => chamar<void>('PUT', '/entregador/posicao', { lat, lng, simulada, precisaoMetros });
export const enviarPosicaoEmSegundoPlano = (token: string, lat: number, lng: number, precisaoMetros?: number) =>
  chamar<void>('PUT', '/entregador/posicao', { lat, lng, simulada: false, precisaoMetros }, token);
export const ofertasDeCorrida = () => chamar<OfertaCorrida[]>('GET', '/entregador/ofertas');
export const aceitarCorrida = (pedidoId: string) => chamar<Corrida>('POST', `/entregador/ofertas/${pedidoId}/aceitar`, {});
export const corridaAtual = () => chamar<{ corrida: Corrida | null }>('GET', '/entregador/corrida');
export const rotaDaCorrida = (pedidoId:string) => chamar<RotaCorrida>('GET',`/entregador/corrida/${pedidoId}/rota`);
export const mudarCorrida = (pedidoId: string, para: StatusPedido) => chamar<Corrida | null>('POST', `/entregador/corrida/${pedidoId}/status`, { para });
export const confirmarColeta = (pedidoId: string, codigo: string) => chamar<Corrida>('POST', `/entregador/corrida/${pedidoId}/coleta`, { codigo });
export const finalizarCorrida = (pedidoId: string, codigo: string) => chamar<{ status: 'ENTREGUE' }>('POST', `/entregador/corrida/${pedidoId}/finalizar`, { codigo });
export const meusGanhos = () => chamar<GanhosEntregador>('GET', '/entregador/ganhos');
export const entregadoresEmAnalise = () => chamar<EntregadorAdmin[]>('GET', '/admin/entregadores?situacao=EM_ANALISE');
export const decidirEntregador = (id: string, decisao: 'APROVADO' | 'REPROVADO', motivo?: string) =>
  chamar<unknown>('POST', `/admin/entregadores/${id}/decisao`, { decisao, motivo });
export const documentosEntregador = () => chamar<{ tipo: string; situacao: 'EM_ANALISE'|'APROVADO'|'CORRECAO'; motivo: string|null }[]>('GET','/entregador/documentos');
export const enviarDocumentoEntregador = (tipo: string, mime: 'image/jpeg'|'image/png'|'image/webp', imagemBase64: string) =>
  chamar('POST','/entregador/documentos',{tipo,mime,imagemBase64});
export const documentoEntregadorAdmin = (id:string,tipo:string) => chamar<{tipo:string;mime:string;imagemBase64:string;situacao:string;motivo:string|null}>('GET',`/admin/entregadores/${id}/documentos?tipo=${encodeURIComponent(tipo)}`);
export const decidirDocumentoEntregador = (id:string,tipo:string,decisao:'APROVADO'|'CORRECAO',motivo?:string) =>
  chamar('PATCH',`/admin/entregadores/${id}/documentos/${encodeURIComponent(tipo)}`,{decisao,motivo});
export const carteiraEntregador = (filtros?: { de?: string; ate?: string }) => {
  const q = new URLSearchParams();
  if (filtros?.de) q.set('de', filtros.de);
  if (filtros?.ate) q.set('ate', filtros.ate);
  const qs = q.toString() ? `?${q.toString()}` : '';
  return chamar<{
    saquesHabilitados?: boolean;
    simulacaoDisponivel?: boolean;
    disponivelCentavos: number;
    ganhosAcumuladosCentavos: number;
    pendenteCentavos: number;
    sacadoCentavos: number;
    chavePixCadastrada: boolean;
    chavePixValidada: boolean;
    chavePixMascarada?: string | null;
    lancamentos: { tipo: string; valorCentavos: number; observacao: string | null; pedidoNumero: number | null; saqueStatus: string | null; em: string }[];
    saques: {
      id: string;
      valorCentavos: number;
      status: string;
      provedor?: string;
      comprovante?: string | null;
      endToEndId?: string | null;
      simulado?: boolean;
      seloSimulacao?: string | null;
      erro: string | null;
      criadoEm: string;
      pagoEm: string | null;
    }[];
  }>('GET', `/entregador/carteira${qs}`);
};
export const atualizarChavePixEntregador = (chavePix: string) =>
  chamar<{ chaveMascarada: string; validada: boolean }>('PUT', '/entregador/chave-pix', { chavePix });
export const solicitarSaqueEntregador = (valorCentavos: number) => chamar('POST', '/entregador/saques', { valorCentavos });
export const simularSaqueEntregador = (corpo: { valorCentavos?: number; sacarTudo?: boolean; idempotencia?: string }) =>
  chamar<{ id: string; valorCentavos: number; status: string; simulado: boolean; seloSimulacao: string; comprovante: string | null }>(
    'POST',
    '/entregador/saques/simular',
    corpo,
  );
export const saquesEntregadoresAdmin = () => chamar<SaqueEntregadorAdmin[]>('GET', '/admin/saques-entregadores');

// Missão V7: Financeiro do Lojista e Tesouraria do Fundador
export const financeiroLojaV7 = (filtros?: { de?: string; ate?: string }) => {
  const q = new URLSearchParams();
  if (filtros?.de) q.set('de', filtros.de);
  if (filtros?.ate) q.set('ate', filtros.ate);
  const qs = q.toString() ? `?${q.toString()}` : '';
  return chamar<any>('GET', `/minha-loja/financeiro-v7${qs}`);
};
export const atualizarChavePixLoja = (chavePix: string) => chamar<any>('PUT', '/minha-loja/recebimento/pix', { chavePix });
export const solicitarSaqueLoja = (corpo: { valorCentavos?: number; sacarTudo?: boolean; simulado?: boolean; idempotencia?: string }) =>
  chamar<any>('POST', '/minha-loja/saques', corpo);
export const receitasFundadorAdmin = (filtros?: Record<string, string>) => {
  const q = new URLSearchParams(Object.entries(filtros ?? {}).filter(([, v]) => !!v));
  const qs = q.toString() ? `?${q.toString()}` : '';
  return chamar<any>('GET', `/admin/fundador/receitas${qs}`);
};
export const previaSaqueFundadorAdmin = (corpo: {
  modalidade: 'MENSALIDADE' | 'COMISSAO' | 'CONJUNTO';
  valorMensalidadesCentavos?: number;
  valorComissoesCentavos?: number;
  sacarTudo?: boolean;
  simulado?: boolean;
}) => chamar<any>('POST', '/admin/fundador/saques/previa', corpo);
export const confirmarSaqueFundadorAdmin = (corpo: {
  confirmacaoId: string;
  senha: string;
  simulado?: boolean;
  idempotencia?: string;
}) => chamar<any>('POST', '/admin/fundador/saques/confirmar', corpo);
export const conciliarSaqueFundadorAdmin = (id: string) => chamar<any>('POST', `/admin/fundador/saques/${id}/conciliar`, {});

// ---------------------------------------------------------------- Só desenvolvimento (servidor com Mercado Pago fictício)
export const pagarDeTeste = (pedidoId: string) => chamar<unknown>('POST', `/dev/pagar/${pedidoId}`, {});
export const entregadorDeTeste = (pedidoId: string, codigo?: string) => chamar<{ status: StatusPedido }>('POST', `/dev/entregador/${pedidoId}`, { codigo });
