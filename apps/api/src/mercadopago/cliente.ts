/**
 * Conversa com a API do Mercado Pago, sempre com o Access Token do Ilook
 * (o dinheiro cai na conta do Ilook e é repassado à loja depois da entrega).
 * Nenhum dado de cartão passa por aqui: o cartão é digitado na página do Mercado Pago (Checkout Pro).
 *
 * Dois tipos de cobrança:
 * - Pix: API Orders (POST /v1/orders). Id começa com "ORD". Notificação do tipo "order".
 *   É a API atual do Mercado Pago; a antiga (/v1/payments) virou "legacy" e nela o Pix de teste nunca é aprovado.
 * - Cartão: Checkout Pro (preferência). O pagamento nasce na página do Mercado Pago, com id numérico.
 *   Notificação do tipo "payment".
 */

/** Status já traduzido para um vocabulário só, venha de "order" ou de "payment". */
export type StatusPagamentoMP =
  | 'pending'
  | 'approved'
  | 'authorized'
  | 'in_process'
  | 'in_mediation'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'charged_back';

export type TipoCobranca = 'order' | 'payment';
/** Pelo id dá para saber o tipo: orders começam com "ORD"; pagamentos do Checkout Pro são números. */
export const tipoDaCobranca = (id: string): TipoCobranca => (/^ORD/i.test(id) ? 'order' : 'payment');

export type PagamentoMP = {
  recebedor?: string;
  id: string;
  tipo: TipoCobranca;
  status: StatusPagamentoMP | string;
  /** Status exatamente como o Mercado Pago mandou (para o registro). */
  statusOriginal: string;
  valorCentavos: number;
  moeda: string;
  referencia: string | null;
};

export type PixCriado = { id: string; copiaECola: string; qrBase64: string; linkPagamento: string; expiraEm: string };
export type CheckoutCriado = { id: string; url: string };
export type AssinaturaMP = {
  id: string;
  status: string;
  externalReference: string | null;
  initPoint: string | null;
  nextPaymentDate: string | null;
};
export type FaturaAssinaturaMP = {
  id: string;
  assinaturaId: string;
  status: string;
  resumido: string;
  pagamentoId: string | null;
  pagamentoStatus: string | null;
  /** Valor cobrado nesta mensalidade, para conferir com o plano antes de ativar a loja. */
  valorCentavos: number | null;
  moeda: string | null;
};
export type ContestacaoMP = {
  id: string;
  pagamentoIds: string[];
  status: string;
  coverageApplied: boolean | null;
  valorCentavos: number | null;
  motivo: string | null;
  prazoResposta: string | null;
};

export interface ClienteMercadoPago {
  readonly ficticio: boolean;
  criarPix(e: {
    valorCentavos: number;
    referencia: string;
    pagador: { email: string; nome: string; cpf: string };
    minutosParaPagar: number;
    chaveIdempotencia: string;
  }): Promise<PixCriado>;
  criarCheckout(e: {
    valorCentavos: number;
    titulo: string;
    referencia: string;
    emailPagador: string;
    urlRetorno?: string;
    expiraEm: Date;
  }): Promise<CheckoutCriado>;
  obterCobranca(tipo: TipoCobranca, id: string): Promise<PagamentoMP>;
  contaRecebedora?(): Promise<string>;
  /** Devolve todo o dinheiro ao cliente. */
  estornar(id: string, chaveIdempotencia: string): Promise<{ id: string; status: string }>;
  /** Cancela uma cobrança ainda não paga (ex.: Pix de pedido cancelado), para o cliente não pagar por engano. */
  cancelar(id: string, chaveIdempotencia: string): Promise<void>;
  criarAssinatura(e: { valorCentavos: number; plano: string; referencia: string; emailPagador: string; urlRetorno: string }): Promise<AssinaturaMP>;
  obterAssinatura(id: string): Promise<AssinaturaMP>;
  alterarStatusAssinatura(id: string, status: 'authorized' | 'paused' | 'cancelled'): Promise<AssinaturaMP>;
  obterFaturaAssinatura(id: string): Promise<FaturaAssinaturaMP>;
  /** Ids das cobranças (faturas) de uma assinatura, da mais antiga para a mais recente. */
  listarFaturasAssinatura(assinaturaId: string): Promise<string[]>;
  obterContestacao(id: string): Promise<ContestacaoMP>;
}

