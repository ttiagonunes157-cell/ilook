/**
 * Camada unificada de provedor de Pix de saída (Missão V7 — seção 5.3).
 *
 * Permite alternar entre:
 * - MERCADOPAGO_PAYOUTS (adaptador sobre ClientePayoutsHttp)
 * - EFI_BANK (API Pix Cash-Out: pix.send + gn.pix.sameownership.send)
 * - ASAAS (API Transferências Pix: POST /v3/transfers)
 * - BANCO_INTER (API Banking Pix: POST /banking/v2/pix com x-id-idempotente)
 * - SIMULADOR_LOCAL (exclusivo para testes/desenvolvimento, sempre marcado como SIMULAÇÃO)
 *
 * Mantém exatamente as mesmas regras de saldo, reserva atômica, idempotência, conciliação e auditoria.
 */
import { randomUUID } from 'node:crypto';
import { conferirPayout, type ClientePayoutsHttp, type TipoChavePixPayout } from '../mercadopago/payouts';

export type NomeProvedorPixSaida =
  | 'MERCADOPAGO_PAYOUTS'
  | 'EFI_BANK'
  | 'ASAAS'
  | 'BANCO_INTER'
  | 'SIMULADOR_LOCAL';

export type ModoProvedorPixSaida = 'SIMULADO' | 'SANDBOX' | 'PRODUCAO';

export type SolicitacaoPixSaida = {
  referenciaInterna: string;
  valorCentavos: number;
  tipoChave: 'EMAIL' | 'TELEFONE' | 'CPF' | 'CNPJ' | 'ALEATORIA';
  chavePix: string;
  idempotencia: string;
  descricao: string;
  mesmaTitularidade: boolean;
  chaveOrigem?: string;
};

export type RespostaEnvioPixSaida = {
  provedor: NomeProvedorPixSaida;
  loteId: string;
  transacaoId: string;
  endToEndId?: string | null;
  statusInicial: 'ENVIADO' | 'EM_CONCILIACAO' | 'PAGO';
  tarifaCobradaCentavos: number;
  simulado: boolean;
};

export type EstadoConsultaPixSaida = {
  status: 'PENDENTE' | 'PAGO' | 'FALHOU' | 'DEVOLVIDO' | 'INCERTO';
  detalhe: string;
  valorCentavos: number;
  moeda: string;
  referencia: string;
  endToEndId?: string | null;
  tarifaCobradaCentavos?: number;
};

export interface ProvedorPixSaida {
  readonly nome: NomeProvedorPixSaida;
  readonly modo: ModoProvedorPixSaida;
  readonly suportaTerceiros: boolean;
  readonly suportaMesmaTitularidade: boolean;
  readonly valorMinimoCentavos: number;
  readonly prazoEstimado: string;
  tarifaPrevistaCentavos(valorCentavos: number, mesmaTitularidade: boolean): number;
  criarTransferenciaPix(req: SolicitacaoPixSaida): Promise<RespostaEnvioPixSaida>;
  consultarTransferencia(loteId: string, transacaoId: string, esperado: { referencia: string; valorCentavos: number }): Promise<EstadoConsultaPixSaida>;
}

const MAPA_MP: Record<SolicitacaoPixSaida['tipoChave'], TipoChavePixPayout> = {
  EMAIL: 'EMAIL',
  TELEFONE: 'PHONE',
  CPF: 'CPF',
  CNPJ: 'CNPJ',
  ALEATORIA: 'PIX_CODE',
};

/** Adaptador oficial para Mercado Pago Payouts (POST /v1/payouts). */
export class AdaptadorMercadoPagoPayouts implements ProvedorPixSaida {
  readonly nome: NomeProvedorPixSaida = 'MERCADOPAGO_PAYOUTS';
  readonly suportaTerceiros = true;
  readonly suportaMesmaTitularidade = true;
  readonly valorMinimoCentavos = 100;
  readonly prazoEstimado = 'Instantâneo a poucos minutos após confirmação do Mercado Pago';

  constructor(
    private cliente: ClientePayoutsHttp,
    public readonly modo: ModoProvedorPixSaida,
  ) {}

  tarifaPrevistaCentavos(): number {
    return 0;
  }

