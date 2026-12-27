/**
 * Configuração lida das variáveis de ambiente. Nenhuma chave fica no código.
 * Modelo de cada variável em apps/api/.env.example.
 */
export type Ambiente = 'development' | 'test' | 'staging' | 'production';

export type Config = {
  recursos: { reservas: boolean; foto: boolean; feed: boolean; rewards: boolean; cashback: false };
  ambiente: Ambiente;
  porta: number;
  /** Vazio = banco PostgreSQL embutido (PGlite), gravado em pastaDadosLocais. Só para desenvolvimento. */
  databaseUrl: string;
  pastaDadosLocais: string;
  mpAccessToken: string;
  mpWebhookSecret: string;
  mpPayoutsAccessToken: string;
  mpPayoutsPrivateKey: string;
  mpPayoutsWebhookUrl: string;
  /** Saques por Pix ficam desligados por padrão e só podem ser ativados em produção. */
  saquesPixHabilitados: boolean;
  repassesAutomaticosHabilitados: boolean;
  /** URL pública da API para configurar callbacks dos repasses. */
  urlPublicaApi: string;
  urlRetornoAssinatura: string;
  taxaPagamentoOnlineBps: number;
  diasToleranciaAssinatura: number;
  /** De quanto em quanto tempo (minutos) o servidor confere no Mercado Pago as mensalidades ainda não ativas. */
  minutosConferenciaAssinatura: number;
  /** Sem token do Mercado Pago, só desenvolvimento/testes usam cliente fictício; staging/prod ficam sem pagamentos. */
  mpFicticio: boolean;
  /** Para onde o Checkout Pro devolve o cliente depois de pagar com cartão. */
  urlRetornoCheckout: string;
  origensPermitidas: string[];
  prazoRepasseDias: number;
  minutosParaPagarPix: number;
  /** Rotas /dev/* (simular etapas sem entregador). Nunca em produção. */
  rotasDev: boolean;
  /** Chave mestra dos dados cifrados (CPF, celular, conta...). Obrigatória em produção. */
  chaveDados: Buffer | null;
  /**
   * Quantos proxies da hospedagem ficam na frente do servidor (para achar o IP real de quem chama).
   * 0 = nenhum (o IP é o da conexão). Nunca confiar em todos: senão qualquer um inventa o IP no cabeçalho.
   */
  proxiesConfiaveis: number;
  /** Certificado (PEM) do PostgreSQL, quando a hospedagem usa um certificado próprio. */
  bancoCertificado: string;
  /** Exceção de homologação. Produção exige verificar o certificado. */
  bancoSemConferirCertificado: boolean;
  /** Chave do Google Maps (Geocoding + Routes). Vazia = taxa por distância só com pontos já conhecidos. */
  googleMapsChave: string;
  googleClienteWeb: string;
  googleClientesAndroid: string[];
  /** Aplicativo único do iLook no Melhor Envio; os tokens OAuth dos lojistas ficam cifrados no banco. */
  melhorEnvioClientId: string;
  melhorEnvioClientSecret: string;
  melhorEnvioRedirectUri: string;
  melhorEnvioAmbiente: 'sandbox' | 'production';
  melhorEnvioUserAgent: string;
};

/** Segredo fixo SÓ para desenvolvimento e testes, com o Mercado Pago fictício. */
export const SEGREDO_WEBHOOK_DESENVOLVIMENTO = 'segredo-de-desenvolvimento-ilook-nao-usar-em-producao';