const reais = (centavos: number) => Math.round(centavos) / 100;
/** "50.00": a API Orders pede valores em texto com duas casas. */
const reaisTexto = (centavos: number) => (Math.round(centavos) / 100).toFixed(2);
/** Data no formato que o Mercado Pago aceita: 2026-12-08T15:00:00.000+00:00 */
const dataMP = (d: Date) => d.toISOString().replace('Z', '+00:00');

/**
 * Nomes que o ambiente de TESTE do Mercado Pago usa para decidir o resultado (APRO = aprovado, OTHE = recusado…).
 * Um cliente de teste chamado "Apro Teste" vira "APRO" para o Mercado Pago. Em produção é só um nome.
 */
const NOMES_DE_TESTE = new Set(['APRO', 'OTHE', 'CONT', 'CALL', 'FUND', 'SECU', 'EXPI', 'FORM']);

/** Tradução dos status da API Orders (tabela "Status da order" da documentação do Mercado Pago). */
export function statusDaOrder(status: string, detalhe: string): StatusPagamentoMP | string {
  if (status === 'processed') return detalhe === 'accredited' || detalhe === 'partially_refunded' ? 'approved' : 'in_process';
  if (status === 'action_required' || status === 'created') return 'pending';
  if (status === 'processing') return 'in_process';
  if (status === 'canceled') return 'cancelled';
  if (status === 'failed') return detalhe === 'expired' ? 'cancelled' : 'rejected';
  if (status === 'refunded') return 'refunded';
  if (status === 'charged_back') return 'charged_back';
  return status;
}

export class ErroMercadoPago extends Error {
  readonly #corpo: unknown;

  // Um erro do provedor pode conter campos do pagador. Não os serialize nos logs.
  get corpo() { return this.#corpo; }

  constructor(
    public status: number,
    corpo: unknown,
  ) {
    super(`Mercado Pago respondeu ${status}`);
    this.#corpo = corpo;
  }
}

type Buscador = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal; redirect?: 'error' }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
}>;

export class ClienteMercadoPagoHttp implements ClienteMercadoPago {
  readonly ficticio = false;
  readonly #accessToken: string;
  private verificacaoConta?: Promise<{ id?: string }>;

  constructor(
    accessToken: string,
    private readonly buscar: Buscador = (url, init) => fetch(url, init),
    private readonly base = 'https://api.mercadopago.com',
    private readonly exigirContaTeste = false,
  ) {
    this.#accessToken = accessToken;
  }

  static paraHomologacao(accessToken: string, buscar?: Buscador) {
    return new ClienteMercadoPagoHttp(accessToken, buscar, undefined, true);
  }

  // O prefixo do token não diferencia uma conta real de uma conta de teste.
  private async confirmarContaTeste(): Promise<{ id?: string }> {
    try {
      const resposta = await this.buscar('https://api.mercadopago.com/users/me', {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.#accessToken}` },
        signal: AbortSignal.timeout(8_000),
        redirect: 'error',
      });
      if (resposta.ok) {
        const conta = await resposta.json();
        if (conta?.site_id === 'MLB' && Array.isArray(conta.tags) && conta.tags.includes('test_user')) {
          // Contestações exigem o ID no cabeçalho. Descarte o restante do perfil.
          return { id: conta.id == null ? undefined : String(conta.id) };
        }
      }
    } catch {
      // Não propague o corpo nem os detalhes da consulta de identidade aos logs.
    }
    throw new ErroMercadoPago(503, { message: 'Homologação bloqueada: não foi possível confirmar uma conta de teste brasileira do Mercado Pago.' });
  }

