import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construirApp } from '../src/app';
import { conectarPGlite } from '../src/banco';
import { migrar } from '../src/banco/migrar';
import { lerConfig } from '../src/config';
import { prepararCofre } from '../src/cofre';
import { EnviadorPushDeTeste } from '../src/avisos/push';
import { gerarXSignature } from '../src/mercadopago/assinatura';
import { ClienteMercadoPagoFicticio, ClienteMercadoPagoHttp } from '../src/mercadopago/cliente';
import { criarPedido } from '../src/servicos/pedidos';
import { iniciarAssinatura } from '../src/servicos/assinaturas';

test('homologação inicia sem Mercado Pago, aplica migrações e mantém pagamentos protegidos', async (t) => {
  const config = lerConfig({
    NODE_ENV: 'staging',
    DATABASE_URL: 'postgres://staging.invalid/ilook',
    CHAVE_DADOS: Buffer.alloc(32, 9).toString('base64'),
    SAQUES_PIX_HABILITADOS: '0',
  });
  assert.equal(config.mpFicticio, false);
  prepararCofre(config);
  const banco = await conectarPGlite();
  t.after(async () => banco.fechar());
  const migracoes = await migrar(banco);
  assert.ok(migracoes.length > 0, 'as migrações rodam antes da API aceitar tráfego');

  const mp = new ClienteMercadoPagoHttp(config.mpAccessToken);
  await assert.rejects(
    () => construirApp({ banco, mp: new ClienteMercadoPagoFicticio(), push: new EnviadorPushDeTeste(), config }),
    /Mercado Pago fictício não pode ser usado em homologação\/produção/,
  );
  const app = await construirApp({ banco, mp, push: new EnviadorPushDeTeste(), config });
  t.after(async () => app.close());

  const pronto = await app.inject({ method: 'GET', url: '/pronto' });
  assert.equal(pronto.statusCode, 200);
  assert.deepEqual(pronto.json(), { ok: true });

  const semChave = await app.inject({
    method: 'POST', url: '/webhooks/mercadopago?data.id=payment-test&type=payment',
    payload: { type: 'payment', data: { id: 'payment-test' } },
  });
  assert.equal(semChave.statusCode, 503, 'webhook fica bloqueado enquanto não há segredo');
  assert.match(semChave.json().erro, /MERCADOPAGO_WEBHOOK_SECRET/);

  // Fixture efêmera somente para provar os dois caminhos de validação; não é credencial de serviço.
  config.mpWebhookSecret = 'fixture-apenas-teste';
  const assinaturaInvalida = await app.inject({
    method: 'POST', url: '/webhooks/mercadopago?data.id=payment-test&type=payment',
    headers: { 'x-request-id': 'req-test', 'x-signature': 'ts=1,v1=inválida' },
    payload: { type: 'payment', data: { id: 'payment-test' } },
  });
  assert.equal(assinaturaInvalida.statusCode, 401, 'segredo presente não dispensa assinatura válida');

  const assinaturaValidaSemToken = await app.inject({
    method: 'POST', url: '/webhooks/mercadopago?data.id=payment-test&type=payment',
    headers: { 'x-request-id': 'req-test', 'x-signature': gerarXSignature('payment-test', 'req-test', config.mpWebhookSecret) },
    payload: { type: 'payment', data: { id: 'payment-test' } },
  });
  assert.equal(assinaturaValidaSemToken.statusCode, 503, 'não consulta/processa evento sem Access Token');
  assert.match(assinaturaValidaSemToken.json().erro, /MERCADOPAGO_ACCESS_TOKEN/);

  await assert.rejects(
    () => criarPedido({ mp, config } as any, {} as any, { lojaId: '00000000-0000-4000-8000-000000000001', pagamento: 'PIX' }),
    (erro: any) => erro.status === 503 && /MERCADOPAGO_ACCESS_TOKEN/.test(erro.message),
  );
  config.mpAccessToken = 'fixture-apenas-teste';
  config.mpWebhookSecret = '';
  await assert.rejects(
    () => criarPedido({ mp, config } as any, {} as any, { lojaId: '00000000-0000-4000-8000-000000000001', pagamento: 'PIX' }),
    (erro: any) => erro.status === 503 && /MERCADOPAGO_WEBHOOK_SECRET/.test(erro.message),
  );

  config.mpAccessToken = 'fixture-apenas-teste';
  config.mpWebhookSecret = 'fixture-apenas-teste';
  const bancoAssinatura = {
    query: async (sql: string) => sql.startsWith('select * from lojas')
      ? [{ id: '00000000-0000-4000-8000-000000000001', situacao: 'APROVADA', plano: 'ESSENCIAL' }]
      : [],
  };
  await assert.rejects(
    () => iniciarAssinatura({ banco: bancoAssinatura as any, mp, config }, 'usuario-teste'),
    (erro: any) => erro.status === 503 && /URL_RETORNO_ASSINATURA HTTPS/.test(erro.message),
  );

  config.mpAccessToken = '';
  await assert.rejects(
    () => iniciarAssinatura({ banco: {} as any, mp, config }, 'usuario-inexistente'),
    (erro: any) => erro.status === 503 && /MERCADOPAGO_ACCESS_TOKEN/.test(erro.message),
  );

  const rotaDev = await app.inject({ method: 'POST', url: '/dev/pagar/00000000-0000-4000-8000-000000000001' });
  assert.equal(rotaDev.statusCode, 404, 'rotas de desenvolvimento não ficam disponíveis em staging');
});
