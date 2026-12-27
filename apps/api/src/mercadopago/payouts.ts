import { sign } from 'node:crypto';
import { ErroMercadoPago } from './cliente';

export type TipoChavePixPayout = 'EMAIL' | 'PHONE' | 'CPF' | 'CNPJ' | 'PIX_CODE';
export type EstadoTransacaoPayout = {
  id: string; payoutId: string; status: string; detalhe: string;
  referencia: string; moeda: string; valorCentavos: number;
};

// A confirmação precisa identificar a mesma transferência, inclusive em caso de falha.
export function conferirPayout(r: EstadoTransacaoPayout, lote: string, transacao: string, referencia: string, valor: number) {
  if (r.id !== transacao || r.payoutId !== lote || r.referencia !== referencia ||
      r.moeda !== 'BRL' || !Number.isSafeInteger(valor) || valor < 100 || r.valorCentavos !== valor) {
    throw new Error('Dados divergentes na conciliação do Pix. Mantido para conferência.');
  }
  // processed/approved confirma processamento, success/in_progress ainda aguarda crédito.
  return r.status === 'success' && r.detalhe === 'accredited';
}

type Buscador = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
}>;

/** Cliente isolado: Payouts usa uma aplicação e credenciais próprias do Mercado Pago. */
export class ClientePayoutsHttp {
  constructor(
    private accessToken: string,
    private ambiente: 'development' | 'test' | 'production',
    private privateKey: string,
    private webhookUrl: string,
    private buscar: Buscador = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) }),
    private base = 'https://api.mercadopago.com',
  ) {}

  private async chamar(metodo: string, caminho: string, body?: unknown, idempotencia?: string) {
    const textoBody = body === undefined ? undefined : JSON.stringify(body);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.accessToken}`,
      'Content-Type': 'application/json',
    };
    if (idempotencia) headers['X-Idempotency-Key'] = idempotencia;
    if (this.ambiente === 'production') {
      if (!this.privateKey) throw new Error('Payouts em produção requer a chave privada Ed25519.');
      headers['X-enforce-signature'] = 'true';
      headers['X-signature'] = sign(null, Buffer.from(textoBody ?? ''), this.privateKey).toString('base64');
    } else {
      headers['X-enforce-signature'] = 'false';
      headers['X-test-token'] = 'true';
    }
    const r = await this.buscar(`${this.base}${caminho}`, { method: metodo, headers, body: textoBody });
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw new ErroMercadoPago(r.status, dados);
    return dados;
  }

  async criarTransferenciaPix(e: {
    repasseId: string;
    valorCentavos: number;
    tipoChave: TipoChavePixPayout;
    chavePix: string;
    idempotencia: string;
    /** Texto da transferência (ex.: "Repasse loja Ilook" ou "Entrega Ilook"). */
    descricao?: string;
  }): Promise<{ payoutId: string; transacaoId: string }> {
    if (!this.webhookUrl.startsWith('https://')) throw new Error('MERCADOPAGO_PAYOUTS_WEBHOOK_URL deve ser uma URL HTTPS pública.');
    if (e.valorCentavos < 100) throw new Error('O Mercado Pago exige repasse mínimo de R$ 1,00 por transferência.');
    const valor = (e.valorCentavos / 100).toFixed(2);
    const d = await this.chamar(
      'POST',
      '/v1/payouts',
      {
        external_reference: `ilook_${e.repasseId}`,
        config: { notification_url: this.webhookUrl },
        description: 'Repasse Ilook',
        transactions: [
          {
            description: e.descricao ?? 'Repasse loja Ilook',
            type: 'pix',
            pix: { type: e.tipoChave, chave: e.chavePix },
            amount: { currency: 'BRL', value: Number(valor) },
            external_reference: e.repasseId,
          },
        ],
      },
      e.idempotencia,
    );
    const transacao = Array.isArray(d?.transactions) ? d.transactions[0] : null;
    if (!d?.id || !transacao?.id) throw new Error('O Mercado Pago aceitou a solicitação sem devolver os IDs do repasse. A tentativa ficou pendente de conciliação.');
    return { payoutId: String(d.id), transacaoId: String(transacao.id) };
  }

  async obterTransacao(payoutId: string, transacaoId: string): Promise<EstadoTransacaoPayout> {
    const d = await this.chamar(
      'GET',
      `/v1/payouts/${encodeURIComponent(payoutId)}/transactions/${encodeURIComponent(transacaoId)}`,
    );
    const partes = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(d?.amount?.value ?? ''));
    return {
      id: String(d.id ?? ''),
      payoutId: String(d.payout?.id ?? d.payout_id ?? payoutId),
      referencia: String(d.external_reference ?? ''),
      moeda: String(d.amount?.currency ?? ''),
      valorCentavos: partes ? Number(partes[1]) * 100 + Number((partes[2] ?? '').padEnd(2,'0')) : NaN,
      status: String(d.status ?? 'unknown'),
      detalhe: String(d.status_detail ?? ''),
    };
  }

}
