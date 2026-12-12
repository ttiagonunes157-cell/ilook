/**
 * Estado do painel da loja. Dois modos:
 * - COM SERVIDOR (VITE_API_URL definido): tudo vem da API do Ilook (login, loja, pedidos a cada 10 s, produtos).
 * - TESTE (sem VITE_API_URL): tudo fica na memória do navegador, com dados FICTÍCIOS, para demonstração.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ErroApi, guardarToken, lerTokenGuardado } from './api';
import {
  aceitesAtuais,
  calcularTaxaEntrega,
  DESPACHO_PADRAO,
  mascararDocumento,
  normalizarDocumento,
  podeMudar,
  rodada,
  statusFinal,
  type Ator,
  type IdPlano,
  type Resultado,
  type StatusPedido,
  type TipoChavePix,
  type TipoDocumento,
} from '@ilook/shared';

export const MODO_DESENVOLVIMENTO = !import.meta.env.VITE_API_URL;
export const URL_RASTREIO: string = import.meta.env.VITE_URL_RASTREIO ?? '';

export const CATEGORIAS = ['Moda', 'Calçados', 'Pet', 'Ótica', 'Presentes', 'Eletrônicos'] as const;

export type Endereco = {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
};

export type Recebimento =
  | { tipo: 'PIX'; chave: string; tipoChave: TipoChavePix }
  | { tipo: 'CONTA'; banco: string; agencia: string; conta: string; tipoConta: 'CORRENTE' | 'POUPANCA' };

export type Loja = {
  tipoDocumento: TipoDocumento;
  documento: string;
  razaoSocial: string;
  nomeFantasia: string;
  categoria: (typeof CATEGORIAS)[number];
  telefone: string;
  descricao: string;
  endereco: Endereco;
  responsavel: { nome: string; cpf: string; nascimento: string; celular: string; email: string };
  plano: IdPlano;
  recebimento: Recebimento;
  situacao: 'EM_ANALISE' | 'APROVADA' | 'REPROVADA';
  aberta: boolean;
  /** Já fez o pedido teste (só no modo com servidor). */
  ativada?: boolean;
  /** Só no modo com servidor. */
  id?: string;
  assinaturaStatus?: string;
  motivoReprovacao?: string | null;
};

export type ItemPedido = { nome: string; quantidade: number; precoCentavos: number; variacao?: string };

export type PedidoLoja = {
  id: string;
  numero: number;
  cliente: string;
  bairro: string;
  itens: ItemPedido[];
  subtotalCentavos: number;
  taxaEntregaCentavos: number;
  distanciaMetros: number;
  pagamento: 'PIX' | 'CARTAO';
  status: StatusPedido;
  criadoEm: string;
  pagoEm: string;
  entregueEm?: string;
  chamadoDesde?: number;
  acrescimoCentavos: number;
  teste?: boolean;
  avulsa?: { celular: string; endereco: Endereco; token: string; observacao: string };
};

export type Produto = {
  id: string;
  nome: string;
  descricao: string;
  precoCentavos: number;
  disponivel: boolean;
  variacoes: string[];
  estoqueControlado?: boolean;
  estoque?: number | null;
  estoqueVariacoes?: Record<string,number>;
};

type Painel = {
  loja: Loja | null;
  admin: boolean;
  funcionario: { permissao: 'PEDIDOS'|'PRODUTOS'|'PEDIDOS_E_PRODUTOS' } | null;
  logado: boolean;
  pedidos: PedidoLoja[];
  produtos: Produto[];
  /** Avisos de conexão com o servidor (ex.: sem internet). */
  aviso: string;
  criarConta: (loja: Omit<Loja, 'situacao' | 'aberta'>, senha: string) => Promise<Resultado>;
  entrar: (email: string, senha: string) => Promise<Resultado>;
  entrarComLojaDeTeste: () => void;
  aprovarDeTeste: () => void;
  sair: () => void;
  alternarAberta: () => Promise<Resultado>;
  mudarStatus: (id: string, para: StatusPedido, ator?: Ator) => Promise<Resultado>;
  /** Modo com servidor: o pedido teste que ativa a loja. */
  fazerPedidoTeste: () => Promise<Resultado>;
  /** Modo com servidor: começa a mensalidade; `url` é a página de pagamento do Mercado Pago. */
  assinarMensalidade: () => Promise<Resultado & { url?: string }>;
  /** Modo com servidor: confere com o Mercado Pago se a mensalidade já foi paga. */
  conferirMensalidade: () => Promise<Resultado>;
  /** Servidor de desenvolvimento com Mercado Pago fictício: aprova a mensalidade (teste). */
  simularMensalidadeDeTeste?: () => Promise<Resultado>;
  simularPedidoDeTeste: () => void;
  avancarEntregaDeTeste: (id: string) => void;
  salvarProduto: (p: Omit<Produto, 'id'> & { id?: string }) => Promise<Resultado>;
  removerProduto: (id: string) => Promise<Resultado>;
  /** Modo com servidor: busca os produtos de novo (depois de importar). */
  recarregarProdutos?: () => Promise<void>;
  criarEntregaAvulsa: (dados: {
    cliente: string;
    celular: string;
    endereco: Endereco;
    distanciaMetros: number;
    observacao: string;
  }) => PedidoLoja;
};

