/**
 * ENTREGADORES: cadastro e aprovação, ficar disponível, posição (GPS), ofertas de corrida em rodadas
 * (raio e acréscimo sobem se ninguém aceita), aceitar (um entregador e uma corrida por vez), coleta,
 * entrega com o código do cliente, ganhos e rastreio para o cliente e a loja.
 *
 * Privacidade: antes de pegar o pedido, o entregador vê só o bairro do destino. O endereço completo e o
 * primeiro nome do cliente aparecem depois da coleta. O código de entrega nunca aparece para ele.
 */
import { exigirAceites, registrarAceites } from './aceites';
import {
  DESPACHO_PADRAO,
  ETAPAS_ENTREGADOR,
  coordenadaValida,
  distanciaMetros,
  errosDeTodasAsEtapas,
  identificarChavePix,
  lerData,
  normalizarPlaca,
  rodada,
  semErros,
  somenteDigitos,
  statusFinal,
  validarChavePix,
  validarTitularidadeChavePix,
  type FormEntregador,
  type StatusPedido,
} from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { cifrar, decifrar, decifrarJson, indiceCego } from '../cofre';
import { conflito, ErroHttp, exigir, naoEncontrado, pedidoInvalido, proibido } from '../erros';
import { gerarHashSenha, iguaisSemVazarTempo, novoToken } from '../seguranca';
import { usuarioDTO } from './formatos';
import { ehUuid } from './lojas';
import { REPASSE_LIBERADO } from './repasses';
import { aplicar, mudar, type Contexto } from './pedidos';
import { avisarUsuario } from '../avisos/push';
import { verificarCapacidadePedidos } from './operacao-cidades';

/** Status em que o pedido está com um entregador. */
export const STATUS_EM_CORRIDA: StatusPedido[] = ['ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO', 'PROBLEMA_NA_ENTREGA'];
/** O que o entregador pode mudar pelo app (ENTREGUE só com o código, em finalizar). */
const MUDANCAS_DO_ENTREGADOR = new Set<StatusPedido>(['ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO', 'PROBLEMA_NA_ENTREGA', 'BUSCANDO_ENTREGADOR']);

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const isoParaBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const brParaIso = (br: string) => lerData(br)!.toISOString().slice(0, 10);
const primeiroNome = (nome: unknown) => String(nome ?? '').trim().split(/\s+/)[0] ?? '';
export const VERSAO_CONSENTIMENTO_LOCALIZACAO = 'LOCALIZACAO_ENTREGADOR_V1';

// ---------------------------------------------------------------- Cadastro

function formEntregador(corpo: any): FormEntregador {
  const t = (k: string) => texto(corpo?.[k]);
  const veiculo = t('veiculo');
  return {
    nome: t('nome').trim().replace(/\s+/g, ' '),
    cpf: t('cpf'),
    nascimento: t('nascimento'),
    celular: t('celular'),
    email: t('email').trim().toLowerCase(),
    senha: t('senha'),
    confirmacao: t('confirmacao'),
    veiculo: veiculo === 'BICICLETA' || veiculo === 'MOTO' || veiculo === 'CARRO' ? veiculo : '',
    placa: t('placa'),
    cnh: t('cnh'),
    categoriaCnh: t('categoriaCnh').toUpperCase(),
    primeiraHabilitacao: t('primeiraHabilitacao'),
    chavePix: t('chavePix').trim(),
    declaracao: corpo?.declaracao === true,
  };
}

/**
 * "Quero ser entregador". Sem login: cria a conta e o cadastro. Já logado: usa os dados da conta
 * (o CPF da chave Pix tem que ser o da conta).
 */
