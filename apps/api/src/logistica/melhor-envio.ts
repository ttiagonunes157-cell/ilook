import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Banco, Linha } from '../banco';
import type { Config } from '../config';
import { cifrar, decifrar, decifrarJson, indiceCego } from '../cofre';
import { conflito, ErroHttp } from '../erros';

const API = '/api/v2/me/shipment/calculate';
const oauthBase = (ambiente: Config['melhorEnvioAmbiente']) => ambiente === 'production'
  ? 'https://www.melhorenvio.com.br'
  : 'https://sandbox.melhorenvio.com.br';
const hashEstado = (v: string) => createHash('sha256').update(v).digest('hex');

/** O Melhor Envio assina os bytes exatos do JSON com o Client Secret do aplicativo. */
export function assinaturaWebhookValida(corpoBruto: string, assinatura: string, segredo: string) {
  if (!corpoBruto || !assinatura || !segredo || assinatura.length !== 44 || !/^[A-Za-z0-9+/]{43}=$/.test(assinatura)) return false;
  const esperado = createHmac('sha256', segredo).update(corpoBruto, 'utf8').digest();
  const recebido = Buffer.from(assinatura, 'base64');
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

const STATUS_EVENTO: Record<string,{ status:string; descricao:string; campoData:string }> = {
  'order.created': {status:'CRIADO',descricao:'Envio criado',campoData:'created_at'},
  'order.pending': {status:'AGUARDANDO_PAGAMENTO',descricao:'Aguardando pagamento do frete',campoData:'created_at'},
  'order.released': {status:'PAGO',descricao:'Frete pago',campoData:'paid_at'},
  'order.generated': {status:'ETIQUETA_GERADA',descricao:'Etiqueta gerada',campoData:'generated_at'},
  'order.ready-to-print': {status:'ETIQUETA_GERADA',descricao:'Etiqueta pronta para impressão',campoData:'generated_at'},
  'order.received': {status:'RECEBIDO',descricao:'Pacote recebido pela transportadora',campoData:'received_at'},
  'order.posted': {status:'POSTADO',descricao:'Pacote postado',campoData:'posted_at'},
  'order.delivered': {status:'ENTREGUE',descricao:'Transportadora registrou a entrega',campoData:'delivered_at'},
  'order.cancelled': {status:'CANCELADO',descricao:'Envio cancelado',campoData:'canceled_at'},
  'order.undelivered': {status:'NAO_ENTREGUE',descricao:'Transportadora não conseguiu entregar',campoData:'updated_at'},
  'order.paused': {status:'PAUSADO',descricao:'Envio pausado; exige atenção',campoData:'updated_at'},
  'order.suspended': {status:'SUSPENSO',descricao:'Envio suspenso',campoData:'updated_at'},
};

/** Verifica e grava eventos do ciclo da etiqueta, sem alterar o estado financeiro do pedido. */
export async function processarWebhook(banco: Banco, corpo: unknown) {
  if (!corpo || typeof corpo !== 'object') throw new ErroHttp(400,'Notificação logística inválida.');
  const evento = String((corpo as any).event ?? '');
  const dados = (corpo as any).data;
  const id = String(dados?.id ?? '');
  const mapeado = STATUS_EVENTO[evento];
  if (!mapeado || !id || id.length > 200) return 'ignorada';
  const ocorrido = dados[mapeado.campoData] ?? dados.updated_at ?? null;
  const tracking = typeof dados.tracking === 'string' ? dados.tracking.slice(0,200) : null;
  const trackingUrl = typeof dados.tracking_url === 'string' && dados.tracking_url.startsWith('https://') ? dados.tracking_url.slice(0,1000) : null;
  const chave = hashEstado(JSON.stringify([id,evento,ocorrido,dados.status ?? '']));
  const payload = JSON.stringify({event:evento,orderId:id,status:dados.status ?? null,tracking,trackingUrl});
  return banco.transacao(async (tx) => {
    const inserida=await tx.query('insert into notificacoes_melhor_envio (chave) values ($1) on conflict do nothing returning chave',[chave]);
    if(!inserida.length) return 'duplicada';
    const [envio] = await tx.query("select id,pedido_id from envios where provedor_envio_id=$1 and provedor='MELHOR_ENVIO'",[id]);
    if (!envio) {
      await tx.query("update notificacoes_melhor_envio set processada_em=now(),resultado='ignorada' where chave=$1",[chave]);
      return 'ignorada';
    }
    await tx.query(
      `update envios set status=$2,rastreio_codigo=coalesce($3,rastreio_codigo),rastreio_url=coalesce($4,rastreio_url),
       ultima_atualizacao=coalesce($5::timestamptz,now()),atualizado_em=now() where id=$1
       and (ultima_atualizacao is null or coalesce($5::timestamptz,now())>=ultima_atualizacao)`,
      [envio.id,mapeado.status,tracking,trackingUrl,ocorrido],
    );
    await tx.query(
      `insert into eventos_envio (envio_id,chave_evento,status,descricao,ocorrido_em,payload)
       values ($1,$2,$3,$4,$5,$6::jsonb) on conflict (envio_id,chave_evento) do nothing`,
      [envio.id,chave,mapeado.status,mapeado.descricao,ocorrido,payload],
    );
    if(evento==='order.posted'){
      const [pedido]=await tx.query("select status from pedidos where id=$1 for update",[envio.pedido_id]);
      if(pedido?.status==='AGUARDANDO_POSTAGEM'){
        await tx.query("update pedidos set status='EM_TRANSPORTE',atualizado_em=now() where id=$1",[envio.pedido_id]);
        await tx.query("insert into historico_pedido (pedido_id,de,para,ator) values ($1,'AGUARDANDO_POSTAGEM','EM_TRANSPORTE','SISTEMA')",[envio.pedido_id]);
      }
    }
    await tx.query("update notificacoes_melhor_envio set processada_em=now(),resultado='processada' where chave=$1",[chave]);
    return 'processada';
  });
}

export type ItemCalculoFrete = {
  id: string;
  nome: string;
  quantidade: number;
  precoCentavos: number;
  pesoGramas: number;
  alturaCm: number;
  larguraCm: number;
  comprimentoCm: number;
};

export type OpcaoFreteNacional = {
  id: string;
  servicoId: string;
  transportadoraId: string;
  transportadora: string;
  modalidade: string;
  precoCentavos: number;
  prazoDias: number;
  pacotes: unknown[];
  dadosFornecedor: Record<string, unknown>;
};

function garantirConfiguracao(config: Config) {
  if (!config.melhorEnvioClientId || !config.melhorEnvioClientSecret || !config.melhorEnvioRedirectUri) {
    throw new ErroHttp(503, 'A integração logística ainda não está configurada no servidor.');
  }
  if (!config.melhorEnvioUserAgent || !config.melhorEnvioUserAgent.includes('@')) {
    throw new ErroHttp(503, 'Configure no servidor o nome do aplicativo e um e-mail técnico de contato para o Melhor Envio.');
  }
}

export async function iniciarAutorizacao(banco: Banco, config: Config, lojaId: string) {
  garantirConfiguracao(config);
  const state = randomBytes(32).toString('base64url');
  await banco.query('delete from estados_oauth_logistica where expira_em <= now()');
  await banco.query('insert into estados_oauth_logistica (estado_hash,loja_id,expira_em) values ($1,$2,now()+interval \'10 minutes\')', [hashEstado(state), lojaId]);
  const url = new URL('/oauth/authorize', oauthBase(config.melhorEnvioAmbiente));
  url.searchParams.set('client_id', config.melhorEnvioClientId);
  url.searchParams.set('redirect_uri', config.melhorEnvioRedirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  // Cálculo, compra/cancelamento, geração/impressão e atualização de etiqueta.
  url.searchParams.set('scope', 'cart-read cart-write shipping-calculate shipping-checkout shipping-generate shipping-print shipping-tracking shipping-cancel');
  return { url: url.toString() };
}

async function tokenRequest(config: Config, body: URLSearchParams, buscar: typeof fetch) {
  const r = await buscar(`${oauthBase(config.melhorEnvioAmbiente)}/oauth/token`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(12000),
  });
  const d = await r.json().catch(() => null) as any;
  if (!r.ok || typeof d?.access_token !== 'string' || typeof d?.refresh_token !== 'string') {
    throw new ErroHttp(502, 'O Melhor Envio não concluiu a autorização. Confira o aplicativo e o endereço de callback cadastrados.');
  }
  return { accessToken: d.access_token as string, refreshToken: d.refresh_token as string, expiresIn: Number(d.expires_in ?? 0) };
}

export async function concluirAutorizacao(banco: Banco, config: Config, code: string, state: string, buscar: typeof fetch = fetch) {
  garantirConfiguracao(config);
  if (!code || code.length > 2048 || !state || state.length > 256) throw new ErroHttp(400, 'Retorno de autorização inválido.');
  const [pendente] = await banco.query(
    'delete from estados_oauth_logistica where estado_hash=$1 and expira_em>now() returning loja_id',
    [hashEstado(state)],
  );
  if (!pendente) throw new ErroHttp(400, 'Esta autorização expirou ou já foi utilizada. Volte à Central do Vendedor e tente novamente.');
  const tokens = await tokenRequest(config, new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.melhorEnvioClientId,
    client_secret: config.melhorEnvioClientSecret,
    redirect_uri: config.melhorEnvioRedirectUri,
    code,
  }), buscar);
  if (!Number.isFinite(tokens.expiresIn) || tokens.expiresIn <= 0) throw new ErroHttp(502, 'O Melhor Envio retornou um prazo de token inválido.');
  await banco.query(
    `insert into integracoes_logistica (loja_id,provedor,access_token_cifrado,refresh_token_cifrado,access_token_expira_em)
     values ($1,'MELHOR_ENVIO',$2,$3,now()+($4::text || ' seconds')::interval)
     on conflict (loja_id) do update set provedor='MELHOR_ENVIO',access_token_cifrado=excluded.access_token_cifrado,
       refresh_token_cifrado=excluded.refresh_token_cifrado,access_token_expira_em=excluded.access_token_expira_em,atualizado_em=now()`,
    [pendente.loja_id, cifrar(tokens.accessToken), cifrar(tokens.refreshToken), tokens.expiresIn],
  );
  await banco.query('update lojas set melhor_envio_conectado=true where id=$1', [pendente.loja_id]);
  return { lojaId: pendente.loja_id as string };
}