  async criarTransferenciaPix(req: SolicitacaoPixSaida): Promise<RespostaEnvioPixSaida> {
    const r = await this.cliente.criarTransferenciaPix({
      repasseId: req.referenciaInterna,
      valorCentavos: req.valorCentavos,
      tipoChave: MAPA_MP[req.tipoChave],
      chavePix: req.chavePix,
      idempotencia: req.idempotencia,
      descricao: req.descricao,
    });
    return {
      provedor: this.nome,
      loteId: r.payoutId,
      transacaoId: r.transacaoId,
      statusInicial: 'ENVIADO',
      tarifaCobradaCentavos: 0,
      simulado: false,
    };
  }

  async consultarTransferencia(
    loteId: string,
    transacaoId: string,
    esperado: { referencia: string; valorCentavos: number },
  ): Promise<EstadoConsultaPixSaida> {
    const r = await this.cliente.obterTransacao(loteId, transacaoId);
    if (r.status === 'refunded' || r.detalhe === 'partially_refunded') {
      return { status: 'DEVOLVIDO', detalhe: r.detalhe || r.status, valorCentavos: r.valorCentavos, moeda: r.moeda, referencia: r.referencia };
    }
    const pago = conferirPayout(r, loteId, transacaoId, esperado.referencia, esperado.valorCentavos);
    if (pago) {
      return { status: 'PAGO', detalhe: r.detalhe, valorCentavos: r.valorCentavos, moeda: r.moeda, referencia: r.referencia };
    }
    if (['error', 'rejected', 'canceled'].includes(r.status)) {
      return { status: 'FALHOU', detalhe: `${r.status}/${r.detalhe}`, valorCentavos: r.valorCentavos, moeda: r.moeda, referencia: r.referencia };
    }
    return { status: 'PENDENTE', detalhe: `${r.status}/${r.detalhe}`, valorCentavos: r.valorCentavos, moeda: r.moeda, referencia: r.referencia };
  }
}

type BuscadorHttp = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
}>;

/**
 * Adaptador oficial para Asaas Transfers API (POST /v3/transfers).
 * Suporta Pix por chave a terceiros e mesma titularidade; usa externalReference para correlação.
 */
export class AdaptadorAsaasPixSaida implements ProvedorPixSaida {
  readonly nome: NomeProvedorPixSaida = 'ASAAS';
  readonly suportaTerceiros = true;
  readonly suportaMesmaTitularidade = true;
  readonly valorMinimoCentavos = 1;
  readonly prazoEstimado = 'Instantâneo após aprovação do Pix no Asaas';
  private base: string;

