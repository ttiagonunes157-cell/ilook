import { sign } from 'node:crypto';
import { ErroMercadoPago } from './cliente';

export type TipoChavePixPayout = 'EMAIL' | 'PHONE' | 'CPF' | 'CNPJ' | 'PIX_CODE';
export type EstadoTransacaoPayout = { id: string; payoutId: string; status: string; detalhe: string };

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
    private buscar: Buscador = (url, init) => fetch(url, init),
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
    return {
      id: String(d.id ?? transacaoId),
      payoutId: String(d.payout?.id ?? payoutId),
      status: String(d.status ?? 'unknown'),
      detalhe: String(d.status_detail ?? ''),
    };
  }

}