export async function desconectar(banco: Banco, lojaId: string) {
  await banco.query('delete from integracoes_logistica where loja_id=$1', [lojaId]);
  await banco.query('update lojas set melhor_envio_conectado=false where id=$1', [lojaId]);
}

export async function estadoDaConexao(banco: Banco, lojaId: string) {
  const [r] = await banco.query('select access_token_expira_em,vinculada_em from integracoes_logistica where loja_id=$1 and provedor=\'MELHOR_ENVIO\'', [lojaId]);
  return { conectado: !!r, expiraEm: r?.access_token_expira_em ?? null, vinculadaEm: r?.vinculada_em ?? null };
}

async function tokenAtual(banco: Banco, config: Config, lojaId: string, buscar: typeof fetch): Promise<string> {
  const [r] = await banco.query('select * from integracoes_logistica where loja_id=$1 and provedor=\'MELHOR_ENVIO\'', [lojaId]);
  if (!r) throw new ErroHttp(409, 'Esta loja ainda não conectou o Melhor Envio.');
  const access = String(decifrar(r.access_token_cifrado));
  if (new Date(r.access_token_expira_em).getTime() > Date.now() + 60_000) return access;
  const refresh = String(decifrar(r.refresh_token_cifrado));
  const tokens = await tokenRequest(config, new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: config.melhorEnvioClientId,
    client_secret: config.melhorEnvioClientSecret,
    refresh_token: refresh,
  }), buscar);
  if (!Number.isFinite(tokens.expiresIn) || tokens.expiresIn <= 0) throw new ErroHttp(502, 'O Melhor Envio retornou um prazo de token inválido.');
  await banco.query(
    `update integracoes_logistica set access_token_cifrado=$2,refresh_token_cifrado=$3,
       access_token_expira_em=now()+($4::text || ' seconds')::interval,atualizado_em=now() where loja_id=$1`,
    [lojaId, cifrar(tokens.accessToken), cifrar(tokens.refreshToken), tokens.expiresIn],
  );
  return tokens.accessToken;
}