export async function cadastrarEntregador(banco: Banco, corpo: unknown, logado?: Linha) {
  const form = formEntregador(corpo);
  if (logado) {
    Object.assign(form, {
      nome: logado.nome,
      cpf: String(decifrar(logado.cpf)),
      nascimento: isoParaBr(String(decifrar(logado.nascimento))),
      celular: String(decifrar(logado.celular)),
      email: logado.email,
      senha: 'ja-tem-conta-1',
      confirmacao: 'ja-tem-conta-1',
    });
  }
  const erros = errosDeTodasAsEtapas(form, ETAPAS_ENTREGADOR);
  if (!semErros(erros)) throw pedidoInvalido('Confira os campos do cadastro de entregador.', erros);
  const documentos = exigirAceites(corpo, ['ENTREGADOR'], 'declaracao');

  const comCnh = form.veiculo !== 'BICICLETA';
  try {
    return await banco.transacao(async (tx) => {
      let usuario = logado;
      let token: string | null = null;
      if (!usuario) {
        const cpf = somenteDigitos(form.cpf);
        [usuario] = await tx.query(
          `insert into usuarios (nome, cpf, cpf_indice, email, celular, nascimento, senha_hash) values ($1, $2, $3, $4, $5, $6, $7) returning *`,
          [form.nome, cifrar(cpf), indiceCego(cpf), form.email, cifrar(somenteDigitos(form.celular)), cifrar(brParaIso(form.nascimento)), await gerarHashSenha(form.senha)],
        );
        const sessao = novoToken();
        await tx.query(`insert into sessoes (token_hash, usuario_id, expira_em) values ($1, $2, now() + interval '30 days')`, [sessao.hash, usuario!.id]);
        token = sessao.token;
      }
      const [e] = await tx.query(
        `insert into entregadores (usuario_id, veiculo, placa, cnh, categoria_cnh, primeira_habilitacao, chave_pix, tipo_chave_pix)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
        [
          usuario!.id,
          form.veiculo,
          comCnh ? cifrar(normalizarPlaca(form.placa)) : null,
          comCnh ? cifrar(somenteDigitos(form.cnh)) : null,
          comCnh ? form.categoriaCnh : null,
          comCnh ? cifrar(brParaIso(form.primeiraHabilitacao)) : null,
          cifrar(form.chavePix),
          identificarChavePix(form.chavePix),
        ],
      );
      await registrarAceites(tx, usuario!.id, documentos, corpo);
      return { token, usuario: usuarioDTO(usuario!, null, e) };
    });
  } catch (e: any) {
    if (e?.code === '23505') {
      const d = String(e?.detail ?? e?.message ?? '');
      if (d.includes('usuario_id')) throw conflito('Esta conta já tem cadastro de entregador.');
      if (d.includes('email')) throw conflito('Já existe uma conta com este e-mail. Entre nela e cadastre-se como entregador.');
      if (d.includes('cpf')) throw conflito('Já existe uma conta com este CPF. Entre nela e cadastre-se como entregador.');
    }
    throw e;
  }
}

export async function entregadorDoUsuario(banco: Banco, usuarioId: string): Promise<Linha | null> {
  const [e] = await banco.query('select * from entregadores where usuario_id = $1', [usuarioId]);
  return e ?? null;
}

async function meuEntregador(banco: Banco, usuarioId: string) {
  const e = await entregadorDoUsuario(banco, usuarioId);
  if (!e) throw proibido('Esta conta não é de entregador.');
  return e;
}

function exigirAprovado(e: Linha) {
  if (e.situacao === 'APROVADO') return;
  if (e.situacao === 'EM_ANALISE') throw conflito('Seu cadastro ainda está em análise.');
  if (e.situacao === 'REPROVADO') throw conflito(`Cadastro não aprovado: ${e.motivo ?? 'fale com o suporte.'}`);
  throw conflito('Seu acesso de entregador está bloqueado. Fale com o suporte.');
}

function entregadorDTO(e: Linha, corridaId: string | null = null) {
  return {
    id: e.id,
    situacao: e.situacao,
    motivo: e.motivo ?? null,
    veiculo: e.veiculo,
    disponivel: !!e.disponivel,
    temPosicao: e.lat != null && e.lng != null,
    corridaAtualId: corridaId,
  };
}

async function corridaAtualId(banco: Banco, entregadorId: string) {
  const [p] = await banco.query('select id from pedidos where entregador_id = $1 and status = any($2::text[]) limit 1', [entregadorId, STATUS_EM_CORRIDA]);
  return (p?.id as string) ?? null;
}

export async function meuCadastro(banco: Banco, usuarioId: string) {
  const e = await meuEntregador(banco, usuarioId);
  const [ativo] = await banco.query(`select 1 from consentimento_localizacao_entregador
    where usuario_id=$1 and consentido and revogado_em is null and encerrado_em is null limit 1`, [usuarioId]);
  return { ...entregadorDTO(e, await corridaAtualId(banco, e.id)), localizacaoConsentida: !!ativo };
}

type TipoDocumentoEntregador = 'IDENTIDADE_FRENTE' | 'IDENTIDADE_VERSO' | 'SELFIE' | 'CNH_FRENTE' | 'CRLV' | 'CURSO_MOTOFRETE' | 'COMPROVANTE_ENDERECO';
const TIPOS_DOCUMENTO_ENTREGADOR = new Set<TipoDocumentoEntregador>(['IDENTIDADE_FRENTE','IDENTIDADE_VERSO','SELFIE','CNH_FRENTE','CRLV','CURSO_MOTOFRETE','COMPROVANTE_ENDERECO']);

export async function meusDocumentos(banco: Banco, usuarioId: string) {
  const e = await meuEntregador(banco, usuarioId);
  return banco.query('select tipo,situacao,motivo,enviado_em,revisado_em from documentos_entregador where entregador_id=$1 order by tipo', [e.id]);
}

export async function documentosDoEntregadorAdmin(banco: Banco, id: string) {
  if (!ehUuid(id)) throw naoEncontrado('Entregador não encontrado.');
  const [e] = await banco.query('select id from entregadores where id=$1', [id]);
  if (!e) throw naoEncontrado('Entregador não encontrado.');
  return banco.query('select tipo,situacao,motivo,enviado_em,revisado_em from documentos_entregador where entregador_id=$1 order by tipo', [id]);
}

/** Armazena documentos de análise criptografados pelo cofre do backend; não faz aprovação automática. */
export async function enviarDocumento(banco: Banco, usuarioId: string, corpo: any) {
  const e = await meuEntregador(banco, usuarioId);
  const tipo = texto(corpo?.tipo) as TipoDocumentoEntregador;
  exigir(TIPOS_DOCUMENTO_ENTREGADOR.has(tipo), 'Tipo de documento inválido.');
  const mime = texto(corpo?.mime);
  const imagem = texto(corpo?.imagemBase64);
  exigir(['image/jpeg','image/png','image/webp'].includes(mime), 'Envie uma imagem JPEG, PNG ou WebP.');
  exigir(imagem.length >= 100 && imagem.length <= 2_400_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(imagem), 'A imagem está inválida ou muito grande. Escolha uma imagem menor.');
  exigir(!imagem.startsWith('data:'), 'Envie somente os dados da imagem, sem o prefixo data:.');
  const ativos = await corridaAtualId(banco,e.id);
  if (ativos) throw conflito('Finalize a entrega em andamento antes de substituir documentos.');
  await banco.transacao(async (tx) => {
    await tx.query(
      `insert into documentos_entregador (entregador_id,tipo,conteudo_cifrado,mime,situacao,motivo,revisado_em,revisado_por)
       values ($1,$2,$3,$4,'EM_ANALISE',null,null,null)
       on conflict (entregador_id,tipo) do update set conteudo_cifrado=excluded.conteudo_cifrado,mime=excluded.mime,
         situacao='EM_ANALISE',motivo=null,enviado_em=now(),revisado_em=null,revisado_por=null`,
      [e.id,tipo,cifrar(imagem),mime],
    );
    if (e.situacao === 'APROVADO') {
      await tx.query('update entregadores set situacao=\'EM_ANALISE\',motivo=\'Documentos atualizados; aguardando nova análise.\',disponivel=false,lat=null,lng=null,posicao_em=null where id=$1', [e.id]);
      await tx.query('insert into auditoria_entregador (entregador_id,acao,detalhe) values ($1,$2,$3)', [e.id,'DOCUMENTO_ATUALIZADO',tipo]);
    }
  });
  return meusDocumentos(banco, usuarioId);
}

export async function definirDisponivel(banco: Banco, usuarioId: string, disponivel: unknown) {
  const e = await meuEntregador(banco, usuarioId);
  exigir(typeof disponivel === 'boolean', 'Informe se está disponível.');
  if (disponivel) exigirAprovado(e);
  const atual = await banco.transacao(async(tx)=>{
    const [estado]=await tx.query('select * from entregadores where id=$1 for update',[e.id]);
    const ativa=await corridaAtualId(tx,e.id);
    if(disponivel){
      if(estado.situacao!=='APROVADO')throw conflito('Só entregadores aprovados podem ficar disponíveis.');
      const [consentimento]=await tx.query('select id from consentimento_localizacao_entregador where usuario_id=$1 and consentido=true and revogado_em is null and encerrado_em is null order by consentido_em desc limit 1 for update',[usuarioId]);
      if(!consentimento)throw conflito('Leia e aceite a localização operacional antes de ficar disponível.');
    }
    const [resultado]=await tx.query(
    `update entregadores set disponivel=$2,
       lat=case when $2 or $3 then lat else null end,
       lng=case when $2 or $3 then lng else null end,
       posicao_em=case when $2 or $3 then posicao_em else null end
     where id=$1 returning *`,
    [e.id, disponivel, !!ativa],
    );
    if(!disponivel&&!ativa)await tx.query('update consentimento_localizacao_entregador set encerrado_em=now() where usuario_id=$1 and encerrado_em is null and revogado_em is null',[usuarioId]);
    return resultado;
  });
  return entregadorDTO(atual, await corridaAtualId(banco, e.id));
}

/** Registra consentimento explícito antes de ativar disponibilidade; não registra coordenadas. */
export async function consentirLocalizacao(banco:Banco,usuarioId:string,aceito:unknown){
  exigir(typeof aceito==='boolean','Informe se aceita o uso de localização.');
  const e=await meuEntregador(banco,usuarioId);
  if(!aceito){
    await banco.transacao(async(tx)=>{
      await tx.query('select id from entregadores where id=$1 for update',[e.id]);
      await tx.query('update consentimento_localizacao_entregador set revogado_em=now() where usuario_id=$1 and revogado_em is null and encerrado_em is null',[usuarioId]);
      await tx.query('update entregadores set disponivel=false,lat=null,lng=null,posicao_em=null where id=$1',[e.id]);
    });
    return {consentido:false};
  }
  exigirAprovado(e);
  return banco.transacao(async(tx)=>{
    await tx.query('select id from entregadores where id=$1 for update',[e.id]);
    const [existente]=await tx.query('select versao from consentimento_localizacao_entregador where usuario_id=$1 and consentido=true and revogado_em is null and encerrado_em is null order by consentido_em desc limit 1',[usuarioId]);
    if(!existente)await tx.query('insert into consentimento_localizacao_entregador (usuario_id,versao,consentido) values ($1,$2,true)',[usuarioId,VERSAO_CONSENTIMENTO_LOCALIZACAO]);
    return {consentido:true,versao:existente?.versao??VERSAO_CONSENTIMENTO_LOCALIZACAO};
  });
}

export async function atualizarPosicao(banco: Banco, usuarioId: string, corpo: any) {
  // Mesma ordem de bloqueio da revogação. Um ponto em trânsito não pode recriar a posição apagada.
  return banco.transacao(async tx => {
    await tx.query('select id from entregadores where usuario_id=$1 for update', [usuarioId]);
    await registrarPosicao(tx, usuarioId, corpo);
  });
}

async function registrarPosicao(banco: Banco, usuarioId: string, corpo: any) {
  const e = await meuEntregador(banco, usuarioId);
  exigirAprovado(e);
  exigir(e.disponivel || !!(await corridaAtualId(banco, e.id)), 'A localização só é recebida enquanto você está disponível ou em uma entrega ativa.');
  const [consentimento]=await banco.query('select id from consentimento_localizacao_entregador where usuario_id=$1 and consentido=true and revogado_em is null and encerrado_em is null order by consentido_em desc limit 1',[usuarioId]);
  if(!consentimento)throw conflito('O compartilhamento de localização foi encerrado.');
  exigir(corpo?.simulada !== true && corpo?.mocked !== true, 'O GPS informou uma localização simulada. Desative a simulação para ficar disponível.');
  const ponto = { lat: Number(corpo?.lat), lng: Number(corpo?.lng) };
  exigir(typeof corpo?.lat === 'number' && typeof corpo?.lng === 'number' && coordenadaValida(ponto), 'Posição inválida.');
  const precisao = corpo?.precisaoMetros;
  exigir(precisao === undefined || (typeof precisao === 'number' && Number.isFinite(precisao) && precisao >= 0 && precisao <= 5000), 'Precisão do GPS inválida.');
  if (e.lat != null && e.lng != null && e.posicao_em) {
    const segundos = Math.max(0,(Date.now()-new Date(e.posicao_em).getTime())/1000);
    if (segundos > 0 && segundos <= 300) {
      const metros = distanciaMetros({lat:Number(e.lat),lng:Number(e.lng)},ponto);
      const velocidadeMaxima = e.veiculo === 'BICICLETA' ? 25 : 80;
      exigir(metros <= segundos*velocidadeMaxima+200, 'A localização mudou rápido demais. Confira o GPS e tente novamente.');
    }
  }
  await banco.query('update entregadores set lat = $2, lng = $3, posicao_em = now() where id = $1', [e.id, ponto.lat, ponto.lng]);
}

// ---------------------------------------------------------------- Ofertas em rodadas

/** Rodada atual do chamado: a cada 30 s sem ninguém aceitar, o raio e o acréscimo sobem (até o limite). */
function ofertaDo(p: Linha, e: Linha) {
  const segundos = Math.max(0, (Date.now() - new Date(p.chamado_em ?? Date.now()).getTime()) / 1000);
  const numero = Math.min(Math.floor(segundos / DESPACHO_PADRAO.segundosPorRodada) + 1, DESPACHO_PADRAO.rodadasMaximas);
  const r = rodada(p.taxa_entrega_centavos, numero);
  const acrescimo = Math.min(r.acrescimoCentavos, p.acrescimo_maximo_entregador_centavos ?? 0);
  const loja = p.loja_lat != null && p.loja_lng != null ? { lat: p.loja_lat, lng: p.loja_lng } : null;
  const eu = e.lat != null && e.lng != null ? { lat: e.lat, lng: e.lng } : null;
  const distancia = loja && eu ? distanciaMetros(eu, loja) : null;
  // Sem coordenadas da loja ou do entregador, a oferta vale para a cidade toda (não dá para medir).
  const alcanca = distancia === null || distancia <= r.raioMetros;
  return { rodada: numero, acrescimo, valorCentavos: p.taxa_entrega_centavos + acrescimo, distancia, alcanca };
}

const SELECT_CHAMADO = `select p.*, l.nome_fantasia as loja_nome, l.endereco as loja_endereco, l.lat as loja_lat, l.lng as loja_lng,
    l.municipio_ibge as loja_municipio_ibge,
    l.telefone as loja_telefone, l.acrescimo_maximo_entregador_centavos,
    e.lat as entregador_lat, e.lng as entregador_lng, e.posicao_em as entregador_posicao_em
  from pedidos p join lojas l on l.id = p.loja_id left join entregadores e on e.id=p.entregador_id`;

export async function ofertas(ctx: Contexto, usuarioId: string) {
  const e = await meuEntregador(ctx.banco, usuarioId);
  exigirAprovado(e);
  if (!e.disponivel) return [];
  if (await corridaAtualId(ctx.banco, e.id)) return [];
  if (!e.posicao_em || Date.now()-new Date(e.posicao_em).getTime()>120_000) return [];
  const chamados = await ctx.banco.query(
    `${SELECT_CHAMADO} where p.status = 'BUSCANDO_ENTREGADOR' and p.entregador_id is null and not p.teste order by p.chamado_em limit 50`,
  );
  const lista:any[]=[];
  for(const p of chamados){
      const o=ofertaDo(p,e);
      if(!o.alcanca||o.distancia===null) continue;
      let operacao;
      try { operacao=await verificarCapacidadePedidos(ctx.banco,p.loja_municipio_ibge,p.id,{lat:p.loja_lat==null?null:Number(p.loja_lat),lng:p.loja_lng==null?null:Number(p.loja_lng)}); }
      catch { continue; }
      if(!operacao.modalidades.includes(e.veiculo)||o.distancia>Number(operacao.raio_cobertura_km)*1000)continue;
      const destino = decifrarJson(p.endereco) ?? {};
      lista.push({
        pedidoId: p.id,
        numero: p.numero,
        loja: { nome: p.loja_nome, bairro: p.loja_endereco?.bairro ?? '', cidade: p.loja_endereco?.cidade ?? '' },
        destino: { bairro: destino.bairro ?? '', cidade: destino.cidade ?? '' },
        valorCentavos: o.valorCentavos,
        acrescimoCentavos: o.acrescimo,
        distanciaColetaMetros: o.distancia,
        rodada: o.rodada,
        segundosParaRevisao: Math.max(1,Math.ceil((new Date(p.chamado_em ?? Date.now()).getTime()+o.rodada*DESPACHO_PADRAO.segundosPorRodada*1000-Date.now())/1000)),
        itens: (p.itens ?? []).reduce((s: number, i: any) => s + (i.quantidade ?? 0), 0),
      });
  }
  for(const o of lista){
    const chamado = chamados.find((p) => p.id === o.pedidoId)?.chamado_em;
    const geracao = chamado instanceof Date ? chamado.getTime() : String(chamado ?? '');
    await avisarUsuario(ctx.banco,ctx.push,usuarioId,{
      titulo:'Nova entrega disponível',
      texto:`${o.loja.nome} · ${o.destino.bairro || o.destino.cidade} · R$ ${(o.valorCentavos/100).toFixed(2).replace('.',',')}`,
      dados:{tipo:'ENTREGADOR_NOVA_OFERTA',pedidoId:o.pedidoId,tela:'corrida'},
    },ctx.log,`oferta:${o.pedidoId}:${geracao}`);
    if(o.segundosParaRevisao<=10){
      await avisarUsuario(ctx.banco,ctx.push,usuarioId,{
        titulo:'Oferta perto de atualizar',
        texto:`A oferta da ${o.loja.nome} muda em até ${o.segundosParaRevisao}s. Confira o valor antes de aceitar.`,
        dados:{tipo:'ENTREGADOR_OFERTA_ATUALIZANDO',pedidoId:o.pedidoId,tela:'corrida'},
      },ctx.log,`oferta-atualiza:${o.pedidoId}:${geracao}:${o.rodada}`);
    }
  }
  return lista;
}

/** Despacha notificações assim que a loja chama entregadores; o app continua consultando ofertas por polling. */
export async function notificarOfertasNovas(ctx: Contexto, pedidoId: string) {
  if (!ehUuid(pedidoId)) return;
  const elegiveis = await ctx.banco.query<{ usuario_id: string }>(
    `select e.usuario_id from entregadores e where e.situacao='APROVADO' and e.disponivel
      and not exists (select 1 from pedidos p where p.entregador_id=e.id and p.status=any($2::text[]))
      and exists (select 1 from pedidos p where p.id=$1 and p.status='BUSCANDO_ENTREGADOR' and p.entregador_id is null and not p.teste)`,
    [pedidoId,[...STATUS_EM_CORRIDA,'PROBLEMA_NA_ENTREGA']],
  );
  for (const e of elegiveis) await ofertas(ctx,e.usuario_id);
}

/** Aceitar: o primeiro que aceitar leva. O valor é calculado aqui no servidor, nunca vem do app. */
export async function aceitarCorrida(ctx: Contexto, usuarioId: string, pedidoId: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Corrida não encontrada.');
  const e = await meuEntregador(ctx.banco, usuarioId);
  exigirAprovado(e);
  if (!e.disponivel) throw conflito('Fique disponível para aceitar corridas.');
  try {
    await ctx.banco.transacao(async (tx) => {
      const [p] = await tx.query(`${SELECT_CHAMADO} where p.id = $1 for update of p`, [pedidoId]);
      if (!p || p.teste) throw naoEncontrado('Corrida não encontrada.');
      if (p.status !== 'BUSCANDO_ENTREGADOR' || p.entregador_id) throw conflito('Outro entregador já aceitou esta corrida.');
      const [estadoEntregador]=await tx.query('select * from entregadores where id=$1 for update',[e.id]);
      if(estadoEntregador.situacao!=='APROVADO'||!estadoEntregador.disponivel)throw conflito('Fique disponível para aceitar corridas.');
      if(await corridaAtualId(tx,e.id))throw conflito('Termine a corrida atual antes de aceitar outra.');
      const [consentimento]=await tx.query('select id from consentimento_localizacao_entregador where usuario_id=$1 and consentido=true and revogado_em is null and encerrado_em is null limit 1 for update',[usuarioId]);
      if(!consentimento)throw conflito('O consentimento de localização terminou; aceite novamente antes de receber entregas.');
      const entregadorAtual={...e,...estadoEntregador};
      const o = ofertaDo(p, entregadorAtual);
      if (!o.alcanca) throw conflito('Esta corrida não está disponível para você agora.');
      const operacao=await verificarCapacidadePedidos(tx,p.loja_municipio_ibge,p.id,{lat:p.loja_lat==null?null:Number(p.loja_lat),lng:p.loja_lng==null?null:Number(p.loja_lng)},true);
      if(!operacao.modalidades.includes(entregadorAtual.veiculo)||o.distancia===null||o.distancia>Number(operacao.raio_cobertura_km)*1000)throw conflito('Esta corrida não está disponível para a modalidade ou área operacional do seu veículo.');
      const [opBloqueada]=await tx.query('select municipio_ibge,max_entregadores from operacao_cidades where municipio_ibge=$1 for update',[p.loja_municipio_ibge]);
      const [{n:entregadoresAtivos}]=await tx.query<{n:number}>(`select count(distinct p.entregador_id)::int as n from pedidos p join lojas l on l.id=p.loja_id
        where l.municipio_ibge=$1 and p.entregador_id is not null and p.status=any($2::text[]) and not p.teste`,[p.loja_municipio_ibge,[...STATUS_EM_CORRIDA,'PROBLEMA_NA_ENTREGA']]);
      if(opBloqueada&&Number(entregadoresAtivos)>=Number(operacao.max_entregadores))throw conflito('A cidade atingiu o limite de entregadores em corridas ativas.');
      await tx.query('update pedidos set entregador_id = $2, acrescimo_entregador_centavos = $3 where id = $1', [p.id, e.id, o.acrescimo]);
      await aplicar(ctx, tx, { ...p, entregador_id: e.id }, 'ENTREGADOR_A_CAMINHO', 'ENTREGADOR');
    });
  } catch (erro: any) {
    // Índice único: o entregador já tem outra corrida em andamento.
    if (erro?.code === '23505') throw conflito('Termine a corrida atual antes de aceitar outra.');
    throw erro;
  }
  return corridaAtual(ctx.banco, usuarioId);
}

// ---------------------------------------------------------------- Corrida em andamento

function corridaDTO(p: Linha) {
  const coletado = p.status === 'EM_ROTA' || p.status === 'ENTREGADOR_NO_DESTINO' || p.status === 'PROBLEMA_NA_ENTREGA';
  const destino = decifrarJson(p.endereco) ?? {};
  return {
    pedidoId: p.id,
    numero: p.numero,
    status: p.status,
    valorCentavos: p.taxa_entrega_centavos + (p.acrescimo_entregador_centavos ?? 0),
    loja: {
      nome: p.loja_nome,
      telefone: p.loja_telefone,
      endereco: p.loja_endereco,
      lat: p.loja_lat ?? null,
      lng: p.loja_lng ?? null,
    },
    itens: (p.itens ?? []).map((i: any) => ({ nome: i.nome, quantidade: i.quantidade, variacao: i.variacao ?? null })),
    // Endereço completo e nome só depois da coleta (antes, só o bairro).
    destino: coletado
      ? { ...destino, clienteNome: primeiroNome(p.cliente_nome) }
      : { bairro: destino.bairro ?? '', cidade: destino.cidade ?? '' },
    posicao: p.entregador_lat != null && p.entregador_lng != null && p.entregador_posicao_em && Date.now()-new Date(p.entregador_posicao_em).getTime()<=120_000
      ? {lat:Number(p.entregador_lat),lng:Number(p.entregador_lng),em:p.entregador_posicao_em instanceof Date?p.entregador_posicao_em.toISOString():p.entregador_posicao_em}
      : null,
  };
}

export async function corridaAtual(banco: Banco, usuarioId: string) {
  const e = await meuEntregador(banco, usuarioId);
  const [p] = await banco.query(
    `${SELECT_CHAMADO.replace('from pedidos p', ', u.nome as cliente_nome from pedidos p').replace(
      'join lojas l on l.id = p.loja_id',
      'join lojas l on l.id = p.loja_id left join usuarios u on u.id = p.cliente_id',
    )} where p.entregador_id = $1 and p.status = any($2::text[]) order by p.atualizado_em desc limit 1`,
    [e.id, [...STATUS_EM_CORRIDA, 'PROBLEMA_NA_ENTREGA']],
  );
  return p ? corridaDTO(p) : null;
}

/** Rota real calculada no servidor. Sem pontos ou provedor disponível, não devolve distância/ETA inventados. */
export async function rotaCorrida(ctx: Contexto,usuarioId:string,pedidoId:string){
  if(!ehUuid(pedidoId)) throw naoEncontrado('Corrida não encontrada.');
  const e=await meuEntregador(ctx.banco,usuarioId);
  const [p]=await ctx.banco.query(`${SELECT_CHAMADO} where p.id=$1 and p.entregador_id=$2`,[pedidoId,e.id]);
  if(!p||!STATUS_EM_CORRIDA.includes(p.status)&&p.status!=='PROBLEMA_NA_ENTREGA') throw naoEncontrado('Corrida não encontrada.');
  const coletado=['EM_ROTA','ENTREGADOR_NO_DESTINO','PROBLEMA_NA_ENTREGA'].includes(p.status);
  const endereco=decifrarJson<Record<string,any>>(p.endereco)??{};
  const destinoBruto=coletado?{lat:endereco.lat,lng:endereco.lng}:{lat:p.loja_lat,lng:p.loja_lng};
  const posicaoRecente=p.entregador_posicao_em&&Date.now()-new Date(p.entregador_posicao_em).getTime()<=120_000;
  const origem=p.entregador_lat!=null&&p.entregador_lng!=null&&posicaoRecente?{lat:Number(p.entregador_lat),lng:Number(p.entregador_lng)}:null;
  const destino=typeof destinoBruto.lat==='number'&&typeof destinoBruto.lng==='number'&&coordenadaValida(destinoBruto)?destinoBruto:null;
  if(!origem||!destino||!ctx.mapas?.rota) return {status:p.status,etapa:coletado?'ENTREGA':'RETIRADA',veiculo:e.veiculo,origem,destino,rota:null};
  const rota=await ctx.mapas.rota(origem,destino,e.veiculo);
  return {status:p.status,etapa:coletado?'ENTREGA':'RETIRADA',veiculo:e.veiculo,origem,destino,rota};
}

export async function mudarCorrida(ctx: Contexto, usuarioId: string, pedidoId: string, para: unknown) {
  exigir(typeof para === 'string' && MUDANCAS_DO_ENTREGADOR.has(para as StatusPedido), 'Status inválido.');
  if (para === 'EM_ROTA') throw conflito('Confirme o código de retirada informado pela loja antes de iniciar a rota.');
  const e = await meuEntregador(ctx.banco, usuarioId);
  exigirAprovado(e);
  await mudar(ctx, { pedidoId, entregadorId: e.id }, para as StatusPedido, 'ENTREGADOR');
  if (para === 'BUSCANDO_ENTREGADOR') await notificarOfertasNovas(ctx,pedidoId);
  return para === 'BUSCANDO_ENTREGADOR' ? null : corridaAtual(ctx.banco, usuarioId);
}

/** Confirma a retirada com OTP de uso único, validade e bloqueio temporário após erros. */
export async function confirmarColeta(ctx: Contexto, usuarioId: string, pedidoId: string, codigo: unknown) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Corrida não encontrada.');
  exigir(typeof codigo === 'string' && /^\d{4}$/.test(codigo), 'Informe o código de retirada de 4 números.');
  const e = await meuEntregador(ctx.banco, usuarioId);
  exigirAprovado(e);
  const resultado = await ctx.banco.transacao(async (tx) => {
    const [p] = await tx.query('select * from pedidos where id=$1 and entregador_id=$2 for update', [pedidoId, e.id]);
    if (!p) throw naoEncontrado('Corrida não encontrada.');
    if (p.status !== 'ENTREGADOR_NA_LOJA') throw conflito('A retirada só pode ser confirmada quando você estiver na loja.');
    const [agoraLinha] = await tx.query<{ agora: Date | string }>('select now() as agora');
    const agora = new Date(agoraLinha.agora).getTime();
    const bloqueadoAte = p.codigo_retirada_bloqueado_ate ? new Date(p.codigo_retirada_bloqueado_ate).getTime() : 0;
    if (bloqueadoAte > agora) {
      await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'RETIRADA',$2,'BLOQUEADO')", [p.id,e.id]);
      return 'BLOQUEADO';
    }
    if (bloqueadoAte && bloqueadoAte <= agora) await tx.query('update pedidos set erros_codigo_retirada=0,codigo_retirada_bloqueado=false,codigo_retirada_bloqueado_ate=null where id=$1', [p.id]);
    let hash = p.codigo_retirada_hash as string | null;
    let expira = p.codigo_retirada_expira_em ? new Date(p.codigo_retirada_expira_em).getTime() : 0;
    if (!hash) {
      const legado = String(decifrar(p.codigo_retirada) ?? '');
      if (/^\d{4}$/.test(legado)) {
        hash = indiceCego(legado);
        expira = agora + 4*60*60_000;
        await tx.query('update pedidos set codigo_retirada_hash=$2,codigo_retirada_expira_em=to_timestamp($3/1000.0) where id=$1', [p.id,hash,expira]);
      }
    }
    if (expira && expira <= agora) {
      await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'RETIRADA',$2,'EXPIRADO')", [p.id,e.id]);
      return 'EXPIRADO';
    }
    if (!expira) {
      expira = agora + 4*60*60_000;
      await tx.query('update pedidos set codigo_retirada_expira_em=to_timestamp($2/1000.0) where id=$1', [p.id,expira]);
    }
    const informado = typeof codigo === 'string' ? codigo.trim() : '';
    if (!hash || !/^\d{4}$/.test(informado) || !iguaisSemVazarTempo(indiceCego(informado), hash)) {
      const erros = (bloqueadoAte && bloqueadoAte <= agora ? 0 : Number(p.erros_codigo_retirada ?? 0)) + 1;
      const bloqueia = erros >= 5;
      await tx.query('update pedidos set erros_codigo_retirada=$2,codigo_retirada_bloqueado=$3,codigo_retirada_bloqueado_ate=case when $3 then now()+interval \'15 minutes\' else null end where id=$1', [p.id,bloqueia ? 5 : erros,bloqueia]);
      await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'RETIRADA',$2,'INCORRETO')", [p.id,e.id]);
      return 'INCORRETO';
    }
    await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'RETIRADA',$2,'CORRETO')", [p.id,e.id]);
    await tx.query('update pedidos set codigo_retirada_hash=null,codigo_retirada_bloqueado=false,codigo_retirada_bloqueado_ate=null where id=$1', [p.id]);
    await aplicar(ctx, tx, p, 'EM_ROTA', 'ENTREGADOR');
    return 'OK';
  });
  if (resultado === 'BLOQUEADO') throw new ErroHttp(429,'Código de retirada temporariamente bloqueado. Aguarde 15 minutos ou peça ajuda ao suporte.');
  if (resultado === 'EXPIRADO') throw conflito('O código de retirada expirou. A loja precisa emitir outro código.');
  if (resultado !== 'OK') throw conflito('Código de retirada incorreto. Confira com a loja; após 5 tentativas, aguarde o desbloqueio.');
  return corridaAtual(ctx.banco, usuarioId);
}

/** Entrega com o código que o cliente mostra; validação e mudança de estado são atômicas. */
export async function finalizarCorrida(ctx: Contexto, usuarioId: string, pedidoId: string, codigo: unknown) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Corrida não encontrada.');
  const e = await meuEntregador(ctx.banco, usuarioId);
  const [p] = await ctx.banco.query('select status from pedidos where id = $1 and entregador_id = $2', [pedidoId, e.id]);
  if (!p) throw naoEncontrado('Corrida não encontrada.');
  if (p.status !== 'ENTREGADOR_NO_DESTINO') throw conflito('Marque que chegou no local da entrega antes de finalizar.');
  await mudar(ctx, { pedidoId, entregadorId: e.id }, 'ENTREGUE', 'ENTREGADOR', codigo);
  return { status: 'ENTREGUE' as const };
}

// ---------------------------------------------------------------- Ganhos

export async function meusGanhos(banco: Banco, usuarioId: string) {
  const e = await meuEntregador(banco, usuarioId);
  const linhas = await banco.query(
    `select g.*, to_char(g.previsto_para, 'YYYY-MM-DD') as previsto, p.numero from ganhos_entregador g join pedidos p on p.id = g.pedido_id
     where g.entregador_id = $1 order by g.criado_em desc limit 200`,
    [e.id],
  );
  const soma = (status: string) => linhas.filter((g) => g.status === status).reduce((s, g) => s + g.valor_centavos, 0);
  return {
    aReceberCentavos: soma('A_PAGAR') + soma('CARTEIRA'),
    recebidoCentavos: soma('PAGO'),
    entregas: linhas.map((g) => ({
      numero: g.numero,
      valorCentavos: g.valor_centavos,
      status: g.status,
      previstoPara: g.previsto,
      pagoEm: g.pago_em instanceof Date ? g.pago_em.toISOString() : g.pago_em,
    })),
  };
}

// ---------------------------------------------------------------- Rastreio (cliente e loja)

/**
 * Onde está o entregador. O cliente vê a posição depois da coleta (a caminho dele);
 * a loja vê enquanto o entregador vem buscar. Ninguém vê a posição fora da corrida.
 */
export async function rastreio(banco: Banco, usuarioId: string, pedidoId: string, papel: 'CLIENTE' | 'LOJA') {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const filtro = papel === 'CLIENTE' ? 'p.cliente_id = $2' : 'l.dono_id = $2';
  const [p] = await banco.query(
    `select p.status, p.entregador_id, e.veiculo, e.lat, e.lng, e.posicao_em, u.nome as entregador_nome
     from pedidos p join lojas l on l.id = p.loja_id
     left join entregadores e on e.id = p.entregador_id left join usuarios u on u.id = e.usuario_id
     where p.id = $1 and ${filtro}`,
    [pedidoId, usuarioId],
  );
  if (!p) throw naoEncontrado('Pedido não encontrado.');
  const comEntregador = !!p.entregador_id && STATUS_EM_CORRIDA.includes(p.status) && !statusFinal(p.status);
  if (!comEntregador) return { status: p.status, entregador: null, posicao: null };
  const vePosicao =
    papel === 'CLIENTE' ? p.status === 'EM_ROTA' || p.status === 'ENTREGADOR_NO_DESTINO' : p.status === 'ENTREGADOR_A_CAMINHO' || p.status === 'ENTREGADOR_NA_LOJA';
  return {
    status: p.status,
    entregador: { nome: primeiroNome(p.entregador_nome), veiculo: p.veiculo },
    posicao:
      vePosicao && p.lat != null && p.posicao_em && Date.now()-new Date(p.posicao_em).getTime()<=120_000
        ? { lat: p.lat, lng: p.lng, em: p.posicao_em instanceof Date ? p.posicao_em.toISOString() : p.posicao_em }
        : null,
  };
}

// ---------------------------------------------------------------- Administração

export async function listarEntregadoresAdmin(banco: Banco, situacao?: string) {
  const ok = ['EM_ANALISE', 'APROVADO', 'REPROVADO', 'BLOQUEADO'].includes(situacao ?? '');
  const linhas = await banco.query(
    `select e.*, u.nome, u.email, u.celular, u.cpf from entregadores e join usuarios u on u.id = e.usuario_id
     ${ok ? 'where e.situacao = $1' : ''} order by e.criado_em`,
    ok ? [situacao] : [],
  );
  const documentos = linhas.length ? await banco.query('select entregador_id,tipo,situacao,motivo,enviado_em,revisado_em from documentos_entregador where entregador_id=any($1::uuid[])', [linhas.map((e) => e.id)]) : [];
  const docsPorEntregador = new Map<string, Linha[]>();
  for (const d of documentos) docsPorEntregador.set(d.entregador_id,[...(docsPorEntregador.get(d.entregador_id) ?? []),d]);
  return linhas.map((e) => ({
    id: e.id,
    nome: e.nome,
    email: e.email,
    celular: decifrar(e.celular),
    cpf: decifrar(e.cpf),
    situacao: e.situacao,
    motivo: e.motivo ?? null,
    veiculo: e.veiculo,
    placa: decifrar(e.placa),
    cnh: decifrar(e.cnh),
    categoriaCnh: e.categoria_cnh,
    primeiraHabilitacao: decifrar(e.primeira_habilitacao),
    chavePix: decifrar(e.chave_pix),
    documentos: docsPorEntregador.get(e.id) ?? [],
  }));
}

export async function documentoEntregadorAdmin(banco: Banco, id: string, tipo: unknown) {
  if (!ehUuid(id)) throw naoEncontrado('Entregador não encontrado.');
  exigir(typeof tipo === 'string' && TIPOS_DOCUMENTO_ENTREGADOR.has(tipo as TipoDocumentoEntregador), 'Tipo de documento inválido.');
  const [d] = await banco.query('select tipo,mime,conteudo_cifrado,situacao,motivo from documentos_entregador where entregador_id=$1 and tipo=$2', [id,tipo]);
  if (!d) throw naoEncontrado('Documento não encontrado.');
  return { tipo:d.tipo,mime:d.mime,imagemBase64:decifrar(d.conteudo_cifrado),situacao:d.situacao,motivo:d.motivo ?? null };
}

export async function decidirDocumentoEntregador(ctx: Contexto, adminId: string, id: string, tipo: unknown, decisao: unknown, motivo: unknown) {
  if (!ehUuid(id)) throw naoEncontrado('Entregador não encontrado.');
  exigir(typeof tipo === 'string' && TIPOS_DOCUMENTO_ENTREGADOR.has(tipo as TipoDocumentoEntregador), 'Tipo de documento inválido.');
  exigir(decisao === 'APROVADO' || decisao === 'CORRECAO', 'Decisão do documento inválida.');
  if (decisao === 'CORRECAO') exigir(typeof motivo === 'string' && motivo.trim().length >= 5, 'Descreva o que precisa ser corrigido.');
  const [d,e]=await ctx.banco.transacao(async (tx) => {
    const [d] = await tx.query<{id:string;revisado_em:Date|string}>('update documentos_entregador set situacao=$3,motivo=$4,revisado_em=now(),revisado_por=$5 where entregador_id=$1 and tipo=$2 returning id,revisado_em', [id,tipo,decisao,decisao === 'APROVADO' ? null : String(motivo).trim(),adminId]);
    if (!d) throw naoEncontrado('Documento não encontrado.');
    await tx.query('insert into auditoria_entregador (entregador_id,admin_id,acao,detalhe) values ($1,$2,$3,$4)', [id,adminId,'DOCUMENTO_'+decisao,String(tipo)]);
    const [entregador]=await tx.query<{usuario_id:string}>('select usuario_id from entregadores where id=$1',[id]);
    return [d,entregador];
  });
  if(e) await avisarUsuario(ctx.banco,ctx.push,e.usuario_id,{
    titulo:decisao==='CORRECAO'?'Documento precisa de correção':'Documento validado',
    texto:decisao==='CORRECAO'?`Revise o documento ${String(tipo).replaceAll('_',' ').toLowerCase()}: ${String(motivo).trim()}`:`Seu documento ${String(tipo).replaceAll('_',' ').toLowerCase()} foi validado.`,
    dados:{tipo:decisao==='CORRECAO'?'ENTREGADOR_DOCUMENTO_CORRECAO':'ENTREGADOR_DOCUMENTO_APROVADO',tela:'documentos'},
  },ctx.log,`documento:${id}:${tipo}:${new Date(d.revisado_em).getTime()}`);
  return {ok:true};
}

function documentosObrigatorios(veiculo: string): TipoDocumentoEntregador[] {
  const base: TipoDocumentoEntregador[] = ['IDENTIDADE_FRENTE','IDENTIDADE_VERSO','SELFIE','COMPROVANTE_ENDERECO'];
  if (veiculo === 'MOTO' || veiculo === 'CARRO') base.push('CNH_FRENTE','CRLV');
  if (veiculo === 'MOTO') base.push('CURSO_MOTOFRETE');
  return base;
}

export async function decidirEntregador(banco: Banco, id: string, decisao: unknown, motivo: unknown, adminId?: string) {
  if (!ehUuid(id)) throw naoEncontrado('Entregador não encontrado.');
  exigir(decisao === 'APROVADO' || decisao === 'REPROVADO' || decisao === 'BLOQUEADO', 'Decisão inválida.');
  if (decisao !== 'APROVADO') exigir(typeof motivo === 'string' && motivo.trim().length >= 5, 'Escreva o motivo.');
  if (decisao === 'APROVADO') {
    const [e] = await banco.query('select e.chave_pix,e.veiculo,u.cpf from entregadores e join usuarios u on u.id = e.usuario_id where e.id = $1', [id]);
    if (!e) throw naoEncontrado('Entregador não encontrado.');
    const docs = await banco.query('select tipo,situacao from documentos_entregador where entregador_id=$1', [id]);
    const faltando = documentosObrigatorios(e.veiculo).filter((tipo) => !docs.some((d) => d.tipo === tipo && d.situacao === 'APROVADO'));
    if (faltando.length) throw conflito(`Aprove primeiro os documentos obrigatórios: ${faltando.join(', ')}.`);
    const chave = String(decifrar(e.chave_pix));
    const titular = validarChavePix(chave).ok ? validarTitularidadeChavePix(chave, String(decifrar(e.cpf))) : { ok: false, erro: 'Chave Pix inválida.' };
    if (!titular.ok) throw conflito(titular.erro ?? 'A chave Pix precisa ser do próprio entregador.');
  }
  const [e] = await banco.transacao(async (tx) => {
    const [atual] = await tx.query(
      `update entregadores set situacao=$2,motivo=$3,disponivel=case when $2='APROVADO' then disponivel else false end,
       lat=case when $2='APROVADO' then lat else null end,lng=case when $2='APROVADO' then lng else null end,
       posicao_em=case when $2='APROVADO' then posicao_em else null end,
       aprovado_em=case when $2='APROVADO' then coalesce(aprovado_em,now()) else aprovado_em end,
       identidade_verificada_em=case when $2='APROVADO' then now() else identidade_verificada_em end,
       chave_pix_validada_em=case when $2='APROVADO' then now() else chave_pix_validada_em end
       where id=$1 returning *`,
      [id, decisao, decisao === 'APROVADO' ? null : String(motivo).trim()],
    );
    if (atual) await tx.query('insert into auditoria_entregador (entregador_id,admin_id,acao,detalhe) values ($1,$2,$3,$4)', [id,adminId ?? null,'CADASTRO_'+decisao,decisao === 'APROVADO' ? null : String(motivo).trim()]);
    return [atual];
  });
  if (!e) throw naoEncontrado('Entregador não encontrado.');
  return entregadorDTO(e);
}

export async function listarGanhosAdmin(banco: Banco, status = 'A_PAGAR') {
  const ok = ['A_PAGAR', 'CARTEIRA', 'ENVIANDO', 'ENVIADO', 'BLOQUEADO', 'PAGO', 'FALHOU', 'CANCELADO'].includes(status) ? status : 'A_PAGAR';
  const linhas = await banco.query(
    `select g.*, to_char(g.previsto_para, 'YYYY-MM-DD') as previsto, p.numero, u.nome, e.chave_pix, e.tipo_chave_pix
     from ganhos_entregador g join pedidos p on p.id = g.pedido_id join entregadores e on e.id = g.entregador_id
     join usuarios u on u.id = e.usuario_id where g.status = $1 order by g.previsto_para, p.numero`,
    [ok],
  );
  return linhas.map((g) => ({
    pedidoId: g.pedido_id,
    numero: g.numero,
    entregador: g.nome,
    valorCentavos: g.valor_centavos,
    previstoPara: g.previsto,
    status: g.status,
    chavePix: decifrar(g.chave_pix),
    tipoChavePix: g.tipo_chave_pix,
  }));
}

export async function marcarGanhoPago(banco: Banco, pedidoId: string, comprovante: unknown) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Ganho não encontrado.');
  exigir(typeof comprovante === 'string' && comprovante.trim().length >= 4 && comprovante.length <= 200, 'Informe o comprovante (ex.: ID do Pix).');
  const [g] = await banco.query(
    `update ganhos_entregador x set status = 'PAGO', pago_em = now(), comprovante = $2
       where pedido_id = $1 and status = 'A_PAGAR' and ${REPASSE_LIBERADO} returning pedido_id`,
    [pedidoId, (comprovante as string).trim()],
  );
  if (!g) throw conflito('Ganho não encontrado ou já pago.');
}