const Contexto = createContext<Painel | null>(null);

const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const minutosAtras = (m: number) => new Date(Date.now() - m * 60000).toISOString();

/** Loja e pedidos FICTÍCIOS para testar o painel sem cadastro. */
function lojaDeTeste(): Loja {
  return {
    tipoDocumento: 'CNPJ',
    documento: '11.222.333/0001-81',
    razaoSocial: 'Loja de Teste Ltda (fictícia)',
    nomeFantasia: 'Moda Exemplo',
    categoria: 'Moda',
    telefone: '(37) 3222-0000',
    descricao: 'Loja fictícia para testes.',
    endereco: { cep: '35500-001', logradouro: 'Rua Exemplo', numero: '100', complemento: '', bairro: 'Centro', cidade: 'Cidade Exemplo', uf: 'MG' },
    responsavel: { nome: 'Pessoa de Teste', cpf: '529.982.247-25', nascimento: '01/01/1990', celular: '(37) 99999-0000', email: 'teste@exemplo.com' },
    plano: 'ESSENCIAL',
    recebimento: { tipo: 'PIX', chave: '11.222.333/0001-81', tipoChave: 'CNPJ' },
    situacao: 'APROVADA',
    aberta: true,
  };
}

let numeroTeste = 3001;
function pedidoDeTeste(status: StatusPedido, minutos: number, extra: Partial<PedidoLoja> = {}): PedidoLoja {
  const modelos: { cliente: string; bairro: string; itens: ItemPedido[]; distancia: number }[] = [
    { cliente: 'Cliente A (teste)', bairro: 'Bom Pastor', itens: [{ nome: 'Camiseta básica', quantidade: 2, precoCentavos: 4990, variacao: 'M' }], distancia: 2300 },
    { cliente: 'Cliente B (teste)', bairro: 'Sidil', itens: [{ nome: 'Calça jeans', quantidade: 1, precoCentavos: 12990, variacao: '40' }], distancia: 4200 },
    { cliente: 'Cliente C (teste)', bairro: 'Centro', itens: [{ nome: 'Boné', quantidade: 1, precoCentavos: 3990 }, { nome: 'Camiseta básica', quantidade: 1, precoCentavos: 4990, variacao: 'G' }], distancia: 900 },
  ];
  const m = modelos[numeroTeste % modelos.length];
  const subtotal = m.itens.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0);
  return {
    id: novoId(),
    numero: numeroTeste++,
    cliente: m.cliente,
    bairro: m.bairro,
    itens: m.itens,
    subtotalCentavos: subtotal,
    taxaEntregaCentavos: calcularTaxaEntrega(m.distancia),
    distanciaMetros: m.distancia,
    pagamento: numeroTeste % 2 ? 'PIX' : 'CARTAO',
    status,
    criadoEm: minutosAtras(minutos),
    pagoEm: minutosAtras(minutos - 1),
    acrescimoCentavos: 0,
    ...extra,
  };
}

const PRODUTOS_TESTE: Produto[] = [
  { id: 'p1', nome: 'Camiseta básica', descricao: 'Algodão, várias cores.', precoCentavos: 4990, disponivel: true, variacoes: ['P', 'M', 'G', 'GG'] },
  { id: 'p2', nome: 'Calça jeans', descricao: 'Modelagem reta.', precoCentavos: 12990, disponivel: true, variacoes: ['38', '40', '42', '44'] },
  { id: 'p3', nome: 'Boné', descricao: 'Ajustável.', precoCentavos: 3990, disponivel: false, variacoes: [] },
];

