import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import type { Banco, Linha } from './banco';
import type { Config } from './config';
import { cofrePronto } from './cofre';
import { ErroHttp, naoAutenticado, naoEncontrado, proibido } from './erros';
import { Limitador } from './limites';
import { criarServicoMapas, type ServicoMapas } from './mapas';
import { calcularFrete } from './servicos/frete';
import { errosDoFormulario, REGRAS_ENDERECO, semErros } from '@ilook/shared';
import { assinaturaValida, gerarXSignature } from './mercadopago/assinatura';
import { registrarRetornosMercadoPago } from './mercadopago/retornos';
import { registrarPaginasConta } from './rotas/conta-web';
import { registrarReservas } from './servicos/reservas';
import { registrarFeed, atribuirFeed } from './servicos/feed';
import { registrarBuscaVisual } from './servicos/busca-visual';
import { registrarRewards } from './rotas/rewards';
import { ClienteMercadoPagoFicticio, ErroMercadoPago, tipoDaCobranca, type ClienteMercadoPago } from './mercadopago/cliente';
import { listarNotificacoes, marcarNotificacaoLida, registrarAparelho, removerAparelho, tokenValido, type EnviadorPush } from './avisos/push';
import * as contas from './servicos/contas';
import * as google from './servicos/google';
import { conciliar } from './servicos/conciliacao';
import * as entregadores from './servicos/entregadores';
import * as imagens from './servicos/imagens';
import * as lojas from './servicos/lojas';
import * as pedidos from './servicos/pedidos';
import * as assinaturas from './servicos/assinaturas';
import * as aceites from './servicos/aceites';
import * as repasses from './servicos/repasses';
import * as extras from './servicos/extras';
import * as geografia from './servicos/geografia';
import * as melhorEnvio from './logistica/melhor-envio';
import * as saques from './servicos/saques';
import * as operacoesCidade from './servicos/operacao-cidades';
import * as operacaoPiloto from './servicos/operacao-piloto';
import * as operacaoAvancada from './servicos/operacao-avancada';
import * as tesouraria from './servicos/tesouraria-v7';
import {
  AdaptadorMercadoPagoPayouts,
  ProvedorPixSaidaSimulado,
  type ProvedorPixSaida,
} from './pagamentos/provedor-pix-saida';

declare module 'fastify' {
  interface FastifyRequest {
    usuario: Linha | null;
    rawBody: string | null;
  }
}

export type Dependencias = {
  banco: Banco;
  mp: ClienteMercadoPago;
  payouts?: pedidos.Contexto['payouts'];
  provedorPix?: ProvedorPixSaida | null;
  simuladorPix?: ProvedorPixSaidaSimulado;
  push: EnviadorPush;
  config: Config;
  mapas?: ServicoMapas;
  googleTeste?: google.Verificador;
  logger?: boolean;
};

/** Fotos chegam em base64 (cerca de 1,33× o tamanho do arquivo). */
const LIMITE_FOTO = { bodyLimit: 3_000_000 };

const tokenDe = (req: FastifyRequest) => {
  const h = req.headers.authorization ?? '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
};

const MINUTO = 60_000;

/** Respostas da API não podem virar página, ser embutidas em outro site nem ficar em cache. */
const CABECALHOS_SEGURANCA = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

/** Valores repetidos na URL (?q=a&q=b) viram listas; aqui só o primeiro vale (evita erros e truques). */
function achatarQuery(query: unknown) {
  if (!query || typeof query !== 'object') return;
  for (const [k, v] of Object.entries(query as Record<string, unknown>)) {
    if (Array.isArray(v)) (query as Record<string, unknown>)[k] = v[0];
    else if (v && typeof v === 'object') delete (query as Record<string, unknown>)[k];
  }
}