  constructor(
    private apiKey: string,
    public readonly modo: ModoProvedorPixSaida,
    private buscar: BuscadorHttp = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }),
    private tarifaPadraoCentavos = 0,
  ) {
    this.base = modo === 'PRODUCAO' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3';
  }

  tarifaPrevistaCentavos(): number {
    return this.tarifaPadraoCentavos;
  }

  async criarTransferenciaPix(req: SolicitacaoPixSaida): Promise<RespostaEnvioPixSaida> {
    const mapaTipo: Record<SolicitacaoPixSaida['tipoChave'], string> = {
      EMAIL: 'EMAIL', TELEFONE: 'PHONE', CPF: 'CPF', CNPJ: 'CNPJ', ALEATORIA: 'EVP',
    };
    const r = await this.buscar(`${this.base}/transfers`, {
      method: 'POST',
      headers: {
        access_token: this.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        value: Number((req.valorCentavos / 100).toFixed(2)),
        pixAddressKey: req.chavePix,
        pixAddressKeyType: mapaTipo[req.tipoChave],
        description: req.descricao,
        externalReference: req.idempotencia,
      }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) {
      throw new Error(`Asaas recusou a transferência Pix (HTTP ${r.status}): ${d?.errors?.[0]?.description ?? 'erro desconhecido'}`);
    }
    return {
      provedor: this.nome,
      loteId: String(d.id),
      transacaoId: String(d.id),
      endToEndId: d.endToEndIdentifier ?? null,
      statusInicial: d.status === 'DONE' ? 'PAGO' : 'ENVIADO',
      tarifaCobradaCentavos: Math.round(Number(d.transferFee ?? 0) * 100),
      simulado: false,
    };
  }

  async consultarTransferencia(
    _loteId: string,
    transacaoId: string,
    esperado: { referencia: string; valorCentavos: number },
  ): Promise<EstadoConsultaPixSaida> {
    const r = await this.buscar(`${this.base}/transfers/${encodeURIComponent(transacaoId)}`, {
      method: 'GET',
      headers: { access_token: this.apiKey },
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) return { status: 'INCERTO', detalhe: `HTTP ${r.status}`, valorCentavos: 0, moeda: 'BRL', referencia: '' };
    const valorCentavos = Math.round(Number(d.value ?? 0) * 100);
    if (valorCentavos !== esperado.valorCentavos) {
      throw new Error('Valor divergente na conciliação Asaas.');
    }
    const st = String(d.status ?? '').toUpperCase();
    return {
      status: st === 'DONE' ? 'PAGO' : ['FAILED', 'CANCELLED'].includes(st) ? 'FALHOU' : 'PENDENTE',
      detalhe: st,
      valorCentavos,
      moeda: 'BRL',
      referencia: String(d.externalReference ?? esperado.referencia),
      endToEndId: d.endToEndIdentifier ?? null,
      tarifaCobradaCentavos: Math.round(Number(d.transferFee ?? 0) * 100),
    };
  }
}

/**
 * Adaptador oficial para Efí Bank API Pix Cash-Out (PUT /v3/gn/pix/:idEnvio).
 * Escopos oficiais: `pix.send` (terceiros) e `gn.pix.sameownership.send` (mesma titularidade).
 * Em produção exige mTLS (certificado .p12/.pem) e OAuth2.
 */
export class AdaptadorEfiPixSaida implements ProvedorPixSaida {
  readonly nome: NomeProvedorPixSaida = 'EFI_BANK';
  readonly suportaTerceiros = true;
  readonly suportaMesmaTitularidade = true;
  readonly valorMinimoCentavos = 1;
  readonly prazoEstimado = 'Instantâneo via SPI/Pix após confirmação no webhook da Efí';
  private base: string;

  constructor(
    private obterAccessToken: () => Promise<string>,
    private chavePagador: string,
    public readonly modo: ModoProvedorPixSaida,
    private buscar: BuscadorHttp = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }),
  ) {
    this.base = modo === 'PRODUCAO' ? 'https://pix.api.efipay.com.br' : 'https://pix-h.api.efipay.com.br';
  }

  tarifaPrevistaCentavos(valorCentavos: number): number {
    // Tabela pública Efí PJ (consulta 28/12/2026): 1,19% com mínimo de R$ 0,50 (sujeito a negociação comercial).
    return this.modo === 'PRODUCAO' ? Math.max(50, Math.round((valorCentavos * 119) / 10000)) : 0;
  }

  async criarTransferenciaPix(req: SolicitacaoPixSaida): Promise<RespostaEnvioPixSaida> {
    const token = await this.obterAccessToken();
    const idEnvio = req.idempotencia.replace(/[^a-zA-Z0-9]/g, '').slice(0, 35);
    const caminho = req.mesmaTitularidade ? `/v2/gn/pix/${idEnvio}/same-ownership` : `/v3/gn/pix/${idEnvio}`;
    const r = await this.buscar(`${this.base}${caminho}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valor: (req.valorCentavos / 100).toFixed(2),
        pagador: { chave: req.chaveOrigem || this.chavePagador, infoPagador: req.descricao.slice(0, 140) },
        favorecido: { chave: req.chavePix },
      }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.e2eId) {
      throw new Error(`Efí recusou o envio Pix (HTTP ${r.status}): ${d?.mensagem ?? d?.nome ?? 'erro'}`);
    }
    return {
      provedor: this.nome,
      loteId: idEnvio,
      transacaoId: String(d.idEnvio ?? idEnvio),
      endToEndId: String(d.e2eId),
      statusInicial: d.status === 'REALIZADO' ? 'PAGO' : 'ENVIADO',
      tarifaCobradaCentavos: this.tarifaPrevistaCentavos(req.valorCentavos),
      simulado: false,
    };
  }

  async consultarTransferencia(
    loteId: string,
    _transacaoId: string,
    esperado: { referencia: string; valorCentavos: number },
  ): Promise<EstadoConsultaPixSaida> {
    const token = await this.obterAccessToken();
    const r = await this.buscar(`${this.base}/v2/gn/pix/enviados/id-envio/${encodeURIComponent(loteId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) return { status: 'INCERTO', detalhe: `HTTP ${r.status}`, valorCentavos: 0, moeda: 'BRL', referencia: '' };
    const valorCentavos = Math.round(Number(d.valor ?? 0) * 100);
    if (valorCentavos !== esperado.valorCentavos) throw new Error('Valor divergente na conciliação Efí.');
    const st = String(d.status ?? '').toUpperCase();
    return {
      status: st === 'REALIZADO' ? 'PAGO' : st === 'NAO_REALIZADO' ? 'FALHOU' : 'PENDENTE',
      detalhe: st,
      valorCentavos,
      moeda: 'BRL',
      referencia: esperado.referencia,
      endToEndId: d.endToEndId ?? null,
    };
  }
}

/**
 * Adaptador oficial para Banco Inter Empresas API Banking Pix (POST /banking/v2/pix).
 * Usa header obrigatório `x-id-idempotente` (UUID v4) e consulta em GET /banking/v2/pix/{codigoSolicitacao}.
 */
export class AdaptadorInterPixSaida implements ProvedorPixSaida {
  readonly nome: NomeProvedorPixSaida = 'BANCO_INTER';
  readonly suportaTerceiros = true;
  readonly suportaMesmaTitularidade = true;
  readonly valorMinimoCentavos = 1;
  readonly prazoEstimado = 'Instantâneo (ou após aprovação no Internet Banking PJ se exigida pela conta)';
  private base: string;

  constructor(
    private obterAccessToken: () => Promise<string>,
    public readonly modo: ModoProvedorPixSaida,
    private buscar: BuscadorHttp = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }),
  ) {
    this.base = modo === 'PRODUCAO' ? 'https://cdpj.partners.bancointer.com.br' : 'https://cdpj-sandbox.partners.uatinter.co';
  }

  tarifaPrevistaCentavos(): number {
    return 0;
  }

  async criarTransferenciaPix(req: SolicitacaoPixSaida): Promise<RespostaEnvioPixSaida> {
    const token = await this.obterAccessToken();
    const r = await this.buscar(`${this.base}/banking/v2/pix`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'x-id-idempotente': req.idempotencia,
      },
      body: JSON.stringify({
        valor: Number((req.valorCentavos / 100).toFixed(2)),
        descricao: req.descricao.slice(0, 140),
        destinatario: { tipo: 'CHAVE', chave: req.chavePix },
      }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.codigoSolicitacao) {
      throw new Error(`Banco Inter recusou o envio Pix (HTTP ${r.status}): ${d?.detail ?? d?.title ?? 'erro'}`);
    }
    return {
      provedor: this.nome,
      loteId: String(d.codigoSolicitacao),
      transacaoId: String(d.codigoSolicitacao),
      endToEndId: d.endToEndId ?? null,
      statusInicial: d.tipoRetorno === 'PAGAMENTO' ? 'PAGO' : 'ENVIADO',
      tarifaCobradaCentavos: 0,
      simulado: false,
    };
  }

  async consultarTransferencia(
    _loteId: string,
    transacaoId: string,
    esperado: { referencia: string; valorCentavos: number },
  ): Promise<EstadoConsultaPixSaida> {
    const token = await this.obterAccessToken();
    const r = await this.buscar(`${this.base}/banking/v2/pix/${encodeURIComponent(transacaoId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) return { status: 'INCERTO', detalhe: `HTTP ${r.status}`, valorCentavos: 0, moeda: 'BRL', referencia: '' };
    const valorCentavos = Math.round(Number(d.transacaoPix?.valor ?? 0) * 100);
    if (valorCentavos !== esperado.valorCentavos) throw new Error('Valor divergente na conciliação Inter.');
    const st = String(d.transacaoPix?.status ?? '').toUpperCase();
    return {
      status: st === 'EFETIVADO' || st === 'PAGO' ? 'PAGO' : ['REJEITADO', 'CANCELADO', 'ERRO'].includes(st) ? 'FALHOU' : 'PENDENTE',
      detalhe: st,
      valorCentavos,
      moeda: 'BRL',
      referencia: esperado.referencia,
      endToEndId: d.transacaoPix?.endToEnd ?? null,
    };
  }
}

export type ComportamentoSimulador = 'PAGO' | 'EM_CONCILIACAO' | 'FALHOU' | 'DEVOLVIDO' | 'ERRO_REDE';

/**
 * Simulador determinístico isolado para desenvolvimento e testes automatizados.
 * Todos os comprovantes são marcados explicitamente como "SIMULAÇÃO — SEM VALOR BANCÁRIO".
 */
export class ProvedorPixSaidaSimulado implements ProvedorPixSaida {
  readonly nome: NomeProvedorPixSaida = 'SIMULADOR_LOCAL';
  readonly modo: ModoProvedorPixSaida = 'SIMULADO';
  readonly suportaTerceiros = true;
  readonly suportaMesmaTitularidade = true;
  readonly valorMinimoCentavos = 100;
  readonly prazoEstimado = 'Simulação instantânea (sem valor bancário)';

  public tarifaCentavos = 0;
  public proximoComportamento: ComportamentoSimulador = 'PAGO';
  public envios = new Map<string, { req: SolicitacaoPixSaida; loteId: string; transacaoId: string; endToEndId: string; status: EstadoConsultaPixSaida['status'] }>();
  public porIdempotencia = new Map<string, RespostaEnvioPixSaida>();

  tarifaPrevistaCentavos(): number {
    return this.tarifaCentavos;
  }

  async criarTransferenciaPix(req: SolicitacaoPixSaida): Promise<RespostaEnvioPixSaida> {
    const ja = this.porIdempotencia.get(req.idempotencia);
    if (ja) return ja;

    const modo = this.proximoComportamento;
    if (modo === 'ERRO_REDE') {
      const loteId = `sim_lote_${randomUUID().slice(0, 8)}`;
      const transacaoId = `sim_tx_${randomUUID().slice(0, 8)}`;
      const endToEndId = `E00000000SIM${Date.now()}`;
      this.envios.set(transacaoId, { req, loteId, transacaoId, endToEndId, status: 'PENDENTE' });
      const err = new Error('Falha de rede simulada após envio; status incerto.');
      (err as any).respostaIncerta = true;
      (err as any).loteId = loteId;
      (err as any).transacaoId = transacaoId;
      throw err;
    }

    const loteId = `sim_lote_${randomUUID().slice(0, 8)}`;
    const transacaoId = `sim_tx_${randomUUID().slice(0, 8)}`;
    const endToEndId = `E00000000SIM${Date.now()}`;
    const statusConsulta: EstadoConsultaPixSaida['status'] =
      modo === 'FALHOU' ? 'FALHOU' : modo === 'DEVOLVIDO' ? 'DEVOLVIDO' : modo === 'EM_CONCILIACAO' ? 'PENDENTE' : 'PAGO';

    this.envios.set(transacaoId, { req, loteId, transacaoId, endToEndId, status: statusConsulta });
    const resposta: RespostaEnvioPixSaida = {
      provedor: this.nome,
      loteId,
      transacaoId,
      endToEndId,
      statusInicial: modo === 'PAGO' ? 'PAGO' : modo === 'EM_CONCILIACAO' ? 'EM_CONCILIACAO' : 'ENVIADO',
      tarifaCobradaCentavos: this.tarifaCentavos,
      simulado: true,
    };
    this.porIdempotencia.set(req.idempotencia, resposta);
    return resposta;
  }

  definirStatus(transacaoId: string, status: EstadoConsultaPixSaida['status']) {
    const item = this.envios.get(transacaoId);
    if (item) item.status = status;
  }

  async consultarTransferencia(
    _loteId: string,
    transacaoId: string,
    esperado: { referencia: string; valorCentavos: number },
  ): Promise<EstadoConsultaPixSaida> {
    const item = this.envios.get(transacaoId);
    if (!item) {
      return { status: 'INCERTO', detalhe: 'transacao_nao_encontrada', valorCentavos: 0, moeda: 'BRL', referencia: '' };
    }
    return {
      status: item.status,
      detalhe: item.status === 'PAGO' ? 'SIMULAÇÃO — SEM VALOR BANCÁRIO' : item.status,
      valorCentavos: item.req.valorCentavos,
      moeda: 'BRL',
      referencia: esperado.referencia,
      endToEndId: item.endToEndId,
      tarifaCobradaCentavos: this.tarifaCentavos,
    };
  }
}
