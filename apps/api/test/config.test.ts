import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../src/config';

const PRODUCAO_OK = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://exemplo',
  MERCADOPAGO_ACCESS_TOKEN: 'token-de-exemplo',
  MERCADOPAGO_WEBHOOK_SECRET: 'segredo-de-exemplo',
  URL_RETORNO_CHECKOUT: 'https://ilook.exemplo/pedido',
  URL_RETORNO_ASSINATURA: 'https://ilook.exemplo/minha-loja',
  TAXA_PAGAMENTO_ONLINE_BPS: '0',
  CHAVE_DADOS: Buffer.alloc(32, 1).toString('base64'),
};

test('ambiente e pagamentos exigem configuração explícita', () => {
  assert.throws(() => lerConfig({ NODE_ENV:'produçao' }), /NODE_ENV/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, MERCADOPAGO_ACCESS_TOKEN:'TEST-ficticio' }), /de teste/);
  const ativo = { REPASSES_AUTOMATICOS_HABILITADOS:'1' };
  assert.throws(() => lerConfig(ativo), /REPASSES_AUTOMATICOS/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK,...ativo }), /Payouts/);
  const comProvedor = { ...PRODUCAO_OK, MERCADOPAGO_PAYOUTS_ACCESS_TOKEN:'ficticio',
    MERCADOPAGO_PAYOUTS_PRIVATE_KEY:'exemplo', MERCADOPAGO_PAYOUTS_WEBHOOK_URL:'https://ilook.exemplo/payouts' };
  assert.equal(lerConfig(comProvedor).repassesAutomaticosHabilitados,false);
  assert.equal(lerConfig({ ...comProvedor, SAQUES_PIX_HABILITADOS:'1' }).repassesAutomaticosHabilitados,false);
  assert.equal(lerConfig({ ...comProvedor,...ativo }).saquesPixHabilitados,false);
  assert.equal(lerConfig({ ...comProvedor,...ativo }).repassesAutomaticosHabilitados,true);
});

test('produção: exige banco, Mercado Pago, URLs de retorno HTTPS e a tarifa online escrita de propósito', () => {
  const c = lerConfig(PRODUCAO_OK);
  assert.equal(c.ambiente, 'production');
  assert.equal(c.mpFicticio, false, 'nunca Mercado Pago fictício em produção');
  assert.equal(c.rotasDev, false, 'nunca rotas /dev em produção');

  assert.throws(() => lerConfig({ ...PRODUCAO_OK, DATABASE_URL: '' }), /DATABASE_URL/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, MERCADOPAGO_WEBHOOK_SECRET: '' }), /MERCADOPAGO_WEBHOOK_SECRET/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, URL_RETORNO_ASSINATURA: 'http://localhost:8081' }), /URL_RETORNO_ASSINATURA/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, URL_RETORNO_CHECKOUT: undefined }), /URL_RETORNO_CHECKOUT/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, TAXA_PAGAMENTO_ONLINE_BPS: undefined }), /TAXA_PAGAMENTO_ONLINE_BPS/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, URL_PUBLICA_API: 'http://algo.exemplo' }), /HTTPS/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, MERCADOPAGO_PAYOUTS_ACCESS_TOKEN: 'x' }), /Payouts/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, CHAVE_DADOS: undefined }), /CHAVE_DADOS/);
  assert.throws(() => lerConfig({ ...PRODUCAO_OK, CHAVE_DADOS: 'curta' }), /32 bytes/);
  assert.equal(c.proxiesConfiaveis, 1, 'produção: atrás de 1 proxy da hospedagem por padrão');
  assert.equal(lerConfig({}).proxiesConfiaveis, 0, 'desenvolvimento: não confia em cabeçalho de IP');

  // Desenvolvimento continua sem exigir nada.
  assert.equal(lerConfig({}).mpFicticio, true);
});

test('desenvolvimento: URL de retorno em branco no .env não vira endereço vazio para o Mercado Pago', () => {
  const c = lerConfig({ NODE_ENV: 'development', URL_RETORNO_CHECKOUT: '', URL_RETORNO_ASSINATURA: '  ', URL_PUBLICA_API: '' });
  assert.equal(c.urlRetornoAssinatura, '', 'não inventa nem reutiliza uma URL de checkout como retorno de assinatura');
  assert.equal(c.urlRetornoCheckout, '');
  assert.equal(c.urlPublicaApi, '');
  assert.equal(c.mpPayoutsWebhookUrl, '');
  assert.equal(lerConfig({ URL_RETORNO_CHECKOUT: 'https://ilook.exemplo/volta' }).urlRetornoAssinatura, '', 'retornos são independentes');
  assert.equal(lerConfig({ URL_RETORNO_ASSINATURA: 'https://ilook.exemplo/loja' }).urlRetornoAssinatura, 'https://ilook.exemplo/loja');
});

test('homologação: inicia sem Mercado Pago/URLs, exige banco e chave, e usa taxa zero por padrão', () => {
  const c = lerConfig({
    NODE_ENV: 'staging',
    DATABASE_URL: 'postgres://staging',
    CHAVE_DADOS: Buffer.alloc(32, 7).toString('base64'),
    SAQUES_PIX_HABILITADOS: '0',
  });
  assert.equal(c.ambiente, 'staging');
  assert.equal(c.mpFicticio, false, 'homologação nunca usa o provedor fictício');
  assert.equal(c.mpAccessToken, '');
  assert.equal(c.mpWebhookSecret, '');
  assert.equal(c.urlRetornoCheckout, '');
  assert.equal(c.urlRetornoAssinatura, '');
  assert.equal(c.taxaPagamentoOnlineBps, 0);
  assert.equal(c.saquesPixHabilitados, false);
  assert.equal(c.rotasDev, false);
  assert.throws(() => lerConfig({ NODE_ENV: 'staging', CHAVE_DADOS: Buffer.alloc(32).toString('base64') }), /DATABASE_URL/);
  assert.throws(() => lerConfig({ NODE_ENV: 'staging', DATABASE_URL: 'postgres://staging' }), /CHAVE_DADOS/);
  assert.throws(() => lerConfig({
    NODE_ENV: 'staging', DATABASE_URL: 'postgres://staging', CHAVE_DADOS: Buffer.alloc(32).toString('base64'),
    URL_RETORNO_ASSINATURA: 'http://localhost:8081',
  }), /URL_RETORNO_ASSINATURA/);
});

test('intervalo da conferência das mensalidades: 2 min por padrão, entre 1 e 60', () => {
  assert.equal(lerConfig({}).minutosConferenciaAssinatura, 2);
  assert.equal(lerConfig({ MINUTOS_CONFERENCIA_ASSINATURA: '' }).minutosConferenciaAssinatura, 2);
  assert.equal(lerConfig({ MINUTOS_CONFERENCIA_ASSINATURA: '5' }).minutosConferenciaAssinatura, 5);
  assert.throws(() => lerConfig({ MINUTOS_CONFERENCIA_ASSINATURA: '0' }), /MINUTOS_CONFERENCIA_ASSINATURA/);
  assert.throws(() => lerConfig({ MINUTOS_CONFERENCIA_ASSINATURA: 'abc' }), /MINUTOS_CONFERENCIA_ASSINATURA/);
});