function decimalReais(v: unknown) {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

function normalizarOpcoes(body: unknown): OpcaoFreteNacional[] {
  const raw = Array.isArray(body) ? body : body && typeof body === 'object' && Array.isArray((body as any).data) ? (body as any).data : [];
  return raw.flatMap((r: any) => {
    const precoCentavos = decimalReais(r?.custom_price ?? r?.price);
    const prazoDias = Number(r?.custom_delivery_time ?? r?.delivery_time);
    const idServico = String(r?.id ?? '');
    const empresaId = String(r?.company?.id ?? r?.company_id ?? '');
    if (!idServico || precoCentavos == null || !Number.isInteger(prazoDias) || prazoDias < 0) return [];
    return [{
      id: `${empresaId}:${idServico}`,
      servicoId: idServico,
      transportadoraId: empresaId,
      transportadora: String(r?.company?.name ?? r?.company_name ?? 'Transportadora'),
      modalidade: String(r?.name ?? 'Envio'),
      precoCentavos,
      prazoDias,
      pacotes: Array.isArray(r?.packages) ? r.packages : [],
      dadosFornecedor: r as Record<string, unknown>,
    }];
  });
}

async function requisitarCotacao(token: string, config: Config, payload: unknown, buscar: typeof fetch) {
  const base = oauthBase(config.melhorEnvioAmbiente);
  const r = await buscar(`${base}${API}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': config.melhorEnvioUserAgent },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}

export async function cotar(
  banco: Banco,
  config: Config,
  loja: Linha,
  cepDestino: string,
  itens: ItemCalculoFrete[],
  buscar: typeof fetch = fetch,
): Promise<OpcaoFreteNacional[]> {
  garantirConfiguracao(config);
  const cepOrigem = String(loja.endereco?.cep ?? '').replace(/\D/g, '');
  if (cepOrigem.length !== 8) throw new ErroHttp(409, 'A loja precisa cadastrar um CEP de origem válido para cotar frete nacional.');
  if (!/^\d{8}$/.test(cepDestino)) throw new ErroHttp(400, 'Informe um CEP de destino válido com 8 números.');
  if (!itens.length) throw new ErroHttp(400, 'Informe ao menos um produto para cotar o envio.');
  const products = itens.map((p) => {
    if (![p.pesoGramas,p.alturaCm,p.larguraCm,p.comprimentoCm].every((n) => Number.isFinite(n) && n > 0)) {
      throw new ErroHttp(409, `Cadastre peso e dimensões de embalagem de ${p.nome} para consultar transportadoras.`);
    }
    if (!Number.isInteger(p.quantidade) || p.quantidade < 1 || p.quantidade > 99) throw new ErroHttp(400, 'Quantidade inválida para cotar o frete.');
    return {
      id: p.id,
      width: p.larguraCm,
      height: p.alturaCm,
      length: p.comprimentoCm,
      weight: p.pesoGramas / 1000,
      insurance_value: p.precoCentavos / 100,
      quantity: p.quantidade,
    };
  });
  const payload = { from: { postal_code: cepOrigem }, to: { postal_code: cepDestino }, products, options: { receipt: false, own_hand: false } };
  let token = await tokenAtual(banco, config, loja.id, buscar);
  let resposta = await requisitarCotacao(token, config, payload, buscar);
  if (resposta.status === 401) {
    const [r] = await banco.query('select refresh_token_cifrado from integracoes_logistica where loja_id=$1', [loja.id]);
    if (r) {
      const refresh = String(decifrar(r.refresh_token_cifrado));
      const tokens = await tokenRequest(config, new URLSearchParams({ grant_type: 'refresh_token', client_id: config.melhorEnvioClientId, client_secret: config.melhorEnvioClientSecret, refresh_token: refresh }), buscar);
      await banco.query(`update integracoes_logistica set access_token_cifrado=$2,refresh_token_cifrado=$3,access_token_expira_em=now()+($4::text || ' seconds')::interval,atualizado_em=now() where loja_id=$1`, [loja.id,cifrar(tokens.accessToken),cifrar(tokens.refreshToken),tokens.expiresIn]);
      token = tokens.accessToken;
      resposta = await requisitarCotacao(token, config, payload, buscar);
    }
  }
  if (resposta.status === 401) {
    await desconectar(banco, loja.id);
    throw new ErroHttp(409, 'A autorização do Melhor Envio expirou. Conecte novamente a conta da loja.');
  }
  if (resposta.status === 422) throw new ErroHttp(409, 'O Melhor Envio não encontrou modalidade para estes CEPs e produtos. Confira as medidas e tente outro CEP.');
  if (resposta.status < 200 || resposta.status >= 300) throw new ErroHttp(502, 'A cotação do Melhor Envio falhou. Tente novamente em alguns minutos.');
  const opcoes = normalizarOpcoes(resposta.body);
  if (!opcoes.length) throw new ErroHttp(409, 'Nenhuma transportadora disponível para esta rota e estes produtos.');
  return opcoes.sort((a,b) => a.precoCentavos - b.precoCentavos || a.prazoDias - b.prazoDias);
}

export async function persistirCotacao(banco: Banco, lojaId: string, clienteId: string | null, cepDestino: string, itens: ItemCalculoFrete[], opcoes: OpcaoFreteNacional[]) {
  const [r] = await banco.query(
    `insert into cotacoes_frete (loja_id,cliente_id,cep_destino_hash,itens_hash,opcoes,expira_em)
     values ($1,$2,$3,$4,$5,now()+interval '5 minutes') returning id,expira_em`,
    [lojaId, clienteId, indiceCego(cepDestino), indiceCego(JSON.stringify(itens.map(({id,quantidade})=>({id,quantidade})).sort((a,b)=>a.id.localeCompare(b.id)))), JSON.stringify(opcoes)],
  );
  return { cotacaoId: r.id as string, expiraEm: r.expira_em, opcoes: opcoes.map(({dadosFornecedor: _privado, ...o}) => o) };
}

export async function validarCotacao(banco: Banco, lojaId: string, clienteId: string, cotacaoId: string, servicoId: string, cepDestino: string, itens: ItemCalculoFrete[]) {
  const [r] = await banco.query(`select * from cotacoes_frete where id=$1 and loja_id=$2 and (cliente_id=$3 or cliente_id is null) and pedido_id is null and expira_em>now()`, [cotacaoId,lojaId,clienteId]);
  if (!r) throw new ErroHttp(409, 'A cotação de frete expirou. Calcule novamente antes de pagar.');
  if (r.cep_destino_hash !== indiceCego(cepDestino)) throw new ErroHttp(409, 'O CEP mudou desde a cotação. Calcule o frete novamente.');
  const hash = indiceCego(JSON.stringify(itens.map(({id,quantidade})=>({id,quantidade})).sort((a,b)=>a.id.localeCompare(b.id))));
  if (r.itens_hash !== hash) throw new ErroHttp(409, 'Os produtos ou quantidades mudaram. Calcule o frete novamente.');
  const opcoes = Array.isArray(r.opcoes) ? r.opcoes : JSON.parse(r.opcoes);
  const opcao = (opcoes as OpcaoFreteNacional[]).find((o) => o.id === servicoId);
  if (!opcao) throw new ErroHttp(400, 'Escolha uma modalidade que veio da cotação.');
  return { cotacao: r as Linha, opcao };
}

async function requisitarEndpoint(token:string,config:Config,caminho:string,metodo:string,payload:unknown,buscar:typeof fetch) {
  const base=oauthBase(config.melhorEnvioAmbiente);
  const response=await buscar(`${base}${caminho}`,{
    method:metodo,
    headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Content-Type':'application/json','User-Agent':config.melhorEnvioUserAgent},
    ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
    signal:AbortSignal.timeout(20000),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}

function valorDeResposta(d: any) {
  const item=Array.isArray(d?.data)?d.data[0]:d?.data?.order??d?.data??d;
  const id=item?.id??item?.order_id??item?.order?.id;
  const valor=decimalReais(item?.custom_price??item?.price??item?.value??item?.amount?.value);
  return {id:typeof id==='string'||typeof id==='number'?String(id):'',valor,item};
}

function volumeDoPacote(p:any) {
  const pacote=p?.package??p;
  const altura=Number(pacote?.height??pacote?.altura);
  const largura=Number(pacote?.width??pacote?.largura);
  const comprimento=Number(pacote?.length??pacote?.comprimento);
  const peso=Number(pacote?.weight??pacote?.peso);
  if (![altura,largura,comprimento,peso].every((n)=>Number.isFinite(n)&&n>0)) return null;
  return {height:altura,width:largura,length:comprimento,weight:peso};
}

/** Lança o frete escolhido no carrinho Better Envio, sem debitar saldo ainda. */
export async function adicionarEtiquetaAoCarrinho(banco:Banco,config:Config,lojaId:string,pedidoId:string,documentoFiscalTipo:unknown,chaveFiscal:unknown,inscricaoEstadual:unknown,buscar:typeof fetch=fetch) {
  garantirConfiguracao(config);
  if(!/^[0-9a-f-]{36}$/i.test(pedidoId)) throw new ErroHttp(404,'Pedido não encontrado.');
  if(documentoFiscalTipo!=='NFE'&&documentoFiscalTipo!=='DCE') throw new ErroHttp(400,'Informe se o envio usará chave de Nota Fiscal ou de Declaração de Conteúdo.');
  const chave=typeof chaveFiscal==='string'?chaveFiscal.replace(/\s/g,''):'';
  if(!/^\d{44}$/.test(chave)) throw new ErroHttp(400,'A chave fiscal precisa ter 44 números.');
  const ie=typeof inscricaoEstadual==='string'?inscricaoEstadual.trim().slice(0,30):'';
  // Resolve/renova a autorização antes de reservar um envio no banco. Assim uma
  // falha de credencial nunca deixa o pedido preso em CRIANDO_CARRINHO.
  const token=await tokenAtual(banco,config,lojaId,buscar);
  const preparado=await banco.transacao(async(tx)=>{
    const [p]=await tx.query(
      `select p.id as pedido_id,p.numero,p.loja_id,p.cliente_id,p.status,p.pago_em,p.itens,p.subtotal_centavos,p.desconto_centavos,p.endereco,p.frete_provedor,p.frete_servico,
        l.tipo_documento,l.documento,l.nome_fantasia,l.endereco as endereco_origem,u.email as responsavel_email,u.celular as responsavel_celular,
        c.nome as cliente_nome,c.email as cliente_email,c.celular as cliente_celular,c.cpf as cliente_cpf
       from pedidos p join lojas l on l.id=p.loja_id join usuarios u on u.id=l.dono_id left join usuarios c on c.id=p.cliente_id
       where p.id=$1 and p.loja_id=$2 for update of p`,[pedidoId,lojaId]);
    if(!p) throw new ErroHttp(404,'Pedido não encontrado nesta loja.');
    if(p.status!=='PRONTO'||!p.pago_em) throw new ErroHttp(409,'A etiqueta fica disponível depois que o pedido estiver pago e pronto para postar.');
    if(p.frete_provedor!=='MELHOR_ENVIO') throw new ErroHttp(409,'Este pedido não foi cotado para entrega nacional pelo Melhor Envio.');
    const [existente]=await tx.query('select id,status,valor_centavos from envios where pedido_id=$1',[pedidoId]);
    if(existente) throw new ErroHttp(409,`Este pedido já possui uma solicitação de etiqueta (${existente.status}).`);
    const enderecoOrigem=typeof p.endereco_origem==='string'?JSON.parse(p.endereco_origem):p.endereco_origem;
    const enderecoDestino=decifrarJson(p.endereco);
    const frete=typeof p.frete_servico==='string'?JSON.parse(p.frete_servico):p.frete_servico;
    const pacotesOriginais=Array.isArray(frete?.pacotes)?frete.pacotes:[];
    const volumes=pacotesOriginais.flatMap((x:any)=>Array.isArray(x?.packages)?x.packages:Array.isArray(x?.volumes)?x.volumes:[x]).map(volumeDoPacote).filter(Boolean);
    if(!volumes.length) throw new ErroHttp(409,'A transportadora não devolveu os volumes da cotação. Faça uma nova cotação com as medidas dos produtos.');
    if(!ie&&p.tipo_documento==='CNPJ'&&documentoFiscalTipo==='NFE') throw new ErroHttp(400,'Informe a Inscrição Estadual da loja para usar Nota Fiscal.');
    const documentoLoja=String(decifrar(p.documento)??'').replace(/\D/g,'');
    const documentoCliente=String(decifrar(p.cliente_cpf)??'').replace(/\D/g,'');
    const telefone=String(decifrar(p.responsavel_celular)??'').replace(/\D/g,'');
    const nomeDestino=String(p.cliente_nome??'');
    const itens=Array.isArray(p.itens)?p.itens:[];
    if(!itens.length||!enderecoOrigem?.cep||!enderecoDestino?.cep||!documentoCliente||!telefone||!nomeDestino) throw new ErroHttp(409,'Faltam dados fiscais ou endereço necessários para gerar a etiqueta.');
    const origem={name:p.nome_fantasia,email:p.responsavel_email,phone:String(enderecoOrigem.telefone??telefone).replace(/\D/g,''),
      ...(p.tipo_documento==='CNPJ'?{company_document:documentoLoja,state_register:documentoFiscalTipo==='DCE'?'ISENTO':ie}:{document:documentoLoja}),
      address:enderecoOrigem.logradouro,complement:enderecoOrigem.complemento??'',number:enderecoOrigem.numero,district:enderecoOrigem.bairro,
      city:enderecoOrigem.cidade,postal_code:String(enderecoOrigem.cep).replace(/\D/g,''),country_id:'BR',state_abbr:String(enderecoOrigem.uf).toUpperCase()};
    const destino={name:nomeDestino,email:p.cliente_email,phone:String(decifrar(p.cliente_celular)??'').replace(/\D/g,''),document:documentoCliente,
      address:enderecoDestino.logradouro,complement:enderecoDestino.complemento??'',number:enderecoDestino.numero,district:enderecoDestino.bairro,
      city:enderecoDestino.cidade,postal_code:String(enderecoDestino.cep).replace(/\D/g,''),country_id:'BR',state_abbr:String(enderecoDestino.uf).toUpperCase()};
    for(const a of [origem,destino]) if(!a.name||!a.email||!a.phone||!a.address||!a.number||!a.district||!a.city||!/^[0-9]{8}$/.test(a.postal_code)||!/^[A-Z]{2}$/.test(a.state_abbr)) throw new ErroHttp(409,'Confira os dados de origem e destino. O Melhor Envio exige endereço, telefone, e-mail e documento completos.');
    const idInterno=randomBytes(16).toString('hex');
    const [envio]=await tx.query(
      `insert into envios (pedido_id,loja_id,provedor,provedor_envio_id,transportadora,modalidade,status)
       values ($1,$2,'MELHOR_ENVIO',$3,$4,$5,'CRIANDO_CARRINHO') returning id`,
      [pedidoId,lojaId,`ilook-pendente-${idInterno}`,frete.transportadora,frete.modalidade],
    );
    return {envioId:envio.id,numero:Number(p.numero),pedidoId,lojaId,frete,origem,destino,volumes,
      produtos:itens.map((i:any)=>({name:String(i.nome).slice(0,200),quantity:String(i.quantidade),unitary_value:(Number(i.precoCentavos)/100).toFixed(2)})),
      options:{platform:'iLook',reminder:`Pedido iLook #${p.numero}`,insurance_value:Math.max(0,Number(p.subtotal_centavos)-Number(p.desconto_centavos??0))/100,
        receipt:false,own_hand:false,reverse:false,non_commercial:documentoFiscalTipo==='DCE',
        ...(documentoFiscalTipo==='NFE'?{invoice:{key:chave}}:{dce:{key:chave}})},
    };
  });
  const envioPayload={service:Number(preparado.frete.servicoId),from:preparado.origem,to:preparado.destino,products:preparado.produtos,volumes:preparado.volumes,options:preparado.options,
    tags:[{tag:`iLook pedido ${preparado.numero}`,url:null}]};
  const resposta=await requisitarEndpoint(token,config,'/api/v2/me/cart','POST',envioPayload,buscar);
  if(resposta.status<200||resposta.status>=300){
    if(resposta.status>=400&&resposta.status<500) await banco.query('delete from envios where id=$1 and status=\'CRIANDO_CARRINHO\'',[preparado.envioId]);
    else await banco.query('update envios set status=\'ERRO_CARRINHO\',atualizado_em=now() where id=$1',[preparado.envioId]);
    throw new ErroHttp(resposta.status>=500?502:409,'O Melhor Envio não adicionou esta etiqueta ao carrinho. Confira os dados fiscais, o serviço e os dados do endereço.');
  }
  const result=valorDeResposta(resposta.body);
  if(!result.id||result.valor==null){
    await banco.query('update envios set status=\'REVISAR_CARRINHO\',atualizado_em=now() where id=$1',[preparado.envioId]);
    throw new ErroHttp(502,'O Melhor Envio criou o item, mas não retornou o ID ou o preço para conferência. O suporte precisa localizar este pedido antes de tentar novamente.');
  }
  await banco.query(`update envios set provedor_envio_id=$2,valor_centavos=$3,status='CARRINHO',atualizado_em=now() where id=$1`,[preparado.envioId,result.id,result.valor]);
  return {id:preparado.envioId,status:'CARRINHO',valorCentavos:result.valor,transportadora:preparado.frete.transportadora,modalidade:preparado.frete.modalidade};
}