  private async chamar(metodo: string, caminho: string, corpo?: unknown, chaveIdempotencia?: string, extras: Record<string, string> = {}) {
    if (!this.#accessToken.trim()) {
      throw new ErroMercadoPago(503, { message: 'Integração Mercado Pago não configurada: adicione MERCADOPAGO_ACCESS_TOKEN no ambiente da API.' });
    }
    if (this.exigirContaTeste) {
      // Requisições simultâneas compartilham a conferência. Uma falha permite nova tentativa.
      this.verificacaoConta ??= this.confirmarContaTeste().catch((erro) => {
        this.verificacaoConta = undefined;
        throw erro;
      });
      const conta = await this.verificacaoConta;
      if (caminho === '/users/me') return conta;
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#accessToken}`,
      'Content-Type': 'application/json',
      ...extras,
    };
    if (chaveIdempotencia) headers['X-Idempotency-Key'] = chaveIdempotencia;
    const r = await this.buscar(`${this.base}${caminho}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo), redirect:'error',signal:AbortSignal.timeout(15000) });
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw new ErroMercadoPago(r.status, dados);
    return dados;
  }

  async criarPix(e: Parameters<ClienteMercadoPago['criarPix']>[0]): Promise<PixCriado> {
    const [primeiro, ...resto] = e.pagador.nome.trim().split(/\s+/);
    const nome = NOMES_DE_TESTE.has(primeiro.toUpperCase()) ? primeiro.toUpperCase() : primeiro;
    // O Mercado Pago aceita prazo do Pix entre 30 minutos e 30 dias.
    const minutos = Math.min(Math.max(Math.round(e.minutosParaPagar), 30), 30 * 24 * 60);
    const d = await this.chamar(
      'POST',
      '/v1/orders',
      {
        type: 'online',
        processing_mode: 'automatic',
        external_reference: e.referencia,
        total_amount: reaisTexto(e.valorCentavos),
        payer: {
          email: e.pagador.email,
          first_name: nome,
          last_name: resto.join(' ') || nome,
          identification: { type: 'CPF', number: e.pagador.cpf.replace(/\D/g, '') },
        },
        transactions: {
          payments: [
            {
              amount: reaisTexto(e.valorCentavos),
              payment_method: { id: 'pix', type: 'bank_transfer' },
              expiration_time: `PT${minutos}M`,
            },
          ],
        },
      },
      e.chaveIdempotencia,
    );
    const metodo = d?.transactions?.payments?.[0]?.payment_method ?? {};
    return {
      id: String(d.id),
      copiaECola: metodo.qr_code ?? '',
      qrBase64: metodo.qr_code_base64 ?? '',
      linkPagamento: metodo.ticket_url ?? '',
      expiraEm: new Date(Date.now() + minutos * 60_000).toISOString(),
    };
  }

  async criarCheckout(e: Parameters<ClienteMercadoPago['criarCheckout']>[0]): Promise<CheckoutCriado> {
    const corpo: Record<string, unknown> = {
      items: [{ id: e.referencia, title: e.titulo, quantity: 1, currency_id: 'BRL', unit_price: reais(e.valorCentavos) }],
      external_reference: e.referencia,
      payer: { email: e.emailPagador },
      // Só cartão de crédito à vista nesta forma (o Pix é gerado direto no app). Sem boleto.
      payment_methods: {
        excluded_payment_types: [{ id: 'ticket' }, { id: 'bank_transfer' }, { id: 'atm' }],
        installments: 1,
      },
      expires: true,
      expiration_date_to: dataMP(e.expiraEm),
    };
    if (e.urlRetorno) {
      corpo.back_urls = { success: e.urlRetorno, pending: e.urlRetorno, failure: e.urlRetorno };
      corpo.auto_return = 'approved';
    }
    const d = await this.chamar('POST', '/checkout/preferences', corpo);
    return { id: String(d.id), url: d.init_point };
  }

  async contaRecebedora() {
    const perfil=await this.chamar('GET','/users/me');
    return perfil?.id==null?'':String(perfil.id);
  }

  async obterCobranca(tipo: TipoCobranca, id: string): Promise<PagamentoMP> {
    if (tipo === 'order') {
      const d = await this.chamar('GET', `/v1/orders/${encodeURIComponent(id)}`);
      const pago = Number(d.total_paid_amount);
      return {
        id: String(d.id),
        tipo,
        status: statusDaOrder(String(d.status), String(d.status_detail ?? '')),
        ...(d.collector_id == null ? {} : { recebedor: String(d.collector_id) }),
        statusOriginal: `${d.status}/${d.status_detail ?? ''}`,
        // Pago: confere o que entrou de verdade. Antes disso, o valor cobrado.
        valorCentavos: Math.round((pago > 0 ? pago : Number(d.total_amount)) * 100),
        moeda: d.currency_id ?? 'BRL',
        referencia: d.external_reference ?? null,
      };
    }
    const d = await this.chamar('GET', `/v1/payments/${encodeURIComponent(id)}`);
    return {
      id: String(d.id),
      tipo,
      status: d.status,
      ...(d.collector_id == null ? {} : { recebedor: String(d.collector_id) }),
      statusOriginal: `${d.status}/${d.status_detail ?? ''}`,
      valorCentavos: Math.round(Number(d.transaction_amount) * 100),
      moeda: d.currency_id,
      referencia: d.external_reference ?? null,
    };
  }

  async estornar(id: string, chaveIdempotencia: string) {
    if (tipoDaCobranca(id) === 'order') {
      // Reembolso total: corpo vazio.
      const d = await this.chamar('POST', `/v1/orders/${encodeURIComponent(id)}/refund`, undefined, chaveIdempotencia);
      return { id: String(d?.transactions?.refunds?.[0]?.id ?? d?.id ?? id), status: String(d?.status ?? 'pending') };
    }
    const d = await this.chamar('POST', `/v1/payments/${encodeURIComponent(id)}/refunds`, {}, chaveIdempotencia);
    return { id: String(d?.id ?? ''), status: String(d?.id && d?.status ? d.status : 'pending') };
  }

  async cancelar(id: string, chaveIdempotencia: string) {
    if (tipoDaCobranca(id) === 'order') {
      await this.chamar('POST', `/v1/orders/${encodeURIComponent(id)}/cancel`, undefined, chaveIdempotencia);
      return;
    }
    await this.chamar('PUT', `/v1/payments/${encodeURIComponent(id)}`, { status: 'cancelled' }, chaveIdempotencia);
  }

  async criarAssinatura(e: Parameters<ClienteMercadoPago['criarAssinatura']>[0]): Promise<AssinaturaMP> {
    // Sem free_trial: o primeiro ciclo começa quando o lojista autoriza no checkout.
    // Sem start_date: o Mercado Pago começa na autorização. Mandar "agora" falha, porque vira passado
    // até chegar lá ("cannot be a past date"), e uma data futura adiaria a primeira cobrança.
    const d = await this.chamar('POST', '/preapproval', {
      reason: `Plano ${e.plano} do Ilook`,
      external_reference: e.referencia,
      payer_email: e.emailPagador,
      back_url: e.urlRetorno,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: reais(e.valorCentavos),
        currency_id: 'BRL',
      },
      status: 'pending',
    });
    return {
      id: String(d.id),
      status: String(d.status ?? 'pending'),
      externalReference: d.external_reference == null ? null : String(d.external_reference),
      initPoint: d.init_point ?? null,
      nextPaymentDate: d.next_payment_date ?? null,
    };
  }

  async obterAssinatura(id: string): Promise<AssinaturaMP> {
    const d = await this.chamar('GET', `/preapproval/${encodeURIComponent(id)}`);
    return {
      id: String(d.id),
      status: String(d.status ?? 'pending'),
      externalReference: d.external_reference == null ? null : String(d.external_reference),
      initPoint: d.init_point ?? null,
      nextPaymentDate: d.next_payment_date ?? null,
    };
  }

  async alterarStatusAssinatura(id: string, status: 'authorized' | 'paused' | 'cancelled'): Promise<AssinaturaMP> {
    const d = await this.chamar('PUT', `/preapproval/${encodeURIComponent(id)}`, { status });
    return {
      id: String(d.id),
      status: String(d.status ?? status),
      externalReference: d.external_reference == null ? null : String(d.external_reference),
      initPoint: d.init_point ?? null,
      nextPaymentDate: d.next_payment_date ?? null,
    };
  }

  async obterFaturaAssinatura(id: string): Promise<FaturaAssinaturaMP> {
    const d = await this.chamar('GET', `/authorized_payments/${encodeURIComponent(id)}`);
    return {
      id: String(d.id),
      assinaturaId: String(d.preapproval_id ?? ''),
      status: String(d.status ?? 'pending'),
      resumido: String(d.summarized ?? 'pending'),
      pagamentoId: d.payment?.id == null ? null : String(d.payment.id),
      pagamentoStatus: d.payment?.status == null ? null : String(d.payment.status),
      valorCentavos: Number.isFinite(Number(d.transaction_amount)) ? Math.round(Number(d.transaction_amount) * 100) : null,
      moeda: d.currency_id == null ? null : String(d.currency_id),
    };
  }

  async listarFaturasAssinatura(assinaturaId: string): Promise<string[]> {
    // A busca não aceita "limit"; uma mensalidade tem poucas cobranças por assinatura.
    const d = await this.chamar('GET', `/authorized_payments/search?preapproval_id=${encodeURIComponent(assinaturaId)}`);
    const lista: any[] = Array.isArray(d?.results) ? d.results : [];
    return lista
      .filter((f) => String(f.preapproval_id ?? assinaturaId) === assinaturaId)
      .sort((x, y) => String(x.date_created ?? '').localeCompare(String(y.date_created ?? '')))
      .map((f) => String(f.id));
  }

  async obterContestacao(id: string): Promise<ContestacaoMP> {
    const usuario = await this.chamar('GET', '/users/me');
    const d = await this.chamar('GET', `/v1/chargebacks/${encodeURIComponent(id)}`, undefined, undefined, { 'X-Caller-Id': String(usuario.id) });
    const pagamentos: string[] = Array.isArray(d.payments) ? d.payments.map((p: any) => String(typeof p === 'object' ? p.id : p)) : [];
    if (d.payment_id != null) pagamentos.push(String(d.payment_id));
    return {
      id: String(d.id ?? id),
      pagamentoIds: [...new Set(pagamentos)],
      status: String(d.status ?? 'pending'),
      coverageApplied: typeof d.coverage_applied === 'boolean' ? d.coverage_applied : null,
      valorCentavos: Number.isFinite(Number(d.amount)) ? Math.round(Number(d.amount) * 100) : null,
      motivo: d.reason ?? null,
      prazoResposta: d.date_to_resolve ?? d.deadline ?? null,
    };
  }
}

/**
 * MERCADO PAGO FICTÍCIO — só desenvolvimento e testes (a API recusa usar em produção).
 * Não cobra nada. Serve para testar o caminho inteiro (pedido → webhook → loja) sem credenciais.
 * Imita o real: Pix vira uma "order" (id ORD…), cartão vira um "payment" (id numérico).
 */
export class ClienteMercadoPagoFicticio implements ClienteMercadoPago {
  readonly ficticio = true;
  private cobrancas = new Map<string, PagamentoMP>();
  private seq = 1;
  private idempotencia = new Map<string, string>();
  private assinaturas = new Map<string, AssinaturaMP>();
  private valoresAssinatura = new Map<string, number>();
  private faturas = new Map<string, FaturaAssinaturaMP>();
  /** Chamadas de cancelamento recebidas (para os testes conferirem). */
  readonly canceladas: string[] = [];

  async criarPix(e: Parameters<ClienteMercadoPago['criarPix']>[0]): Promise<PixCriado> {
    const existente = this.idempotencia.get(e.chaveIdempotencia);
    const id = existente ?? `ORDFICTICIO${String(this.seq++).padStart(6, '0')}`;
    if (!existente) {
      this.idempotencia.set(e.chaveIdempotencia, id);
      this.cobrancas.set(id, { id, tipo: 'order', status: 'pending', statusOriginal: 'action_required/waiting_transfer', valorCentavos: e.valorCentavos, moeda: 'BRL', referencia: e.referencia });
    }
    const minutos = Math.max(e.minutosParaPagar, 30);
    return { id, copiaECola: `PIX-FICTICIO-DE-TESTE-${id}`, qrBase64: '', linkPagamento: '', expiraEm: new Date(Date.now() + minutos * 60_000).toISOString() };
  }

  async criarCheckout(e: Parameters<ClienteMercadoPago['criarCheckout']>[0]): Promise<CheckoutCriado> {
    const id = `pref-ficticia-${this.seq++}`;
    const pagamentoId = String(900000000 + this.seq++);
    this.cobrancas.set(pagamentoId, { id: pagamentoId, tipo: 'payment', status: 'pending', statusOriginal: 'pending/', valorCentavos: e.valorCentavos, moeda: 'BRL', referencia: e.referencia });
    return { id, url: `about:blank#checkout-ficticio-${pagamentoId}` };
  }

  async obterCobranca(tipo: TipoCobranca, id: string): Promise<PagamentoMP> {
    const p = this.cobrancas.get(id);
    if (!p || p.tipo !== tipo) throw new ErroMercadoPago(404, { message: `${tipo} not found` });
    return { ...p };
  }

  async estornar(id: string) {
    const p = this.cobrancas.get(id);
    if (!p) throw new ErroMercadoPago(404, { message: 'not found' });
    p.status = 'refunded';
    return { id: `estorno-${id}`, status: 'refunded' };
  }

  async cancelar(id: string) {
    const p = this.cobrancas.get(id);
    if (!p) throw new ErroMercadoPago(404, { message: 'not found' });
    if (p.status !== 'pending') throw new ErroMercadoPago(409, { message: 'cannot_cancel_order' });
    p.status = 'cancelled';
    this.canceladas.push(id);
  }

  async criarAssinatura(e: Parameters<ClienteMercadoPago['criarAssinatura']>[0]): Promise<AssinaturaMP> {
    const id = `SUBFICTICIA${String(this.seq++).padStart(6, '0')}`;
    const assinatura: AssinaturaMP = {
      id,
      status: 'pending',
      externalReference: e.referencia,
      initPoint: `about:blank#assinatura-${id}`,
      nextPaymentDate: null,
    };
    this.assinaturas.set(id, assinatura);
    this.valoresAssinatura.set(id, e.valorCentavos);
    return { ...assinatura };
  }

  async obterAssinatura(id: string): Promise<AssinaturaMP> {
    const assinatura = this.assinaturas.get(id);
    if (!assinatura) throw new ErroMercadoPago(404, { message: 'not found' });
    return { ...assinatura };
  }

  async alterarStatusAssinatura(id: string, status: 'authorized' | 'paused' | 'cancelled'): Promise<AssinaturaMP> {
    const assinatura = this.assinaturas.get(id);
    if (!assinatura) throw new ErroMercadoPago(404, { message: 'not found' });
    assinatura.status = status;
    return { ...assinatura };
  }

  async obterFaturaAssinatura(id: string): Promise<FaturaAssinaturaMP> {
    const fatura = this.faturas.get(id);
    if (!fatura) throw new ErroMercadoPago(404, { message: `invoice ${id} not found` });
    return { ...fatura };
  }

  async listarFaturasAssinatura(assinaturaId: string): Promise<string[]> {
    return [...this.faturas.values()].filter((f) => f.assinaturaId === assinaturaId).map((f) => f.id);
  }

  /**
   * Como se o lojista tivesse autorizado a assinatura no checkout e o Mercado Pago tivesse cobrado
   * a mensalidade (aprovada ou recusada). Devolve o id da fatura, para o webhook "subscription_authorized_payment".
   */
  autorizarAssinatura(id: string, pagamento: 'approved' | 'rejected', valorCentavos?: number): { faturaId: string } {
    const assinatura = this.assinaturas.get(id);
    if (!assinatura) throw new ErroMercadoPago(404, { message: 'not found' });
    assinatura.status = 'authorized';
    const faturaId = String(7000000000 + this.seq++);
    this.faturas.set(faturaId, {
      id: faturaId,
      assinaturaId: id,
      status: 'processed',
      resumido: pagamento,
      pagamentoId: String(800000000 + this.seq++),
      pagamentoStatus: pagamento,
      valorCentavos: valorCentavos ?? this.valoresAssinatura.get(id) ?? null,
      moeda: 'BRL',
    });
    return { faturaId };
  }

  async obterContestacao(id: string): Promise<ContestacaoMP> {
    throw new ErroMercadoPago(404, { message: `chargeback ${id} not found` });
  }

  /** Muda o status de uma cobrança fictícia (como se o cliente tivesse pago, ou o Pix expirado). */
  mudarStatus(id: string, status: StatusPagamentoMP) {
    const p = this.cobrancas.get(id);
    if (!p) throw new ErroMercadoPago(404, { message: 'not found' });
    p.status = status;
    p.statusOriginal = `ficticio/${status}`;
  }

  /** Cobrança fictícia ligada a um pedido (para o caminho do cartão, que não tem id antes do pagamento). */
  cobrancaDoPedido(referencia: string): PagamentoMP | undefined {
    return [...this.cobrancas.values()].find((p) => p.referencia === referencia);
  }
}