/** Rodada atual do chamado, pelo tempo que passou desde que a loja chamou. */
export function rodadaAtual(p: PedidoLoja, agora = Date.now()) {
  const passadas = p.chamadoDesde ? Math.floor((agora - p.chamadoDesde) / (DESPACHO_PADRAO.segundosPorRodada * 1000)) : 0;
  const numero = Math.min(DESPACHO_PADRAO.rodadasMaximas, passadas + 1);
  return rodada(p.taxaEntregaCentavos, numero);
}

const contas = new Map<string, { senha: string; loja: Loja }>();

function PainelMemoria({ children }: { children: ReactNode }) {
  const [loja, setLoja] = useState<Loja | null>(null);
  const [logado, setLogado] = useState(false);
  const [pedidos, setPedidos] = useState<PedidoLoja[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);

  const valor = useMemo<Painel>(() => {
    const atualizar = (id: string, f: (p: PedidoLoja) => PedidoLoja) =>
      setPedidos((lista) => lista.map((p) => (p.id === id ? f(p) : p)));

    const aplicar = (p: PedidoLoja, para: StatusPedido): PedidoLoja => ({
      ...p,
      status: para,
      chamadoDesde: para === 'BUSCANDO_ENTREGADOR' ? Date.now() : p.chamadoDesde,
      acrescimoCentavos: para === 'ENTREGADOR_A_CAMINHO' ? rodadaAtual(p).acrescimoCentavos : p.acrescimoCentavos,
      entregueEm: para === 'ENTREGUE' ? new Date().toISOString() : p.entregueEm,
    });

    const ok = (): Resultado => ({ ok: true });
    return {
      loja,
      admin: false,
      funcionario: null,
      logado,
      pedidos,
      produtos,
      aviso: '',
      fazerPedidoTeste: async () => ok(),
      assinarMensalidade: async () => ok(),
      conferirMensalidade: async () => ok(),

      async criarConta(dados, senha) {
        const email = dados.responsavel.email.trim().toLowerCase();
        if (contas.has(email)) return { ok: false, erro: 'Já existe uma loja com este e-mail.' };
        for (const c of contas.values()) {
          if (normalizarDocumento(c.loja.documento) === normalizarDocumento(dados.documento)) {
            return { ok: false, erro: `Já existe uma loja com este ${dados.tipoDocumento}.` };
          }
        }
        const nova: Loja = { ...dados, responsavel: { ...dados.responsavel, email }, situacao: 'EM_ANALISE', aberta: false };
        contas.set(email, { senha, loja: nova });
        setLoja(nova);
        setLogado(true);
        setPedidos([]);
        setProdutos([]);
        return { ok: true };
      },

      async entrar(email, senha) {
        const conta = contas.get(email.trim().toLowerCase());
        if (!conta || conta.senha !== senha) return { ok: false, erro: 'E-mail ou senha incorretos.' };
        setLoja(conta.loja);
        setLogado(true);
        return { ok: true };
      },

      entrarComLojaDeTeste() {
        setLoja(lojaDeTeste());
        setProdutos(PRODUTOS_TESTE);
        setPedidos([
          pedidoDeTeste('PAGO', 2),
          pedidoDeTeste('EM_PREPARO', 12),
          pedidoDeTeste('EM_ROTA', 35),
          pedidoDeTeste('ENTREGUE', 180, { entregueEm: minutosAtras(140) }),
        ]);
        setLogado(true);
      },

      aprovarDeTeste() {
        if (!loja) return;
        const aprovada: Loja = { ...loja, situacao: 'APROVADA', aberta: true };
        const conta = contas.get(loja.responsavel.email);
        if (conta) conta.loja = aprovada;
        setLoja(aprovada);
      },

      sair() {
        setLogado(false);
        setLoja(null);
        setPedidos([]);
        setProdutos([]);
      },

      async alternarAberta() {
        if (loja) setLoja({ ...loja, aberta: !loja.aberta });
        return ok();
      },

      async mudarStatus(id, para, ator = 'LOJA') {
        const p = pedidos.find((x) => x.id === id);
        if (!p) return { ok: false, erro: 'Pedido não encontrado.' };
        const r = podeMudar(p.status, para, ator);
        if (r.ok) atualizar(id, (x) => aplicar(x, para));
        return r;
      },

      simularPedidoDeTeste() {
        setPedidos((lista) => [pedidoDeTeste('PAGO', 0), ...lista]);
      },

      avancarEntregaDeTeste(id) {
        // Simula o que o entregador faria no app dele (aceitar, chegar, sair, entregar com código).
        const ordem: StatusPedido[] = ['BUSCANDO_ENTREGADOR', 'ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO', 'ENTREGUE'];
        atualizar(id, (p) => {
          const i = ordem.indexOf(p.status);
          if (i < 0 || i === ordem.length - 1 || statusFinal(p.status)) return p;
          return aplicar(p, ordem[i + 1]);
        });
      },

      async salvarProduto(dados) {
        if (dados.id) {
          setProdutos((lista) => lista.map((p) => (p.id === dados.id ? { ...p, ...dados, id: p.id } : p)));
        } else {
          setProdutos((lista) => [...lista, { ...dados, id: novoId() }]);
        }
        return ok();
      },

      async removerProduto(id) {
        setProdutos((lista) => lista.filter((p) => p.id !== id));
        return ok();
      },

      criarEntregaAvulsa(d) {
        const agora = new Date().toISOString();
        const pedido: PedidoLoja = {
          id: novoId(),
          numero: numeroTeste++,
          cliente: d.cliente,
          bairro: d.endereco.bairro,
          itens: [],
          subtotalCentavos: 0,
          taxaEntregaCentavos: calcularTaxaEntrega(d.distanciaMetros),
          distanciaMetros: d.distanciaMetros,
          pagamento: 'PIX',
          status: 'BUSCANDO_ENTREGADOR',
          criadoEm: agora,
          pagoEm: agora,
          chamadoDesde: Date.now(),
          acrescimoCentavos: 0,
          avulsa: { celular: d.celular, endereco: d.endereco, token: novoId(), observacao: d.observacao },
        };
        setPedidos((lista) => [pedido, ...lista]);
        return pedido;
      },
    };
  }, [loja, logado, pedidos, produtos]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

// ---------------------------------------------------------------- Modo com servidor

const falhou = (e: unknown): Resultado => ({ ok: false, erro: e instanceof ErroApi ? e.message : 'Sem conexão com o servidor. Tente de novo.' });

function lojaDaApi(l: any, u: any): Loja {
  return {
    tipoDocumento: l.tipoDocumento,
    documento: mascararDocumento(l.documento ?? ''),
    razaoSocial: l.razaoSocial,
    nomeFantasia: l.nome,
    categoria: l.categoria,
    telefone: l.telefone,
    descricao: l.descricao,
    endereco: l.endereco,
    responsavel: { nome: u?.nome ?? '', cpf: u?.cpf ?? '', nascimento: '', celular: u?.celular ?? '', email: u?.email ?? '' },
    plano: l.plano,
    recebimento: l.recebimento,
    situacao: l.situacao,
    aberta: !!l.aberta,
    ativada: !!l.ativada,
    id: l.id,
    assinaturaStatus: l.assinaturaStatus,
    motivoReprovacao: l.motivoReprovacao ?? null,
  };
}

function pedidoDaApi(p: any): PedidoLoja {
  return {
    id: p.id,
    numero: p.numero,
    cliente: p.clienteNome ?? '',
    bairro: p.endereco?.bairro ?? '',
    itens: (p.itens ?? []).map((i: any) => ({ nome: i.nome, quantidade: i.quantidade, precoCentavos: i.precoCentavos, variacao: i.variacao ?? undefined })),
    subtotalCentavos: p.subtotalCentavos,
    taxaEntregaCentavos: p.taxaEntregaCentavos,
    distanciaMetros: p.distanciaMetros ?? 0,
    pagamento: p.pagamentoForma ?? 'PIX',
    status: p.status,
    criadoEm: p.criadoEm,
    pagoEm: p.pagoEm ?? p.criadoEm,
    entregueEm: p.entregueEm ?? undefined,
    chamadoDesde: p.chamadoEm ? Date.parse(p.chamadoEm) : undefined,
    acrescimoCentavos: p.acrescimoEntregadorCentavos ?? 0,
    teste: !!p.teste,
  };
}

const produtoDaApi = (p: any): Produto => ({
  id: p.id,
  nome: p.nome,
  descricao: p.descricao ?? '',
  precoCentavos: p.precoCentavos,
  disponivel: !!p.disponivel,
  variacoes: p.variacoes ?? [],
  estoqueControlado: !!p.estoqueControlado,
  estoque: p.estoque ?? null,
  estoqueVariacoes: p.estoqueVariacoes ?? {},
});

function PainelServidor({ children }: { children: ReactNode }) {
  const [logado, setLogado] = useState(false);
  const [usuario, setUsuario] = useState<any>(null);
  const [loja, setLoja] = useState<Loja | null>(null);
  const [pedidos, setPedidos] = useState<PedidoLoja[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [aviso, setAviso] = useState('');
  // Servidor de desenvolvimento com Mercado Pago fictício (em produção /saude não diz isso).
  const [mpFicticio, setMpFicticio] = useState(false);
  useEffect(() => {
    api<any>('GET', '/saude').then((s) => setMpFicticio(s?.mercadoPago === 'FICTICIO'), () => {});
  }, []);

  async function carregarLoja(u = usuario) {
    const l = await api<any>('GET', '/minha-loja');
    setLoja(lojaDaApi(l, u));
    return l;
  }
  async function carregarTudo(u = usuario) {
    const l = await carregarLoja(u);
    if (l.situacao !== 'APROVADA') return;
    const [ps, prods] = await Promise.all([api<any[]>('GET', '/minha-loja/pedidos'), api<any[]>('GET', '/minha-loja/produtos')]);
    setPedidos(ps.map(pedidoDaApi));
    setProdutos(prods.map(produtoDaApi));
  }

  // Ao abrir a página com uma sessão guardada nesta aba, entra direto.
  useEffect(() => {
    if (!lerTokenGuardado()) return;
    api<any>('GET', '/eu')
      .then(async (u) => {
        if (!u.loja && !u.admin) return guardarToken(null);
        setUsuario(u);
        setLogado(true);
        if (u.loja) await carregarTudo(u);
      })
      .catch(() => guardarToken(null));
  }, []);

  // Pedidos novos a cada 10 segundos.
  useEffect(() => {
    if (!logado || loja?.situacao !== 'APROVADA') return;
    const t = setInterval(() => {
      api<any[]>('GET', '/minha-loja/pedidos')
        .then((ps) => {
          setPedidos(ps.map(pedidoDaApi));
          setAviso('');
        })
        .catch((e) => {
          if (e instanceof ErroApi && e.status === 401) return sair();
          setAviso('Sem conexão com o servidor. Tentando de novo…');
        });
    }, 10_000);
    return () => clearInterval(t);
  }, [logado, loja?.situacao]);

  function sair() {
    api('DELETE', '/sessoes').catch(() => {});
    guardarToken(null);
    setLogado(false);
    setUsuario(null);
    setLoja(null);
    setPedidos([]);
    setProdutos([]);
  }

  const valor: Painel = {
    loja,
    admin: !!usuario?.admin,
    funcionario: usuario?.loja?.membro ? { permissao: usuario.loja.permissao } : null,
    logado,
    pedidos,
    produtos,
    aviso,
    async criarConta(dados, senha) {
      try {
        const r = await api<any>('POST', '/contas/lojista', {
          tipoDocumento: dados.tipoDocumento,
          documento: dados.documento,
          razaoSocial: dados.razaoSocial,
          ...dados.endereco,
          respNome: dados.responsavel.nome,
          respCpf: dados.responsavel.cpf,
          respNascimento: dados.responsavel.nascimento,
          respCelular: dados.responsavel.celular,
          respEmail: dados.responsavel.email,
          senha,
          confirmacao: senha,
          nomeFantasia: dados.nomeFantasia,
          categoria: dados.categoria,
          telefone: dados.telefone,
          descricao: dados.descricao,
          plano: dados.plano,
          recebimento: dados.recebimento.tipo,
          chavePix: dados.recebimento.tipo === 'PIX' ? dados.recebimento.chave : '',
          banco: dados.recebimento.tipo === 'CONTA' ? dados.recebimento.banco : '',
          agencia: dados.recebimento.tipo === 'CONTA' ? dados.recebimento.agencia : '',
          conta: dados.recebimento.tipo === 'CONTA' ? dados.recebimento.conta : '',
          tipoConta: dados.recebimento.tipo === 'CONTA' ? dados.recebimento.tipoConta : '',
          // Só chega aqui com as três caixas marcadas (termos, privacidade e declaração).
          aceites: aceitesAtuais('LOJISTA'),
          declaracao: true,
          origem: 'painel',
        });
        guardarToken(r.token);
        setUsuario(r.usuario);
        setLogado(true);
        await carregarTudo(r.usuario);
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    async entrar(email, senha) {
      try {
        const r = await api<any>('POST', '/sessoes', { email, senha });
        if (!r.usuario.loja && !r.usuario.admin) {
          guardarToken(null);
          return { ok: false, erro: 'Esta conta não tem loja. Cadastre sua loja primeiro.' };
        }
        guardarToken(r.token);
        setUsuario(r.usuario);
        setLogado(true);
        if (r.usuario.loja) await carregarTudo(r.usuario);
        return { ok: true };
      } catch (e) {
        if (e instanceof ErroApi && e.status === 401) return { ok: false, erro: 'E-mail ou senha incorretos.' };
        return falhou(e);
      }
    },
    entrarComLojaDeTeste: () => {},
    aprovarDeTeste: () => {},
    sair,
    async alternarAberta() {
      try {
        await api('PATCH', '/minha-loja', { aberta: !loja?.aberta });
        await carregarLoja();
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    async mudarStatus(id, para) {
      try {
        const p = await api<any>('POST', `/minha-loja/pedidos/${encodeURIComponent(id)}/status`, { para });
        setPedidos((lista) => lista.map((x) => (x.id === id ? pedidoDaApi(p) : x)));
        if (p.teste) await carregarLoja();
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    async fazerPedidoTeste() {
      try {
        await api('POST', '/minha-loja/pedido-teste');
        await carregarTudo();
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    async assinarMensalidade() {
      try {
        const r = await api<any>('POST', '/minha-loja/assinatura', {});
        await carregarLoja();
        // Só abre página segura do Mercado Pago (no modo fictício não há página).
        const url = typeof r?.checkoutUrl === 'string' && r.checkoutUrl.startsWith('https://') ? r.checkoutUrl : undefined;
        return { ok: true, url };
      } catch (e) {
        return falhou(e);
      }
    },
    async conferirMensalidade() {
      try {
        await api('POST', '/minha-loja/assinatura/conferir', {});
        await carregarLoja();
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    simularMensalidadeDeTeste: mpFicticio
      ? async () => {
          try {
            await api('POST', '/minha-loja/assinatura', {});
            await api('POST', `/dev/assinatura/${encodeURIComponent(loja?.id ?? '')}`, {});
            await carregarLoja();
            return { ok: true };
          } catch (e) {
            return falhou(e);
          }
        }
      : undefined,
    simularPedidoDeTeste: () => {},
    avancarEntregaDeTeste: () => {},
    async recarregarProdutos() {
      setProdutos((await api<any[]>('GET', '/minha-loja/produtos')).map(produtoDaApi));
    },
    async salvarProduto(dados) {
      try {
        const corpo = { nome: dados.nome, descricao: dados.descricao, precoCentavos: dados.precoCentavos, disponivel: dados.disponivel, variacoes: dados.variacoes, estoqueControlado:dados.estoqueControlado??false, estoque:dados.estoque??null, estoqueVariacoes:dados.estoqueVariacoes??{} };
        const p = dados.id
          ? await api<any>('PATCH', `/minha-loja/produtos/${encodeURIComponent(dados.id)}`, corpo)
          : await api<any>('POST', '/minha-loja/produtos', corpo);
        setProdutos((lista) => (dados.id ? lista.map((x) => (x.id === dados.id ? produtoDaApi(p) : x)) : [...lista, produtoDaApi(p)]));
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    async removerProduto(id) {
      try {
        await api('DELETE', `/minha-loja/produtos/${encodeURIComponent(id)}`);
        setProdutos((lista) => lista.filter((p) => p.id !== id));
        return { ok: true };
      } catch (e) {
        return falhou(e);
      }
    },
    criarEntregaAvulsa: () => {
      throw new Error('A entrega avulsa ainda não existe no servidor.');
    },
  };
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function PainelProvider({ children }: { children: ReactNode }) {
  return MODO_DESENVOLVIMENTO ? <PainelMemoria>{children}</PainelMemoria> : <PainelServidor>{children}</PainelServidor>;
}

export function usePainel(): Painel {
  const p = useContext(Contexto);
  if (!p) throw new Error('usePainel precisa do PainelProvider');
  return p;
}