/** Cobra o saldo da carteira do Melhor Envio somente após a loja apertar “Pagar e gerar”. */
export async function confirmarCompraEtiqueta(banco:Banco,config:Config,lojaId:string,pedidoId:string,buscar:typeof fetch=fetch) {
  garantirConfiguracao(config);
  const token=await tokenAtual(banco,config,lojaId,buscar);
  const reservado=await banco.transacao(async(tx)=>{
    const [e]=await tx.query('select e.*,p.status as pedido_status,p.pago_em from envios e join pedidos p on p.id=e.pedido_id where e.pedido_id=$1 and e.loja_id=$2 and e.provedor=\'MELHOR_ENVIO\' for update of e,p',[pedidoId,lojaId]);
    if(!e) throw new ErroHttp(404,'Etiqueta não encontrada para este pedido.');
    if(!e.pago_em) throw new ErroHttp(409,'O pedido precisa estar pago antes da etiqueta.');
    if(e.status==='CARRINHO'){
      if(e.pedido_status!=='PRONTO') throw new ErroHttp(409,'O pedido precisa estar pronto para comprar a etiqueta.');
      await tx.query('update envios set status=\'PAGANDO\',atualizado_em=now() where id=$1',[e.id]);
      return {id:e.id,provedorEnvioId:e.provedor_envio_id,valorCentavos:Number(e.valor_centavos),acao:'pagar' as const};
    }
    if(e.status==='PAGO'||e.status==='FALHA_GERACAO'){
      if(!['PRONTO','AGUARDANDO_POSTAGEM'].includes(e.pedido_status)) throw new ErroHttp(409,'Este pedido já avançou para a transportadora; não é possível gerar a etiqueta novamente.');
      await tx.query('update envios set status=\'GERANDO\',atualizado_em=now() where id=$1',[e.id]);
      return {id:e.id,provedorEnvioId:e.provedor_envio_id,valorCentavos:Number(e.valor_centavos),acao:'gerar' as const};
    }
    throw new ErroHttp(409,`A etiqueta está em ${e.status} e não pode ser comprada novamente.`);
  });
  if(reservado.acao==='pagar'){
    let pagamento:{status:number;body:any};
    try {
      pagamento=await requisitarEndpoint(token,config,'/api/v2/me/shipment/checkout','POST',{orders:[reservado.provedorEnvioId]},buscar);
    } catch {
      await banco.query('update envios set status=\'PAGAMENTO_PENDENTE\',atualizado_em=now() where id=$1 and status=\'PAGANDO\'',[reservado.id]);
      throw new ErroHttp(502,'Não foi possível confirmar se o Melhor Envio cobrou o frete. Consulte a carteira e o painel antes de repetir, para evitar um segundo débito.');
    }
    if(pagamento.status<200||pagamento.status>=300){
      if(pagamento.status>=400&&pagamento.status<500) await banco.query('update envios set status=\'CARRINHO\',atualizado_em=now() where id=$1 and status=\'PAGANDO\'',[reservado.id]);
      else await banco.query('update envios set status=\'PAGAMENTO_PENDENTE\',atualizado_em=now() where id=$1 and status=\'PAGANDO\'',[reservado.id]);
      throw new ErroHttp(pagamento.status>=500?502:409,'O Melhor Envio não confirmou o pagamento. Verifique o saldo da carteira e o painel antes de tentar novamente.');
    }
    await banco.query('update envios set status=\'PAGO\',atualizado_em=now() where id=$1 and status=\'PAGANDO\'',[reservado.id]);
    const [reivindicado]=await banco.query("update envios set status='GERANDO',atualizado_em=now() where id=$1 and status='PAGO' returning id",[reservado.id]);
    if(!reivindicado) throw new ErroHttp(409,'O pagamento foi confirmado, mas outra atualização já está processando a etiqueta. Consulte o rastreio antes de tentar novamente.');
  }
  let geracao:{status:number;body:any};
  try {
    geracao=await requisitarEndpoint(token,config,'/api/v2/me/shipment/generate','POST',{orders:[reservado.provedorEnvioId]},buscar);
  } catch {
    await banco.query("update envios set status='GERACAO_PENDENTE',atualizado_em=now() where id=$1 and status='GERANDO'",[reservado.id]);
    throw new ErroHttp(502,'O pagamento do frete já foi processado, mas a confirmação de geração não chegou. Não repita a compra; consulte o painel do Melhor Envio ou o suporte.');
  }
  if(geracao.status<200||geracao.status>=300){
    await banco.query('update envios set status=\'FALHA_GERACAO\',atualizado_em=now() where id=$1 and status=\'GERANDO\'',[reservado.id]);
    throw new ErroHttp(502,'O frete foi pago, mas a transportadora não aceitou a geração da etiqueta. Use “Tentar gerar etiqueta” para repetir sem novo débito.');
  }
  return {id:reservado.id,status:'GERANDO',valorCentavos:reservado.valorCentavos};
}