export async function construirApp({ banco, mp, payouts, provedorPix, simuladorPix, push, config, mapas, googleTeste, logger = false }: Dependencias): Promise<FastifyInstance> {
  const ambienteSeguro = config.ambiente === 'production' || config.ambiente === 'staging';
  if (ambienteSeguro && mp.ficticio) throw new Error('Mercado Pago fictício não pode ser usado em homologação/produção.');
  if (!cofrePronto()) throw new Error('Configure o cofre de dados (prepararCofre) antes de subir a API.');

  const app = Fastify({
    // Os retornos de pagamento e OAuth incluem identificadores e códigos na query string.
    logger: logger ? {
      serializers: {
        req: (req: FastifyRequest) => ({ method: req.method, url: req.url.split('?', 1)[0] }),
      },
    } : false,
    // Só confia no IP informado pelos proxies da hospedagem; o resto do cabeçalho X-Forwarded-For é ignorado.
    // (função do proxy-addr: confia só nos N primeiros saltos a partir da conexão).
    trustProxy: config.proxiesConfiaveis > 0 ? (_endereco: string, salto: number) => salto < config.proxiesConfiaveis : false,
    bodyLimit: 1_000_000,
    // JSON com "__proto__" ou "constructor" é recusado (tentativa de poluir objetos do servidor).
    onProtoPoisoning: 'error',
    onConstructorPoisoning: 'error',
  });
  // Mantém o texto original para validar o HMAC do Melhor Envio antes de confiar no JSON parseado.
  app.decorateRequest('rawBody', null);
  app.removeContentTypeParser('application/json');
  const lerJsonSeguro = app.getDefaultJsonParser('error', 'error');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, corpo, concluir) => {
    const bruto=typeof corpo==='string'?corpo:corpo.toString('utf8');
    if (req.routeOptions.url === '/webhooks/melhor-envio') req.rawBody = bruto;
    lerJsonSeguro(req, bruto, concluir);
  });
  const ctx: pedidos.Contexto = { banco, mp, payouts, push, config, log: app.log, mapas: mapas ?? criarServicoMapas(config.googleMapsChave) };
  const provedorPixEfetivo: ProvedorPixSaida | null =
    provedorPix ??
    (payouts ? new AdaptadorMercadoPagoPayouts(payouts, config.ambiente === 'production' ? 'PRODUCAO' : 'SANDBOX') : null);
  const simuladorEfetivo = simuladorPix ?? new ProvedorPixSaidaSimulado();
  const ctxTesouraria: tesouraria.ContextoTesouraria = {
    banco,
    config,
    provedorPix: provedorPixEfetivo,
    simulador: simuladorEfetivo,
    log: app.log,
  };

  await app.register(cors, {
    origin: ambienteSeguro ? config.origensPermitidas : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });

  app.decorateRequest('usuario', null);
  // Recusa uploads sem sessão antes de carregar o JSON de mídia na memória.
  app.addHook('onRequest', async (req) => {
    if (req.method !== 'POST' || !['/minha-loja/feed','/busca/foto'].includes(req.routeOptions.url ?? '')) return;
    req.usuario = await contas.usuarioDoToken(banco, tokenDe(req));
    if (!req.usuario) throw naoAutenticado();
    if (req.routeOptions.url === '/minha-loja/feed') {
      const [loja] = await banco.query("select id from lojas where dono_id=$1 and situacao='APROVADA'", [req.usuario.id]);
      if (!loja) throw proibido('É preciso ser titular de uma loja aprovada.');
    }
  });
  app.addHook('preValidation', async (req) => achatarQuery(req.query));
  app.addHook('preHandler', async (req) => {
    if (req.url === '/saude' || req.url === '/pronto') return;
    if (!req.usuario) req.usuario = await contas.usuarioDoToken(banco, tokenDe(req));
  });
  app.addHook('onSend', async (_req, reply, corpo) => {
    for (const [k, v] of Object.entries(CABECALHOS_SEGURANCA)) if (!reply.hasHeader(k)) reply.header(k, v);
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    if (ambienteSeguro) reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    return corpo;
  });

  app.setErrorHandler((erro: any, req, reply) => {
    if (erro instanceof ErroHttp) return reply.code(erro.status).send({ erro: erro.message, campos: erro.campos });
    if (erro?.statusCode === 413) return reply.code(413).send({ erro: 'Arquivo grande demais. Use uma foto menor.' });
    if (erro?.validation || (erro?.statusCode >= 400 && erro?.statusCode < 500)) {
      return reply.code(erro.validation ? 400 : erro.statusCode).send({ erro: 'Requisição inválida.' });
    }
    // Erros de driver e de provedores podem carregar headers, documentos e valores SQL.
    req.log.error({ metodo:req.method,rota:req.routeOptions.url },'Erro interno ao processar requisição');
    return reply.code(500).send({ erro: 'Erro interno. Tente de novo.' });
  });

  const logado = (req: FastifyRequest) => {
    if (!req.usuario) throw naoAutenticado();
    return req.usuario;
  };
  const admin = (req: FastifyRequest) => {
    const u = logado(req);
    if (!u.admin) throw proibido();
    return u;
  };
  // Limites contra força bruta e abuso (por IP real ou por conta).
  const loginPorIp = new Limitador(10, 15 * MINUTO);
  const falhasPorConta = new Limitador(10, 15 * MINUTO);
  const cadastrosPorIp = new Limitador(10, 60 * MINUTO);
  const pedidosPorConta = new Limitador(30, 10 * MINUTO);
  const avisosPayoutsPorIp = new Limitador(120, MINUTO);
  const avisosMelhorEnvioPorIp = new Limitador(120, MINUTO);
  const posicoesPorEntregador = new Limitador(60, MINUTO);
  const rotasPorEntregador = new Limitador(30, MINUTO);
  // Cada cotação pode consultar o serviço de mapas (pago): limite por conta.
  const cotacoesPorConta = new Limitador(30, 10 * MINUTO);
  const cotacoesNacionaisPorIp = new Limitador(20, 10 * MINUTO);
  const importacoesPorConta = new Limitador(30, 10 * MINUTO);
  const limitar = (limite: Limitador, chave: string, mensagem = 'Muitas tentativas. Espere alguns minutos.') => {
    if (!limite.tentar(chave)) throw new ErroHttp(429, mensagem);
  };

  app.get('/recursos', async () => config.recursos);
  registrarReservas(app, ctx, logado);
  if (config.recursos.feed) registrarFeed(app, banco, logado, admin);
  if (config.recursos.foto) registrarBuscaVisual(app, { banco, logado });
  if (config.recursos.rewards) registrarRewards(app, banco, logado, admin);
  // Em produção, a saúde não conta detalhes internos (só se está no ar).
  app.get('/saude', async () => (ambienteSeguro ? { ok: true } : { ok: true, mercadoPago: mp.ficticio ? 'FICTICIO' : 'REAL', ambiente: config.ambiente }));
  registrarRetornosMercadoPago(app);
  registrarPaginasConta(app);
  app.post('/excluir-conta', { bodyLimit: 4096 }, async (req, reply) => {
    if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') throw proibido();
    limitar(loginPorIp, req.ip);
    await contas.excluirContaPelaWeb(banco, req.body, falhasPorConta, id => assinaturas.cancelarAssinatura(ctx,id));
    return reply.code(204).send();
  });
  // Prontidão para o host: confirma que o banco segue acessível sem revelar detalhes internos.
  app.get('/pronto', async (_req, reply) => {
    try {
      await banco.query('select 1');
      return { ok: true };
    } catch {
      return reply.code(503).send({ ok: false });
    }
  });

  // ---------------------------------------------------------------- Contas
  app.post('/contas/cliente', async (req, reply) => {
    limitar(cadastrosPorIp, req.ip, 'Muitos cadastros a partir desta conexão. Tente de novo mais tarde.');
    return reply.code(201).send(await contas.cadastrarCliente(banco, req.body));
  });
  app.post('/contas/lojista', async (req, reply) => {
    limitar(cadastrosPorIp, req.ip, 'Muitos cadastros a partir desta conexão. Tente de novo mais tarde.');
    return reply.code(201).send(await contas.cadastrarLojista(banco, req.body, req.usuario ?? undefined));
  });
  app.post('/contas/entregador', async (req, reply) => {
    limitar(cadastrosPorIp, req.ip, 'Muitos cadastros a partir desta conexão. Tente de novo mais tarde.');
    return reply.code(201).send(await entregadores.cadastrarEntregador(banco, req.body, req.usuario ?? undefined));
  });
  const desafiosPorIp=new Limitador(20,15*MINUTO);
  const googlePorIp=new Limitador(10,15*MINUTO);
  app.get('/google/opcoes',async()=>google.opcoesGoogle(config));
  app.post('/google/desafio',{bodyLimit:1024},async req=>{
    limitar(desafiosPorIp,req.ip);
    return google.desafio(banco,config,(req.body as any)?.finalidade,tokenDe(req),req.usuario);
  });
  app.post('/google/confirmar',{bodyLimit:12000},async req=>{
    limitar(googlePorIp,req.ip);
    const vincular=(req.body as any)?.finalidade==='vincular';
    if(vincular) limitar(falhasPorConta,logado(req).email);
    const r=await google.autenticarGoogle(banco,config,req.body,tokenDe(req),req.usuario,googleTeste);
    if(vincular) falhasPorConta.zerar(logado(req).email);
    return r;
  });
  app.post('/sessoes', async (req) => {
    limitar(loginPorIp, req.ip);
    return contas.entrar(banco, req.body, falhasPorConta);
  });
  app.post('/sessoes/encerrar-todas', async (req, reply) => {
    const u = logado(req);
    limitar(loginPorIp, req.ip);
    limitar(falhasPorConta, u.email);
    await contas.encerrarSessoes(banco, u, tokenDe(req), req.body, async tx => {
      const [entregador] = await tx.query('select id from entregadores where usuario_id=$1 for update',[u.id]);
      if (!entregador) return;
      const estado = await entregadores.definirDisponivel(tx,u.id,false);
      if (estado.corridaAtualId) throw new ErroHttp(409,'Finalize a entrega em andamento antes de sair de todos os dispositivos.');
    });
    falhasPorConta.zerar(u.email);
    return reply.code(204).send();
  });
  app.delete('/sessoes', async (req, reply) => {
    await contas.sair(banco, tokenDe(req));
    return reply.code(204).send();
  });
  app.get('/eu', async (req) => contas.eu(banco, logado(req)));
  // Aceite de uma versão nova dos termos ou da política de privacidade.
  app.post('/contas/aceites', async (req) => {
    const u = logado(req);
    await aceites.aceitar(banco, u.id, await contas.papeisDoUsuario(banco, u.id), req.body);
    return contas.eu(banco, u);
  });
  // Excluir a conta: pede a senha (mesmo limite do login, contra quem tenta adivinhar).
  app.post('/contas/excluir', async (req, reply) => {
    const u = logado(req);
    limitar(loginPorIp, req.ip);
    limitar(falhasPorConta, u.email, 'Muitas tentativas erradas nesta conta. Espere 15 minutos.');
    await contas.excluirConta(banco, u, req.body, async () => {
      await assinaturas.cancelarAssinatura(ctx, u.id);
    });
    return reply.code(204).send();
  });

  // ---------------------------------------------------------------- Vitrine (público)
  app.get('/geografia/estados', async () => geografia.listarEstados());
  app.get<{ Querystring: { uf?: string; q?: string } }>('/geografia/municipios', async (req) =>
    geografia.buscarMunicipios(req.query.uf, req.query.q));
  app.get<{ Querystring: { categoria?: string; abertas?: string; retirada?: string; freteGratis?: string; municipioIbge?: string; modoBusca?: string; uf?: string } }>('/lojas', async (req) =>
    lojas.listarLojas(banco, req.query.categoria, {
      abertas: req.query.abertas === 'true', retirada: req.query.retirada === 'true', freteGratis: req.query.freteGratis === 'true',
      municipioIbge: req.query.municipioIbge, modoBusca: req.query.modoBusca === 'NACIONAL' ? 'NACIONAL' : 'LOCAL', uf: req.query.uf,
    }),
  );
  app.get<{ Params: { id: string } }>('/lojas/:id', async (req) => {
    const loja = await lojas.obterLojaPublica(banco, req.params.id);
    const [avaliacoes, cupons] = await Promise.all([extras.listarAvaliacoes(banco, req.params.id), extras.cuponsPublicos(banco, req.params.id)]);
    return { ...loja, avaliacoes, cupons };
  });
  app.get<{ Params: { id: string } }>('/lojas/:id/avaliacoes', async (req) => extras.listarAvaliacoes(banco, req.params.id));
  app.post<{ Params: { id: string }; Body: { codigo?: unknown; subtotalCentavos?: unknown } }>('/lojas/:id/cupons/validar', async (req) =>
    extras.validarCupom(banco, req.params.id, logado(req).id, req.body?.codigo, req.body?.subtotalCentavos, config.recursos.rewards),
  );
  app.get<{ Params: { id: string } }>('/produtos/:id', async (req) => lojas.obterProdutoPublico(banco, req.params.id));
  app.get<{ Querystring: { q?: string; municipioIbge?: string; modoBusca?: string } }>('/busca', async (req) =>
    lojas.buscar(banco, req.query.q ?? '', { municipioIbge: req.query.municipioIbge, modoBusca: req.query.modoBusca === 'NACIONAL' ? 'NACIONAL' : 'LOCAL' }));
  app.get('/localizacao', async (req) => geografia.obterPreferenciaLocalizacao(banco, logado(req).id));
  app.put<{ Body: { municipioIbge?: unknown; modoBusca?: unknown } }>('/localizacao', async (req) =>
    geografia.salvarPreferenciaLocalizacao(banco, logado(req).id, req.body?.municipioIbge, req.body?.modoBusca));

  // OAuth do Melhor Envio: estado de uso único amarrado à loja; tokens nunca chegam ao aplicativo.
  app.get('/integracoes/melhor-envio/conectar', async (req) => {
    const loja = await lojas.lojaDoUsuario(banco, logado(req).id);
    return melhorEnvio.iniciarAutorizacao(banco, config, loja.id);
  });
  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/integracoes/melhor-envio/callback', async (req, reply) => {
    if (req.query.error || !req.query.code || !req.query.state) {
      return reply.type('text/html; charset=utf-8').send('<!doctype html><meta charset="utf-8"><title>Conexão não concluída</title><p>A autorização do Melhor Envio não foi concluída. Volte ao iLook e tente novamente.</p>');
    }
    try {
      await melhorEnvio.concluirAutorizacao(banco, config, req.query.code, req.query.state);
      return reply.type('text/html; charset=utf-8').send('<!doctype html><meta charset="utf-8"><title>Conexão concluída</title><p>Conta do Melhor Envio conectada à sua loja. Você pode voltar ao iLook.</p>');
    } catch (erro) {
      req.log.warn({ erro: erro instanceof ErroHttp ? erro.message : 'falha de integração' }, 'retorno OAuth do Melhor Envio não concluído');
      const mensagem = erro instanceof ErroHttp ? erro.message : 'Não foi possível conectar a conta do Melhor Envio.';
      return reply.code(erro instanceof ErroHttp ? erro.status : 502).type('text/html; charset=utf-8').send(`<!doctype html><meta charset="utf-8"><title>Conexão não concluída</title><p>${mensagem.replace(/[<&>]/g, '')}</p>`);
    }
  });
  app.get('/minha-loja/logistica', async (req) => {
    const loja = await lojas.lojaDoUsuario(banco, logado(req).id);
    return { melhorEnvio: await melhorEnvio.estadoDaConexao(banco, loja.id), cepOrigem: String(loja.endereco?.cep ?? '') };
  });
  app.delete('/minha-loja/logistica/melhor-envio', async (req, reply) => {
    const loja = await lojas.lojaDoUsuario(banco, logado(req).id);
    await melhorEnvio.desconectar(banco, loja.id);
    return reply.code(204).send();
  });
  /** Quanto fica a entrega neste endereço (o mesmo cálculo que o pedido usa). */
  app.post<{ Params: { id: string }; Body: { endereco?: any; ponto?: unknown } }>('/lojas/:id/frete', async (req) => {
    const u = logado(req);
    limitar(cotacoesPorConta, u.id, 'Muitas consultas de frete. Espere alguns minutos.');
    const e = req.body?.endereco ?? {};
    const endereco = Object.fromEntries(
      ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'].map((k) => [k, typeof e[k] === 'string' ? e[k].trim().slice(0, 120) : '']),
    ) as any;
    const erros = errosDoFormulario(endereco, REGRAS_ENDERECO);
    if (!semErros(erros)) throw new ErroHttp(400, 'Confira o endereço de entrega.', erros);
    const loja = await lojas.lojaVisivel(banco, req.params.id);
    geografia.validarDestinoLocal(loja, endereco);
    const f = await calcularFrete(banco, ctx.mapas!, loja, endereco, req.body?.ponto);
    return { modo: f.modo, taxaCentavos: f.taxaCentavos, distanciaMetros: f.distanciaMetros, estimada: f.estimada };
  });

  app.post<{ Params: { id: string }; Body: { cepDestino?: unknown; ufDestino?: unknown; itens?: { produtoId?: unknown; quantidade?: unknown }[] } }>('/lojas/:id/cotacoes-frete', async (req) => {
    limitar(cotacoesNacionaisPorIp, req.ip, 'Muitas consultas de transportadora. Espere alguns minutos.');
    if (!lojas.ehUuid(req.params.id)) throw naoEncontrado('Loja não encontrada.');
    const loja = await lojas.lojaVisivel(banco, req.params.id);
    const cepDestino = String(req.body?.cepDestino ?? '').replace(/\D/g, '');
    if (!/^\d{8}$/.test(cepDestino)) throw new ErroHttp(400, 'Informe um CEP de destino válido com 8 números.');
    const ufDestino = typeof req.body?.ufDestino === 'string' ? req.body.ufDestino.toUpperCase() : '';
    const ufs = Array.isArray(loja.ufs_atendidas) ? loja.ufs_atendidas : [];
    if (ufDestino && !ufs.includes(ufDestino)) throw new ErroHttp(409, `Esta loja não configurou envio para ${ufDestino}.`);
    const entrada = Array.isArray(req.body?.itens) ? req.body.itens : [];
    if (!entrada.length || entrada.length > 50) throw new ErroHttp(400, 'Informe de 1 a 50 itens para cotar o envio.');
    const ids = [...new Set(entrada.map((i) => i?.produtoId))];
    if (!ids.every(lojas.ehUuid)) throw new ErroHttp(400, 'Produto inválido para cotação.');
    const produtos = new Map((await banco.query('select * from produtos where loja_id=$1 and id=any($2::uuid[])', [loja.id, ids])).map((p) => [p.id, p]));
    const itens = entrada.map((i) => {
      const p = produtos.get(i.produtoId as string);
      if (!p || !p.disponivel) throw new ErroHttp(409, 'Um produto da cotação não está mais disponível nesta loja.');
      if (!Number.isInteger(i.quantidade) || Number(i.quantidade) < 1 || Number(i.quantidade) > 99) throw new ErroHttp(400, 'Confira a quantidade de cada produto.');
      return {
        id: p.id, nome: p.nome, quantidade: Number(i.quantidade), precoCentavos: p.preco_centavos,
        pesoGramas: p.peso_gramas, alturaCm: p.embalagem_altura_cm == null ? null : Number(p.embalagem_altura_cm),
        larguraCm: p.embalagem_largura_cm == null ? null : Number(p.embalagem_largura_cm), comprimentoCm: p.embalagem_comprimento_cm == null ? null : Number(p.embalagem_comprimento_cm),
      };
    });
    const opcoes = await melhorEnvio.cotar(banco, config, loja, cepDestino, itens as melhorEnvio.ItemCalculoFrete[]);
    return melhorEnvio.persistirCotacao(banco, loja.id, req.usuario?.id ?? null, cepDestino, itens as melhorEnvio.ItemCalculoFrete[], opcoes);
  });

  /** Fotos são públicas (aparecem na vitrine). O id é aleatório e muda a cada troca de foto. */
  app.get<{ Params: { id: string } }>('/imagens/:id', async (req, reply) => {
    const img = await imagens.obterImagem(banco, req.params.id);
    return reply
      .header('Content-Type', img.tipo)
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      // Mesmo que alguém esconda código dentro de uma "foto", o navegador não executa nada.
      .header('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .header('Content-Disposition', 'inline')
      .send(img.bytes);
  });

  // ---------------------------------------------------------------- Aparelhos (notificações)
  app.post<{ Body: { token?: unknown; plataforma?: unknown } }>('/aparelhos', async (req, reply) => {
    const u = logado(req);
    const { token, plataforma } = req.body ?? {};
    if (!tokenValido(token) || (plataforma !== 'android' && plataforma !== 'ios')) {
      return reply.code(400).send({ erro: 'Aparelho inválido.' });
    }
    // Não reenfileirar push de uma sessão revogada durante a requisição.
    await banco.transacao(async tx => {
      await tx.query('select id from usuarios where id=$1 for update',[u.id]);
      if (!(await contas.usuarioDoToken(tx,tokenDe(req)))) throw naoAutenticado();
      await registrarAparelho(tx, u.id, token, plataforma);
    });
    return reply.code(204).send();
  });
  app.delete<{ Body: { token?: unknown } }>('/aparelhos', async (req, reply) => {
    const u = logado(req);
    if (tokenValido(req.body?.token)) await removerAparelho(banco, u.id, req.body.token);
    return reply.code(204).send();
  });
  app.get('/notificacoes', async (req) => listarNotificacoes(banco, logado(req).id));
  app.patch<{ Params: { id: string } }>('/notificacoes/:id/lida', async (req, reply) => {
    await marcarNotificacaoLida(banco, logado(req).id, req.params.id);
    return reply.code(204).send();
  });

  // ---------------------------------------------------------------- Cliente
  app.post('/pedidos', async (req, reply) => {
    const u = logado(req);
    // Cada pedido cria uma cobrança no Mercado Pago: limite para ninguém encher o Mercado Pago de cobranças.
    limitar(pedidosPorConta, u.id, 'Muitos pedidos em pouco tempo. Espere alguns minutos.');
    const pedido = await pedidos.criarPedido(ctx, u, req.body);
    if (config.recursos.feed) {
      await atribuirFeed(banco, pedido, u.id, req.body).catch(() => req.log.warn('Atribuição do Feed indisponível'));
    }
    return reply.code(201).send(pedido);
  });
  app.get('/pedidos', async (req) => pedidos.pedidosDoCliente(banco, logado(req).id));
  app.get<{ Params: { id: string } }>('/pedidos/:id/repetir', async (req) => pedidos.itensParaRepetir(banco, logado(req).id, req.params.id));
  app.get<{ Params: { id: string } }>('/pedidos/:id', async (req) => pedidos.pedidoDoCliente(banco, logado(req).id, req.params.id));
  app.post<{ Params: { id: string } }>('/pedidos/:id/codigo-entrega/renovar', async (req) => pedidos.renovarCodigoEntrega(ctx, logado(req).id, req.params.id));
  app.post<{ Params: { id: string } }>('/pedidos/:id/cancelar', async (req) => pedidos.cancelarPeloCliente(ctx, logado(req).id, req.params.id));
  app.post<{ Params: { id: string }; Body: { nota?: unknown; comentario?: unknown } }>('/pedidos/:id/avaliacao', async (req, reply) =>
    reply.code(201).send(await extras.avaliarPedido(banco, logado(req).id, req.params.id, req.body?.nota, req.body?.comentario)),
  );
  app.get<{ Params: { id: string } }>('/pedidos/:id/avaliacao', async (req) => extras.avaliacaoDoPedido(banco, logado(req).id, req.params.id));
  app.post<{ Params: { id: string }; Body: { tipo?: unknown; motivo?: unknown } }>('/pedidos/:id/pos-venda', async (req, reply) =>
    reply.code(201).send(await extras.criarSolicitacao(banco, logado(req).id, req.params.id, req.body)),
  );
  app.post<{ Params: { id: string } }>('/pedidos/:id/confirmar-retirada', async (req) => pedidos.confirmarRetirada(ctx, logado(req).id, req.params.id));
  app.post<{ Params: { id: string } }>('/pedidos/:id/confirmar-entrega-nacional', async (req) => pedidos.confirmarEntregaNacional(ctx, logado(req).id, req.params.id));
  app.get('/favoritos', async (req) => extras.listarFavoritos(banco, logado(req).id));
  app.post<{ Body: { tipo?: unknown; id?: unknown } }>('/favoritos', async (req) => extras.alternarFavorito(banco, logado(req).id, req.body?.tipo, req.body?.id));
  app.get('/enderecos', async (req) => extras.enderecos(banco, logado(req).id));
  app.post('/enderecos', async (req, reply) => reply.code(201).send(await extras.salvarEndereco(banco, logado(req).id, req.body)));
  app.put<{ Params: { id: string } }>('/enderecos/:id', async (req) => extras.salvarEndereco(banco, logado(req).id, { ...(req.body as object), id: req.params.id }));
  app.delete<{ Params: { id: string } }>('/enderecos/:id', async (req, reply) => { await extras.apagarEndereco(banco, logado(req).id, req.params.id); return reply.code(204).send(); });
  /** Onde está o entregador (só depois da coleta, a caminho do cliente). */
  app.get<{ Params: { id: string } }>('/pedidos/:id/rastreio', async (req) => {
    const id=logado(req).id;
    return await melhorEnvio.rastreioPedidoNacional(banco,req.params.id,id) ?? entregadores.rastreio(banco,id,req.params.id,'CLIENTE');
  });

  // ---------------------------------------------------------------- Entregador (só a própria corrida)
  app.get('/entregador/eu', async (req) => entregadores.meuCadastro(banco, logado(req).id));
  app.post<{Body:{aceito?:unknown}}>('/entregador/localizacao/consentimento',async(req)=>entregadores.consentirLocalizacao(banco,logado(req).id,req.body?.aceito));
  app.get('/entregador/documentos', async (req) => entregadores.meusDocumentos(banco, logado(req).id));
  app.post<{ Body: { tipo?: unknown; mime?: unknown; imagemBase64?: unknown } }>('/entregador/documentos', LIMITE_FOTO, async (req, reply) =>
    reply.code(201).send(await entregadores.enviarDocumento(banco, logado(req).id, req.body)),
  );
  app.patch<{ Body: { disponivel?: unknown } }>('/entregador/eu', async (req) => entregadores.definirDisponivel(banco, logado(req).id, req.body?.disponivel));
  app.put('/entregador/posicao', async (req, reply) => {
    const u = logado(req);
    limitar(posicoesPorEntregador, u.id, 'Posição enviada rápido demais.');
    await entregadores.atualizarPosicao(banco, u.id, req.body);
    // A localização em segundo plano também desperta a busca de ofertas; push não é o único canal.
    await entregadores.ofertas(ctx,u.id);
    return reply.code(204).send();
  });
  app.get('/entregador/ofertas', async (req) => entregadores.ofertas(ctx, logado(req).id));
  app.post<{ Params: { pedidoId: string } }>('/entregador/ofertas/:pedidoId/aceitar', async (req) =>
    entregadores.aceitarCorrida(ctx, logado(req).id, req.params.pedidoId),
  );
  app.get('/entregador/corrida', async (req) => ({ corrida: await entregadores.corridaAtual(banco, logado(req).id) }));
  app.get<{Params:{pedidoId:string}}>('/entregador/corrida/:pedidoId/rota',async(req)=>{
    const u=logado(req);limitar(rotasPorEntregador,u.id,'Aguarde um pouco antes de atualizar a rota.');
    return entregadores.rotaCorrida(ctx,u.id,req.params.pedidoId);
  });
  app.post<{ Params: { pedidoId: string }; Body: { para?: unknown } }>('/entregador/corrida/:pedidoId/status', async (req) => ({
    corrida: await entregadores.mudarCorrida(ctx, logado(req).id, req.params.pedidoId, req.body?.para),
  }));
  app.post<{ Params: { pedidoId: string }; Body: { codigo?: unknown } }>('/entregador/corrida/:pedidoId/coleta', async (req) => ({
    corrida: await entregadores.confirmarColeta(ctx, logado(req).id, req.params.pedidoId, req.body?.codigo),
  }));
  app.post<{ Params: { pedidoId: string }; Body: { codigo?: unknown } }>('/entregador/corrida/:pedidoId/finalizar', async (req) =>
    entregadores.finalizarCorrida(ctx, logado(req).id, req.params.pedidoId, req.body?.codigo),
  );
  app.get('/entregador/ganhos', async (req) => entregadores.meusGanhos(banco, logado(req).id));
  app.get<{ Querystring: { de?: string; ate?: string } }>('/entregador/carteira', async (req) => ({
    ...await saques.carteira(banco, logado(req).id, req.query),
    saquesHabilitados: config.saquesPixHabilitados && !!provedorPixEfetivo,
    simulacaoDisponivel: config.rotasDev,
  }));
  app.put<{ Body: { chavePix?: unknown } }>('/entregador/chave-pix', async (req) =>
    saques.atualizarChavePixEntregador(banco, logado(req).id, req.body?.chavePix),
  );
  app.post<{ Body: { valorCentavos?: unknown } }>('/entregador/saques', async (req, reply) =>
    reply.code(201).send(await saques.solicitar(ctx, logado(req).id, req.body?.valorCentavos)),
  );
  app.post<{ Body: { valorCentavos?: unknown; sacarTudo?: unknown; idempotencia?: unknown } }>('/entregador/saques/simular', async (req, reply) =>
    reply.code(201).send(await tesouraria.solicitarSaqueEntregadorSimulado(ctxTesouraria, logado(req).id, req.body ?? {})),
  );

  // ---------------------------------------------------------------- Lojista (só a própria loja)
  // mapasLigados: sem o serviço de mapas não dá para medir distância (a loja vê isso na tela de entrega).
  const comMapas = <T extends object>(l: T) => ({ ...l, mapasLigados: ctx.mapas!.nome !== 'NENHUM' });
  app.get('/minha-loja', async (req) => {
    const u=logado(req);
    const acesso=await extras.lojaComPermissao(banco,u.id,['PEDIDOS','PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return comMapas(acesso.dono_id===u.id ? await lojas.minhaLoja(banco,u.id) : extras.lojaMembroDTO(acesso));
  });
  app.patch('/minha-loja', async (req) => comMapas(await lojas.atualizarMinhaLoja(banco, logado(req).id, req.body)));
  app.put<{ Body: { chavePix?: unknown } }>('/minha-loja/recebimento/pix', async (req) =>
    lojas.atualizarChavePix(banco, logado(req).id, req.body?.chavePix),
  );
  app.get<{ Querystring: { de?: string; ate?: string } }>('/minha-loja/financeiro-v7', async (req) =>
    tesouraria.painelFinanceiroLojaV7(banco, config, logado(req).id, req.query),
  );
  app.post<{ Body: { valorCentavos?: unknown; sacarTudo?: unknown; idempotencia?: unknown; simulado?: unknown } }>('/minha-loja/saques', async (req, reply) =>
    reply.code(201).send(await tesouraria.solicitarSaqueLoja(ctxTesouraria, logado(req).id, req.body ?? {})),
  );
  app.get('/minha-loja/assinatura', async (req) => assinaturas.estadoAssinatura(banco, logado(req).id));
  app.post('/minha-loja/assinatura', async (req, reply) => {
    try {
      return await assinaturas.iniciarAssinatura(ctx, logado(req).id);
    } catch (erro) {
      if (!(erro instanceof ErroMercadoPago)) throw erro;
      // A recusa do Mercado Pago (ex.: comprador e vendedor de ambientes diferentes) vira uma mensagem clara.
      req.log.warn({ status: erro.status }, 'Mercado Pago recusou criar a assinatura');
      const corpo = erro.corpo as { message?: string; error?: string } | null;
      return reply.code(502).send({
        erro: 'O Mercado Pago recusou criar a assinatura. Tente de novo em instantes.',
        ...(['development', 'test'].includes(config.ambiente) ? { detalhe: `${erro.status}: ${corpo?.message ?? corpo?.error ?? 'sem mensagem'}` } : {}),
      });
    }
  });
  // O lojista voltou do checkout: confere agora com o Mercado Pago (no máximo a cada 20 s por loja).
  app.post('/minha-loja/assinatura/conferir', async (req, reply) => {
    try {
      return await assinaturas.conferirAssinaturaDaLoja(ctx, logado(req).id);
    } catch (erro) {
      if (!(erro instanceof ErroMercadoPago)) throw erro;
      req.log.warn({ status: erro.status }, 'não deu para conferir a mensalidade no Mercado Pago');
      return reply.code(502).send({ erro: 'Não deu para falar com o Mercado Pago agora. Tente de novo em instantes.' });
    }
  });
  app.post('/minha-loja/assinatura/cancelar', async (req, reply) => {
    await assinaturas.cancelarAssinatura(ctx, logado(req).id);
    return reply.code(204).send();
  });
  app.get('/minha-loja/produtos', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return lojas.meusProdutosDaLoja(banco, l.id);
  });
  app.post('/minha-loja/produtos', async (req, reply) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return reply.code(201).send(await lojas.criarProdutoNaLoja(banco, l.id, req.body));
  });
  // Importação por planilha (lojas grandes). Prévia e importação contam no mesmo limite.
  app.post('/minha-loja/produtos/importar', async (req) => {
    const u = logado(req);
    limitar(importacoesPorConta, u.id, 'Muitas importações seguidas. Espere alguns minutos.');
    const l = await extras.lojaComPermissao(banco, u.id, ['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return lojas.importarProdutosDaLoja(banco, l.id, req.body);
  });
  app.patch<{ Params: { id: string } }>('/minha-loja/produtos/:id', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return lojas.atualizarProdutoNaLoja(banco, l.id, req.params.id, req.body);
  });
  app.delete<{ Params: { id: string } }>('/minha-loja/produtos/:id', async (req, reply) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    await lojas.removerProdutoDaLoja(banco, l.id, req.params.id);
    return reply.code(204).send();
  });
  app.put<{ Params: { id: string } }>('/minha-loja/produtos/:id/foto', LIMITE_FOTO, async (req) => {
    const l=await extras.lojaComPermissao(banco,logado(req).id,['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return imagens.definirFotoProdutoDaLoja(banco,l.id,req.params.id,req.body??{});
  });
  app.delete<{ Params: { id: string } }>('/minha-loja/produtos/:id/foto', async (req) => {
    const l=await extras.lojaComPermissao(banco,logado(req).id,['PRODUTOS','PEDIDOS_E_PRODUTOS']);
    return imagens.definirFotoProdutoDaLoja(banco,l.id,req.params.id,null);
  });
  for (const qual of ['logo', 'capa'] as const) {
    app.put(`/minha-loja/${qual}`, LIMITE_FOTO, async (req) => imagens.definirFotoDaLoja(banco, logado(req).id, qual, req.body ?? {}));
    app.delete(`/minha-loja/${qual}`, async (req) => imagens.definirFotoDaLoja(banco, logado(req).id, qual, null));
  }
  app.get('/minha-loja/pedidos', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return pedidos.pedidosDaLojaId(banco, l.id);
  });
  /** O app da loja pergunta a cada poucos segundos se chegou pedido novo (toca o alarme). */
  app.get('/minha-loja/novos', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return pedidos.pedidosNovosDaLoja(banco, l.id);
  });
  app.post<{ Params: { id: string }; Body: { para?: unknown } }>('/minha-loja/pedidos/:id/status', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    const atual=await pedidos.mudarPelaLojaId(ctx, l.id, req.params.id, req.body?.para);
    if(req.body?.para==='BUSCANDO_ENTREGADOR') await entregadores.notificarOfertasNovas(ctx,req.params.id);
    return atual;
  });
  app.post<{Params:{id:string}}>('/minha-loja/pedidos/:id/codigo-retirada/renovar',async(req)=>{
    const l=await extras.lojaComPermissao(banco,logado(req).id,['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return pedidos.renovarCodigoRetirada(ctx,l.id,req.params.id);
  });
  app.post<{ Params:{id:string};Body:{documentoFiscalTipo?:unknown;chaveFiscal?:unknown;inscricaoEstadual?:unknown} }>('/minha-loja/pedidos/:id/etiqueta/carrinho',async(req,reply)=>{
    const l=await extras.lojaComPermissao(banco,logado(req).id,['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return reply.code(201).send(await melhorEnvio.adicionarEtiquetaAoCarrinho(banco,config,l.id,req.params.id,req.body?.documentoFiscalTipo,req.body?.chaveFiscal,req.body?.inscricaoEstadual));
  });
  app.post<{ Params:{id:string} }>('/minha-loja/pedidos/:id/etiqueta/confirmar',async(req)=>{
    const l=await extras.lojaComPermissao(banco,logado(req).id,['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    const envio=await melhorEnvio.confirmarCompraEtiqueta(banco,config,l.id,req.params.id);
    await pedidos.marcarEtiquetaComprada(ctx,l.id,req.params.id);
    return envio;
  });
  app.post<{ Params:{id:string} }>('/minha-loja/pedidos/:id/etiqueta/imprimir',async(req)=>{
    const l=await extras.lojaComPermissao(banco,logado(req).id,['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return melhorEnvio.imprimirEtiqueta(banco,config,l.id,req.params.id);
  });
  app.post('/minha-loja/pedido-teste', async (req, reply) => reply.code(201).send(await pedidos.criarPedidoTeste(ctx, logado(req).id)));
  app.get('/minha-loja/financeiro', async (req) => pedidos.financeiroDaLoja(banco, logado(req).id));
  app.get('/minha-loja/relatorios', async (req) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    const q = req.query as { inicio?: string; fim?: string };
    return extras.relatorioLoja(banco, l.id, q?.inicio, q?.fim);
  });
  app.get('/minha-loja/cupons', async (req) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    return extras.cuponsDaLoja(banco, l.id);
  });
  app.post('/minha-loja/cupons', async (req, reply) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    return reply.code(201).send(await extras.criarCupom(banco, l.id, req.body));
  });
  app.patch<{ Params: { id: string }; Body: { ativo?: unknown } }>('/minha-loja/cupons/:id', async (req) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    return extras.ativarCupom(banco, l.id, req.params.id, req.body?.ativo);
  });
  app.get('/minha-loja/pos-venda', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return extras.solicitacoesLoja(banco, l.id);
  });
  app.patch<{ Params: { id: string }; Body: { status?: unknown; resposta?: unknown } }>('/minha-loja/pos-venda/:id', async (req) => {
    const l = await extras.lojaComPermissao(banco, logado(req).id, ['PEDIDOS','PEDIDOS_E_PRODUTOS']);
    return extras.responderSolicitacao(banco, l.id, req.params.id, req.body?.status, req.body?.resposta);
  });
  app.get('/minha-loja/equipe', async (req) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    return extras.listarEquipe(banco, l.id);
  });
  app.post('/minha-loja/equipe', async (req, reply) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    return reply.code(201).send(await extras.adicionarMembro(banco, l.id, req.body));
  });
  app.delete<{ Params: { id: string } }>('/minha-loja/equipe/:id', async (req, reply) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    await extras.removerMembro(banco, l.id, req.params.id);
    return reply.code(204).send();
  });
  /** Onde está o entregador que vem buscar o pedido. */
  app.get<{ Params: { id: string } }>('/minha-loja/pedidos/:id/rastreio', async (req) =>
    entregadores.rastreio(banco, logado(req).id, req.params.id, 'LOJA'),
  );

  // ---------------------------------------------------------------- Administração
  app.get<{ Querystring: { situacao?: string } }>('/admin/lojas', async (req) => {
    admin(req);
    return lojas.listarLojasAdmin(banco, req.query.situacao);
  });
  app.get('/admin/lojas/pix-pendente', async (req) => {
    admin(req);
    return lojas.lojasComPixPendente(banco);
  });
  app.post<{ Params: { id: string } }>('/admin/lojas/:id/validar-pix', async (req) => {
    admin(req);
    return lojas.validarPixDaLoja(banco, req.params.id);
  });
  app.post<{ Params: { id: string }; Body: { aprovar?: boolean; motivo?: string } }>('/admin/lojas/:id/decisao', async (req) => {
    admin(req);
    return lojas.decidirLoja(banco, req.params.id, req.body?.aprovar === true, req.body?.motivo);
  });
  const consultasFinanceiras=new Limitador(20,MINUTO);
  app.get<{Params:{numero:string}}>('/admin/conciliacao/:numero',async req=>{
    const u=admin(req);
    limitar(consultasFinanceiras,u.id);
    return conciliar(banco,mp,req.params.numero);
  });
  app.get<{ Querystring: { status?: string } }>('/admin/repasses', async (req) => {
    admin(req);
    return pedidos.listarRepasses(banco, req.query.status);
  });
  app.post<{ Params: { id: string }; Body: { comprovante?: unknown } }>('/admin/repasses/:id/pago', async (req, reply) => {
    admin(req);
    await pedidos.marcarRepassePago(banco, req.params.id, req.body?.comprovante);
    return reply.code(204).send();
  });
  app.get<{ Querystring: { situacao?: string } }>('/admin/entregadores', async (req) => {
    admin(req);
    return entregadores.listarEntregadoresAdmin(banco, req.query.situacao);
  });
  app.get<{ Params: { id: string }; Querystring: { tipo?: string } }>('/admin/entregadores/:id/documentos', async (req) => {
    admin(req);
    if (!req.query.tipo) return entregadores.documentosDoEntregadorAdmin(banco, req.params.id);
    return entregadores.documentoEntregadorAdmin(banco, req.params.id, req.query.tipo);
  });
  app.patch<{ Params: { id: string; tipo: string }; Body: { decisao?: unknown; motivo?: unknown } }>('/admin/entregadores/:id/documentos/:tipo', async (req) => {
    const u = admin(req);
    return entregadores.decidirDocumentoEntregador(ctx, u.id, req.params.id, req.params.tipo, req.body?.decisao, req.body?.motivo);
  });
  app.post<{ Params: { id: string }; Body: { decisao?: unknown; motivo?: unknown } }>('/admin/entregadores/:id/decisao', async (req) => {
    const u = admin(req);
    return entregadores.decidirEntregador(banco, req.params.id, req.body?.decisao, req.body?.motivo, u.id);
  });
  app.get<{ Querystring: { status?: string } }>('/admin/ganhos-entregadores', async (req) => {
    admin(req);
    return entregadores.listarGanhosAdmin(banco, req.query.status);
  });
  app.get('/admin/saques-entregadores', async (req) => { admin(req); return saques.listarAdmin(banco); });
  app.post<{ Params: { pedidoId: string }; Body: { comprovante?: unknown } }>('/admin/ganhos-entregadores/:pedidoId/pago', async (req, reply) => {
    admin(req);
    await entregadores.marcarGanhoPago(banco, req.params.pedidoId, req.body?.comprovante);
    return reply.code(204).send();
  });
  app.get('/admin/estornos', async (req) => {
    admin(req);
    return pedidos.estornosComFalha(banco);
  });
  app.get('/admin/contestacoes', async (req) => {
    admin(req);
    return repasses.listarContestacoesAbertas(banco);
  });
  app.get('/admin/resumo', async (req) => { admin(req); return extras.resumoAdmin(banco); });
  app.get('/admin/entregas-revisao',async(req)=>{admin(req);return pedidos.listarEntregasRevisao(banco);});
  app.post<{Params:{id:string};Body:{motivo?:unknown}}>('/admin/pedidos/:id/confirmar-entrega-revisada',async(req)=>{
    const u=admin(req);
    return pedidos.confirmarEntregaRevisada(ctx,u.id,req.params.id,req.body?.motivo);
  });
  app.get('/admin/operacoes/cidades',async(req)=>{admin(req);return operacoesCidade.listarOperacoesCidade(banco);});
  app.put<{Body:unknown}>('/admin/operacoes/cidades',async(req)=>{
    const u=admin(req);
    return operacoesCidade.salvarOperacaoCidade(banco,u.id,req.body);
  });
  app.post<{ Params: { pedidoId: string } }>('/admin/estornos/:pedidoId/tentar', async (req, reply) => {
    admin(req);
    await pedidos.executarEstorno(ctx, req.params.pedidoId);
    return reply.code(204).send();
  });

  // Sistemas operacionais do piloto V5 (seções 19.1 e 19.2)
  app.get<{ Querystring: { status?: string; urgencia?: string; tipo?: string; lojaId?: string } }>('/admin/emergencias', async (req) => {
    admin(req);
    return operacaoPiloto.listarCentralEmergencia(banco, req.query);
  });
  app.post<{ Params: { id: string }; Body: { versao?: number } }>('/admin/emergencias/:id/assumir', async (req) => {
    const u = admin(req);
    return operacaoPiloto.assumirAlerta(banco, u.id, req.params.id, req.body?.versao);
  });
  app.post<{ Params: { id: string }; Body: { motivo?: unknown; versao?: number } }>('/admin/emergencias/:id/resolver', async (req) => {
    const u = admin(req);
    return operacaoPiloto.resolverAlerta(banco, u.id, req.params.id, req.body?.motivo, req.body?.versao);
  });
  app.get('/admin/sla-lojas', async (req) => {
    admin(req);
    return operacaoPiloto.obterConfigSlaLoja(banco);
  });
  app.put('/admin/sla-lojas', async (req) => {
    const u = admin(req);
    return operacaoPiloto.atualizarConfigSlaLoja(banco, u.id, req.body);
  });
  app.get<{ Querystring: { de?: string; ate?: string; cidadeIbge?: string; lojaId?: string; modalidade?: string } }>('/admin/fundador', async (req) => {
    admin(req);
    return operacaoPiloto.painelFundador(banco, req.query);
  });
  // Missão V7: Tesouraria exclusiva do Fundador Financeiro (mensalidades, comissões e saque conjunto via Pix)
  app.get<{ Querystring: tesouraria.FiltrosReceitasFundador }>('/admin/fundador/receitas', async (req) => {
    const u = logado(req);
    await tesouraria.exigirFundadorFinanceiro(banco, u.id);
    return tesouraria.resumoReceitasFundador(banco, config, req.query);
  });
  app.get<{ Querystring: tesouraria.FiltrosReceitasFundador }>('/admin/fundador/receitas/extrato.csv', async (req, reply) => {
    const u = logado(req);
    await tesouraria.exigirFundadorFinanceiro(banco, u.id);
    const resumo = await tesouraria.resumoReceitasFundador(banco, config, req.query);
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="extrato-receitas-ilook.csv"')
      .send(tesouraria.exportarExtratoCsv(resumo.extrato));
  });
  app.put<{ Body: any }>('/admin/fundador/conta-destino', async (req) =>
    tesouraria.salvarContaDestinoIlook(banco, logado(req).id, req.body ?? {}),
  );
  app.post('/admin/fundador/conta-destino/verificar', async (req) =>
    tesouraria.verificarContaDestinoIlook(banco, logado(req).id),
  );
  app.post<{ Body: any }>('/admin/fundador/conciliacao-origem', async (req) =>
    tesouraria.registrarConciliacaoOrigem(banco, logado(req).id, (req.body ?? {}) as any),
  );
  app.post<{ Body: any }>('/admin/fundador/saques/previa', async (req) =>
    tesouraria.preVisualizarSaqueFundador(ctxTesouraria, logado(req).id, (req.body ?? {}) as any),
  );
  app.post<{ Body: any }>('/admin/fundador/saques/confirmar', async (req, reply) =>
    reply.code(201).send(await tesouraria.confirmarSaqueFundador(ctxTesouraria, logado(req).id, (req.body ?? {}) as any)),
  );
  app.post<{ Params: { id: string } }>('/admin/fundador/saques/:id/conciliar', async (req) => {
    const u = logado(req);
    await tesouraria.exigirFundadorFinanceiro(banco, u.id);
    return tesouraria.conciliarSaqueFundador(ctxTesouraria, req.params.id, u.id);
  });
  app.post<{ Body: any }>('/admin/fundador/baixa-manual', async (req, reply) =>
    reply.code(201).send(await tesouraria.registrarBaixaManualExterna(banco, logado(req).id, (req.body ?? {}) as any)),
  );
  app.post<{ Body: any }>('/admin/fundador/mensalidades/registrar', async (req, reply) => {
    await tesouraria.exigirFundadorFinanceiro(banco, logado(req).id);
    return reply.code(201).send(await tesouraria.registrarFaturaMensalidade(banco, (req.body ?? {}) as any));
  });
  app.post<{ Params: { faturaId: string }; Body: any }>('/admin/fundador/mensalidades/:faturaId/estornar', async (req) => {
    await tesouraria.exigirFundadorFinanceiro(banco, logado(req).id);
    return tesouraria.estornarOuContestarMensalidade(banco, { ...((req.body ?? {}) as any), mpFaturaId: req.params.faturaId });
  });
  app.post<{ Params: { pedidoId: string }; Body: any }>('/admin/fundador/comissoes/:pedidoId/liberar', async (req) => {
    await tesouraria.exigirFundadorFinanceiro(banco, logado(req).id);
    return tesouraria.registrarOuLiberarComissaoPedido(banco, { ...((req.body ?? {}) as any), pedidoId: req.params.pedidoId });
  });
  app.post('/admin/despesas', async (req, reply) => {
    const u = admin(req);
    return reply.code(201).send(await operacaoPiloto.registrarDespesaOperacional(banco, u.id, req.body));
  });
  app.post<{ Params: { id: string }; Body: { variacao?: unknown; quantidade?: unknown; pausarVariante?: unknown } }>('/minha-loja/produtos/:id/baixa-balcao', async (req) => {
    const u = logado(req);
    const l = await extras.lojaComPermissao(banco, u.id, ['PRODUTOS', 'PEDIDOS_E_PRODUTOS']);
    return operacaoPiloto.registrarVendaBalcao(banco, l.id, u.id, req.params.id, req.body ?? {});
  });
  // Sistema 07 (qualidade interna + retorno privado à loja)
  app.get<{ Querystring: { de?: string; ate?: string; lojaId?: string } }>('/admin/qualidade-lojas', async (req) => {
    admin(req);
    return operacaoPiloto.qualidadeLojas(banco, req.query);
  });
  app.get<{ Querystring: { de?: string; ate?: string } }>('/minha-loja/qualidade', async (req) => {
    const l = await lojas.lojaDoUsuario(banco, logado(req).id);
    const [res] = await operacaoPiloto.qualidadeLojas(banco, { ...req.query, lojaId: l.id });
    return res ?? null;
  });
  // Sistema 08 (compatibilidade e atualização obrigatória por pacote Android)
  app.get<{ Querystring: { pacote?: string; versionCode?: string } }>('/app/versao', async (req) =>
    operacaoPiloto.verificarVersaoApp(banco, req.query.pacote, req.query.versionCode),
  );
  app.get('/admin/versoes-app', async (req) => {
    admin(req);
    return operacaoPiloto.listarVersoesApp(banco);
  });
  app.put<{ Params: { pacote: string } }>('/admin/versoes-app/:pacote', async (req) => {
    const u = admin(req);
    return operacaoPiloto.atualizarVersaoApp(banco, u.id, req.params.pacote, req.body);
  });
  // Sistemas 04, 06, 09 e 10 (fraude sob revisão humana, funil com opt-out, suporte com protocolo e lembretes com consentimento)
  app.get<{ Querystring: { status?: string } }>('/admin/fraude', async (req) => {
    admin(req);
    return operacaoAvancada.listarRevisoesFraude(banco, req.query.status);
  });
  app.post<{ Params: { id: string }; Body: { decisao?: unknown; parecer?: unknown } }>('/admin/fraude/:id/decisao', async (req) => {
    const u = admin(req);
    return operacaoAvancada.decidirRevisaoFraude(banco, u.id, req.params.id, req.body ?? {});
  });
  app.post('/metricas/evento', async (req) => operacaoAvancada.registrarEventoFunil(banco, req.usuario?.id ?? null, req.body));
  app.get<{ Querystring: { de?: string; ate?: string } }>('/admin/funil', async (req) => {
    admin(req);
    return operacaoAvancada.relatorioFunil(banco, req.query.de, req.query.ate);
  });
  app.post('/suporte/chamados', async (req, reply) => reply.code(201).send(await operacaoAvancada.abrirChamadoSuporte(banco, logado(req).id, req.body)));
  app.get('/suporte/chamados', async (req) => operacaoAvancada.listarChamadosUsuario(banco, logado(req).id));
  app.get<{ Querystring: { status?: string } }>('/admin/suporte/chamados', async (req) => {
    admin(req);
    return operacaoAvancada.listarChamadosAdmin(banco, req.query.status);
  });
  app.patch<{ Params: { id: string }; Body: { status?: unknown; resposta?: unknown } }>('/admin/suporte/chamados/:id', async (req) => {
    const u = admin(req);
    return operacaoAvancada.responderChamadoAdmin(banco, u.id, req.params.id, req.body ?? {});
  });
  app.put<{ Body: { lembretes?: unknown; telemetria?: unknown } }>('/contas/preferencias', async (req) =>
    operacaoAvancada.atualizarPreferenciasPrivacidade(banco, logado(req).id, req.body ?? {}),
  );
  app.post('/carrinho/lembretes', async (req, reply) =>
    reply.code(201).send(await operacaoAvancada.agendarLembreteCarrinho(banco, logado(req).id, (req.body ?? {}) as any)),
  );

  // ---------------------------------------------------------------- Webhook do Mercado Pago
  app.post<{ Querystring: Record<string, string | undefined> }>('/webhooks/mercadopago', async (req, reply) => {
    if (!config.mpWebhookSecret) {
      req.log.warn('webhook do Mercado Pago recusado: assinatura secreta ainda não configurada');
      return reply.code(503).send({ erro: 'Webhook Mercado Pago ainda não configurado: adicione MERCADOPAGO_WEBHOOK_SECRET no ambiente da API.' });
    }
    const corpo = (req.body ?? {}) as { id?: unknown; type?: string; action?: string; date_created?: string; data?: { id?: unknown } };
    // Só vale o id que está na URL (é ele que a assinatura protege). Id só no corpo, ou diferente da URL: recusado.
    const dataId = typeof req.query['data.id'] === 'string' ? req.query['data.id'] : undefined;
    const idCorpo = corpo.data?.id == null ? undefined : String(corpo.data.id);
    if (!dataId || (idCorpo !== undefined && idCorpo.toLowerCase() !== dataId.toLowerCase())) {
      req.log.warn({ dataId, idCorpo }, 'webhook sem id na URL ou com id diferente no corpo');
      return reply.code(401).send({ erro: 'Assinatura inválida.' });
    }
    const tipo = req.query.type ?? corpo.type ?? req.query.topic ?? '';
    const xRequestId = req.headers['x-request-id']?.toString();
    const valida = assinaturaValida({
      xSignature: req.headers['x-signature']?.toString(),
      xRequestId,
      dataId: req.query['data.id'],
      segredo: config.mpWebhookSecret,
    });
    if (!valida) {
      req.log.warn({ dataId }, 'webhook com assinatura inválida');
      return reply.code(401).send({ erro: 'Assinatura inválida.' });
    }
    if (!config.mpAccessToken && !mp.ficticio) {
      req.log.warn({ dataId }, 'webhook do Mercado Pago autenticado, mas o Access Token ainda não está configurado');
      return reply.code(503).send({ erro: 'Processamento Mercado Pago ainda não configurado: adicione MERCADOPAGO_ACCESS_TOKEN no ambiente da API.' });
    }
    // Identifica o evento para não processar duas vezes. Notificação de "order" não traz "id" no corpo:
    // usa tipo + id + ação + data do evento (reenvios do mesmo evento trazem os mesmos valores).
    const chave = String(
      corpo.id ?? (corpo.action || corpo.date_created ? `${tipo}:${dataId}:${corpo.action ?? ''}:${corpo.date_created ?? ''}` : (xRequestId ?? `${tipo}:${dataId}`)),
    );
    const r = await pedidos.processarNotificacao(ctx, { chave, tipo: String(tipo), recursoId: String(dataId ?? '') });
    return reply.code(200).send({ resultado: r });
  });

  // Payouts não usa o mesmo formato de assinatura do webhook de pagamentos. O body só encaminha IDs;
  // o servidor confere se pertencem a um repasse local e consulta o estado autenticado na API do MP.
  app.post('/webhooks/mercadopago/payouts', async (req, reply) => {
    limitar(avisosPayoutsPorIp, req.ip);
    const corpo = (req.body ?? {}) as { id?: unknown; payout?: { id?: unknown } };
    if (typeof corpo.payout?.id === 'string' && typeof corpo.id === 'string') {
      const [sf] = await banco.query<{ id: string }>(
        'select id from saques_fundador where provedor_lote_id=$1 and provedor_transacao_id=$2',
        [corpo.payout.id, corpo.id],
      );
      if (sf) {
        await tesouraria.conciliarSaqueFundador(ctxTesouraria, sf.id);
        return reply.code(200).send({ resultado: 'processada_fundador' });
      }
    }
    const resultadoSaque = await saques.processarNotificacao(ctx, corpo.payout?.id, corpo.id);
    if (resultadoSaque !== 'ignorada') return reply.code(200).send({ resultado: resultadoSaque });
    const resultado = await repasses.processarNotificacaoPayout(ctx, corpo.payout?.id, corpo.id);
    return reply.code(200).send({ resultado });
  });

  app.post('/webhooks/melhor-envio', async (req, reply) => {
    limitar(avisosMelhorEnvioPorIp,req.ip);
    if (!config.melhorEnvioClientSecret) return reply.code(503).send({erro:'Webhook logístico ainda não configurado.'});
    const assinatura = req.headers['x-me-signature']?.toString() ?? '';
    if (!melhorEnvio.assinaturaWebhookValida(req.rawBody ?? '',assinatura,config.melhorEnvioClientSecret)) {
      req.log.warn('webhook do Melhor Envio com assinatura inválida');
      return reply.code(401).send({erro:'Assinatura inválida.'});
    }
    return reply.code(200).send({resultado:await melhorEnvio.processarWebhook(banco,req.body)});
  });

  // ---------------------------------------------------------------- Só desenvolvimento
  if (config.rotasDev) {
    /** Como se o cliente tivesse pago o Pix/cartão no Mercado Pago FICTÍCIO. Dispara o webhook assinado de verdade. */
    // Rotas de teste também exigem login e só valem para o dono (o túnel do teste deixa o servidor na internet).
    app.post<{ Params: { pedidoId: string }; Body: { status?: string } }>('/dev/pagar/:pedidoId', async (req, reply) => {
      const u = logado(req);
      if (!(mp instanceof ClienteMercadoPagoFicticio)) return reply.code(409).send({ erro: 'Só com o Mercado Pago fictício.' });
      if (!lojas.ehUuid(req.params.pedidoId)) throw naoEncontrado('Pedido não encontrado.');
      const [p] = await banco.query('select * from pedidos where id = $1 and (cliente_id = $2 or $3)', [req.params.pedidoId, u.id, !!u.admin]);
      if (!p) return reply.code(404).send({ erro: 'Pedido não encontrado.' });
      const cobrancaId = p.mp_pagamento_id ?? mp.cobrancaDoPedido(p.id)?.id;
      if (!cobrancaId) return reply.code(409).send({ erro: 'Pedido sem pagamento.' });
      mp.mudarStatus(cobrancaId, (req.body?.status as any) ?? 'approved');
      // Mesmo formato do Mercado Pago: Pix chega como "order" (sem id no corpo), cartão como "payment".
      const tipo = tipoDaCobranca(cobrancaId);
      const xRequestId = `dev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const r = await app.inject({
        method: 'POST',
        url: `/webhooks/mercadopago?data.id=${encodeURIComponent(cobrancaId)}&type=${tipo}`,
        headers: { 'x-request-id': xRequestId, 'x-signature': gerarXSignature(cobrancaId, xRequestId, config.mpWebhookSecret) },
        payload:
          tipo === 'order'
            ? { type: 'order', action: 'order.updated', date_created: new Date().toISOString(), data: { id: cobrancaId } }
            : { id: xRequestId, type: 'payment', action: 'payment.updated', data: { id: cobrancaId } },
      });
      return reply.code(r.statusCode).send(r.json());
    });
    /**
     * Como se o lojista tivesse autorizado a mensalidade no Mercado Pago FICTÍCIO e ela tivesse sido cobrada.
     * Passa pelos dois webhooks assinados de verdade (subscription_preapproval e subscription_authorized_payment).
     */
    app.post<{ Params: { lojaId: string }; Body: { pagamento?: string } }>('/dev/assinatura/:lojaId', async (req, reply) => {
      const u = logado(req);
      if (!(mp instanceof ClienteMercadoPagoFicticio)) return reply.code(409).send({ erro: 'Só com o Mercado Pago fictício.' });
      if (!lojas.ehUuid(req.params.lojaId)) throw naoEncontrado('Loja não encontrada.');
      const [dona] = await banco.query('select id from lojas where id = $1 and (dono_id = $2 or $3)', [req.params.lojaId, u.id, !!u.admin]);
      if (!dona) throw naoEncontrado('Loja não encontrada.');
      const [a] = await banco.query(
        `select mp_assinatura_id from assinaturas_loja where loja_id = $1 and mp_assinatura_id is not null order by criado_em desc limit 1`,
        [req.params.lojaId],
      );
      if (!a) return reply.code(409).send({ erro: 'A loja ainda não iniciou a assinatura.' });
      const { faturaId } = mp.autorizarAssinatura(a.mp_assinatura_id, req.body?.pagamento === 'rejected' ? 'rejected' : 'approved');
      const avisar = async (tipo: string, id: string) => {
        const xRequestId = `dev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const r = await app.inject({
          method: 'POST',
          url: `/webhooks/mercadopago?data.id=${encodeURIComponent(id)}&type=${tipo}`,
          headers: { 'x-request-id': xRequestId, 'x-signature': gerarXSignature(id, xRequestId, config.mpWebhookSecret) },
          payload: { id: xRequestId, type: tipo, action: 'updated', date_created: new Date().toISOString(), data: { id } },
        });
        return r.json();
      };
      const preapproval = await avisar('subscription_preapproval', a.mp_assinatura_id);
      const fatura = await avisar('subscription_authorized_payment', faturaId);
      return { preapproval, fatura };
    });
    /** Faz o papel do entregador (ainda sem app) para testar até a entrega. */
    app.post<{ Params: { pedidoId: string }; Body: { codigo?: string } }>('/dev/entregador/:pedidoId', async (req) => {
      const u = logado(req);
      if (!lojas.ehUuid(req.params.pedidoId)) throw naoEncontrado('Pedido não encontrado.');
      const [p] = await banco.query(
        'select p.id from pedidos p join lojas l on l.id = p.loja_id where p.id = $1 and (l.dono_id = $2 or $3)',
        [req.params.pedidoId, u.id, !!u.admin],
      );
      if (!p) throw naoEncontrado('Pedido não encontrado.');
      return pedidos.avancarComoEntregadorDev(ctx, req.params.pedidoId, req.body?.codigo);
    });
  }

  return app;
}