/** Variável em branco no .env (ex.: "URL_RETORNO_CHECKOUT=") conta como não preenchida. */
function preenchida(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

export function lerConfig(env: Record<string, string | undefined> = process.env): Config {
  if (env.NODE_ENV && !['development','test','staging','production'].includes(env.NODE_ENV)) {
    throw new Error('NODE_ENV inválido. Escolha development, test, staging ou production.');
  }
  const ambiente = (env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'staging' ? 'staging' : env.NODE_ENV === 'test' ? 'test' : 'development') as Ambiente;
  const producao = ambiente === 'production';
  const homologacao = ambiente === 'staging';
  const ambienteSeguro = producao || homologacao;
  const mpAccessToken = env.MERCADOPAGO_ACCESS_TOKEN ?? '';
  const mpFicticio = !ambienteSeguro && !mpAccessToken;

  const ativo = (chave: string) => env[chave] === '1' || (ambiente === 'test' && env[chave] == null);
  const config: Config = {
    recursos: {
      reservas: ativo('ILOOK_RESERVAS'), foto: ativo('ILOOK_BUSCA_FOTO'),
      feed: ativo('ILOOK_FEED'), rewards: ativo('ILOOK_REWARDS'), cashback: false,
    },
    ambiente,
    porta: Number(env.PORT ?? 3333),
    databaseUrl: env.DATABASE_URL ?? '',
    pastaDadosLocais: env.PASTA_DADOS_LOCAIS ?? './.dados-locais',
    mpAccessToken,
    mpWebhookSecret: env.MERCADOPAGO_WEBHOOK_SECRET || (mpFicticio ? SEGREDO_WEBHOOK_DESENVOLVIMENTO : ''),
    mpPayoutsAccessToken: env.MERCADOPAGO_PAYOUTS_ACCESS_TOKEN ?? '',
    mpPayoutsPrivateKey: (env.MERCADOPAGO_PAYOUTS_PRIVATE_KEY ?? '').replace(/\\n/g, '\n'),
    mpPayoutsWebhookUrl:
      preenchida(env.MERCADOPAGO_PAYOUTS_WEBHOOK_URL) ??
      (preenchida(env.URL_PUBLICA_API) ? `${preenchida(env.URL_PUBLICA_API)!.replace(/\/+$/, '')}/webhooks/mercadopago/payouts` : ''),
    saquesPixHabilitados: env.SAQUES_PIX_HABILITADOS === '1',
    repassesAutomaticosHabilitados: env.REPASSES_AUTOMATICOS_HABILITADOS === '1',
    urlPublicaApi: preenchida(env.URL_PUBLICA_API) ?? '',
    // URLs de retorno são destinos da aplicação (não webhooks); só usamos valores informados explicitamente.
    urlRetornoAssinatura: preenchida(env.URL_RETORNO_ASSINATURA) ?? '',
    taxaPagamentoOnlineBps: Number(env.TAXA_PAGAMENTO_ONLINE_BPS ?? 0),
    diasToleranciaAssinatura: Number(env.DIAS_TOLERANCIA_ASSINATURA ?? 7),
    minutosConferenciaAssinatura: Number(preenchida(env.MINUTOS_CONFERENCIA_ASSINATURA) ?? 2),
    mpFicticio,
    urlRetornoCheckout: preenchida(env.URL_RETORNO_CHECKOUT) ?? '',
    origensPermitidas: (env.ORIGENS_PERMITIDAS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    prazoRepasseDias: Number(env.PRAZO_REPASSE_DIAS ?? 0),
    minutosParaPagarPix: Number(env.MINUTOS_PARA_PAGAR_PIX ?? 30),
    rotasDev: (ambiente === 'development' || ambiente === 'test') && env.ROTAS_DEV !== '0',
    chaveDados: preenchida(env.CHAVE_DADOS) ? Buffer.from(preenchida(env.CHAVE_DADOS)!, 'base64') : null,
    proxiesConfiaveis: Number(preenchida(env.PROXIES_CONFIAVEIS) ?? (ambienteSeguro ? 1 : 0)),
    bancoCertificado: (preenchida(env.DATABASE_CA_CERT) ?? '').replace(/\\n/g, '\n'),
    bancoSemConferirCertificado: env.DATABASE_SSL_SEM_VERIFICAR === '1',
    googleMapsChave: preenchida(env.GOOGLE_MAPS_API_KEY) ?? '',
    googleClienteWeb: preenchida(env.GOOGLE_OAUTH_WEB_CLIENT_ID) ?? '',
    googleClientesAndroid: (env.GOOGLE_OAUTH_ANDROID_CLIENT_IDS ?? '').split(',').map(x=>x.trim()).filter(Boolean),
    melhorEnvioClientId: preenchida(env.MELHOR_ENVIO_CLIENT_ID) ?? '',
    melhorEnvioClientSecret: preenchida(env.MELHOR_ENVIO_CLIENT_SECRET) ?? '',
    melhorEnvioRedirectUri: preenchida(env.MELHOR_ENVIO_REDIRECT_URI) ?? '',
    melhorEnvioAmbiente: env.MELHOR_ENVIO_AMBIENTE === 'production' ? 'production' : 'sandbox',
    melhorEnvioUserAgent: preenchida(env.MELHOR_ENVIO_USER_AGENT) ?? '',
  };

  if (ambienteSeguro) {
    const faltando = [
      !config.databaseUrl && 'DATABASE_URL',
    ].filter(Boolean);
    if (producao) {
      if (config.databaseUrl) {
        let db: URL;
        try { db = new URL(config.databaseUrl); }
        catch { throw new Error('DATABASE_URL inválida. Confira a conexão PostgreSQL.'); }
        // O driver também interpreta opções na URL. Não permitir que substituam a política do pool.
        const modos = db.searchParams.getAll('sslmode');
        const parametroInseguro = [...db.searchParams.keys()].some(k =>
          /^(ssl|uselibpqcompat|host$)/i.test(k) && k !== 'sslmode');
        if (!['postgres:', 'postgresql:'].includes(db.protocol) || !db.hostname ||
            config.bancoSemConferirCertificado || parametroInseguro || modos.length > 1 ||
            modos.some(m => !['require','verify-full'].includes(m)) ||
            (modos.length && !/[?&]sslmode=(require|verify-full)(&|$)/.test(config.databaseUrl))) {
          throw new Error('Produção exige TLS com verificação do certificado PostgreSQL. Confira DATABASE_URL e DATABASE_CA_CERT.');
        }
      }
      if (!config.mpAccessToken) faltando.push('MERCADOPAGO_ACCESS_TOKEN');
      if (/^TEST-/i.test(config.mpAccessToken.trim())) throw new Error('MERCADOPAGO_ACCESS_TOKEN de teste não pode ser usado em produção.');
      if (!config.mpWebhookSecret) faltando.push('MERCADOPAGO_WEBHOOK_SECRET');
    }
    if (!config.chaveDados) faltando.push('CHAVE_DADOS');
    if (faltando.length) throw new Error(`Faltam variáveis de ambiente para ${homologacao ? 'homologação' : 'produção'}: ${faltando.join(', ')}`);
    // Em produção, ambos os retornos são obrigatórios. Em staging podem ficar
    // vazios até o domínio existir, mas qualquer URL configurada deve ser HTTPS.
    const retornos: { nome: string; valor: string | undefined; obrigatoria: boolean }[] = [
      { nome: 'URL_RETORNO_CHECKOUT', valor: env.URL_RETORNO_CHECKOUT, obrigatoria: producao },
      { nome: 'URL_RETORNO_ASSINATURA', valor: env.URL_RETORNO_ASSINATURA, obrigatoria: producao },
    ].filter(({ valor, obrigatoria }) => (obrigatoria && !preenchida(valor)) || (preenchida(valor) !== undefined && !preenchida(valor)!.startsWith('https://')));
    if (retornos.length) {
      throw new Error(`Em ${homologacao ? 'homologação' : 'produção'}, defina com https:// as URLs de retorno: ${retornos.map(({ nome }) => nome).join(', ')}`);
    }
    if (config.urlPublicaApi && !config.urlPublicaApi.startsWith('https://')) throw new Error('URL_PUBLICA_API precisa ser HTTPS em homologação/produção.');
    // Staging começa sem taxa comercial; produção exige a decisão explícita do negócio.
    if (producao && (env.TAXA_PAGAMENTO_ONLINE_BPS === undefined || env.TAXA_PAGAMENTO_ONLINE_BPS.trim() === '')) {
      throw new Error('Em produção, defina TAXA_PAGAMENTO_ONLINE_BPS de propósito.');
    }
    if (homologacao && (config.mpPayoutsAccessToken || config.saquesPixHabilitados)) {
      throw new Error('Não configure credenciais de Payouts nem habilite saques Pix em homologação.');
    }
    if (producao && config.mpPayoutsAccessToken && (!config.mpPayoutsPrivateKey || !config.mpPayoutsWebhookUrl)) {
      throw new Error('Payouts em produção exige MERCADOPAGO_PAYOUTS_PRIVATE_KEY e MERCADOPAGO_PAYOUTS_WEBHOOK_URL.');
    }
    if (producao && config.mpPayoutsAccessToken && !config.mpPayoutsWebhookUrl.startsWith('https://')) {
      throw new Error('MERCADOPAGO_PAYOUTS_WEBHOOK_URL precisa ser HTTPS em produção.');
    }
    if (producao && config.saquesPixHabilitados && (!config.mpPayoutsAccessToken || !config.mpPayoutsWebhookUrl.startsWith('https://'))) {
      throw new Error('SAQUES_PIX_HABILITADOS exige credenciais autorizadas de Payouts e webhook HTTPS.');
    }
    if ([config.melhorEnvioClientId, config.melhorEnvioClientSecret, config.melhorEnvioRedirectUri].some(Boolean) &&
        (!config.melhorEnvioClientId || !config.melhorEnvioClientSecret || !config.melhorEnvioRedirectUri.startsWith('https://'))) {
      throw new Error('Melhor Envio em homologação/produção exige Client ID, Client Secret e callback HTTPS configurados.');
    }
    if (homologacao && config.melhorEnvioAmbiente !== 'sandbox') {
      throw new Error('Em homologação, use MELHOR_ENVIO_AMBIENTE=sandbox.');
    }
    if (producao && config.melhorEnvioAmbiente !== 'production' && config.melhorEnvioClientId) {
      throw new Error('Em produção, defina MELHOR_ENVIO_AMBIENTE=production para usar o aplicativo real do Melhor Envio.');
    }
  }
  if (!producao && config.saquesPixHabilitados) throw new Error('Saques Pix reais só podem ser habilitados em produção.');
  if (config.repassesAutomaticosHabilitados && (!producao || !config.mpPayoutsAccessToken.trim())) {
    throw new Error('REPASSES_AUTOMATICOS_HABILITADOS exige produção e credenciais autorizadas de Payouts.');
  }
  if (!Number.isInteger(config.taxaPagamentoOnlineBps) || config.taxaPagamentoOnlineBps < 0 || config.taxaPagamentoOnlineBps > 10000) {
    throw new Error('TAXA_PAGAMENTO_ONLINE_BPS deve ser um inteiro entre 0 e 10000.');
  }
  if (!Number.isInteger(config.diasToleranciaAssinatura) || config.diasToleranciaAssinatura < 0 || config.diasToleranciaAssinatura > 30) {
    throw new Error('DIAS_TOLERANCIA_ASSINATURA deve ser um inteiro entre 0 e 30.');
  }
  if (config.chaveDados && config.chaveDados.length !== 32) {
    throw new Error('CHAVE_DADOS precisa ser 32 bytes em base64 (gere com: node -e "console.log(crypto.randomBytes(32).toString(\'base64\'))").');
  }
  if (!Number.isInteger(config.proxiesConfiaveis) || config.proxiesConfiaveis < 0 || config.proxiesConfiaveis > 5) {
    throw new Error('PROXIES_CONFIAVEIS deve ser um inteiro entre 0 e 5.');
  }
  if (!Number.isInteger(config.minutosConferenciaAssinatura) || config.minutosConferenciaAssinatura < 1 || config.minutosConferenciaAssinatura > 60) {
    throw new Error('MINUTOS_CONFERENCIA_ASSINATURA deve ser um inteiro entre 1 e 60.');
  }
  return config;
}