export async function imprimirEtiqueta(banco:Banco,config:Config,lojaId:string,pedidoId:string,buscar:typeof fetch=fetch) {
  const [e]=await banco.query('select * from envios where pedido_id=$1 and loja_id=$2 and provedor=\'MELHOR_ENVIO\'',[pedidoId,lojaId]);
  if(!e) throw new ErroHttp(404,'Envio não encontrado.');
  if(!['ETIQUETA_GERADA','generated'].includes(e.status)) throw new ErroHttp(409,'A etiqueta ainda está sendo gerada pela transportadora. Aguarde a atualização do rastreio.');
  if(e.etiqueta_url) return {url:e.etiqueta_url};
  const token=await tokenAtual(banco,config,lojaId,buscar);
  const resposta=await requisitarEndpoint(token,config,'/api/v2/me/shipment/print','POST',{orders:[e.provedor_envio_id],mode:'public'},buscar);
  if(resposta.status<200||resposta.status>=300) throw new ErroHttp(502,'Não foi possível criar o link da etiqueta. Tente novamente em instantes.');
  const body=resposta.body as any;
  const url=String(body?.url??body?.data?.url??body?.data?.[0]?.url??'');
  if(!url.startsWith('https://')) throw new ErroHttp(502,'O Melhor Envio não devolveu um link HTTPS de impressão.');
  await banco.query('update envios set etiqueta_url=$2,atualizado_em=now() where id=$1',[e.id,url]);
  return {url};
}

export async function rastreioPedidoNacional(banco:Banco,pedidoId:string,clienteId:string) {
  const [p]=await banco.query('select p.status,p.frete_provedor from pedidos p where p.id=$1 and p.cliente_id=$2',[pedidoId,clienteId]);
  if(!p||p.frete_provedor!=='MELHOR_ENVIO') return null;
  const [e]=await banco.query('select status,rastreio_codigo,rastreio_url,transportadora,modalidade,previsao_entrega,ultima_atualizacao from envios where pedido_id=$1',[pedidoId]);
  const eventos=e?await banco.query('select status,descricao,local,ocorrido_em,recebido_em from eventos_envio where envio_id=(select id from envios where pedido_id=$1) order by ocorrido_em nulls last,recebido_em',[pedidoId]):[];
  const iso=(v:unknown)=>v instanceof Date?v.toISOString():v==null?null:String(v);
  return {status:p.status,tipo:'NACIONAL',entregador:null,posicao:null,envio:e?{status:e.status,codigoRastreio:e.rastreio_codigo??null,urlRastreio:e.rastreio_url??null,
    transportadora:e.transportadora??null,modalidade:e.modalidade??null,previsaoEntrega:iso(e.previsao_entrega),ultimaAtualizacao:iso(e.ultima_atualizacao),
    eventos:eventos.map(x=>({status:x.status,descricao:x.descricao,local:x.local??null,em:iso(x.ocorrido_em??x.recebido_em)}))}:null};
}
