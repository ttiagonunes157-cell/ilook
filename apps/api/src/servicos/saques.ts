import { randomUUID } from 'node:crypto';
import type { Banco, Linha } from '../banco';
import type { Config } from '../config';
import { decifrar, cifrar } from '../cofre';
import { conflito, exigir, naoEncontrado, proibido } from '../erros';
import { identificarChavePix, mascararChavePix, validarChavePix, validarTitularidadeChavePix } from '@ilook/shared';
import { conferirPayout, type ClientePayoutsHttp, type TipoChavePixPayout } from '../mercadopago/payouts';
import { ErroMercadoPago } from '../mercadopago/cliente';
import { entregadorDoUsuario } from './entregadores';
import { avisarUsuario, type EnviadorPush } from '../avisos/push';

type Contexto = {
  banco: Banco;
  payouts?: ClientePayoutsHttp | null;
  push?: EnviadorPush;
  config: Config;
  log: { info: (o: object, m?: string) => void; warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void };
};

export async function listarAdmin(banco: Banco) {
  const linhas=await banco.query(
    `select s.id,s.valor_centavos,s.status,s.erro,s.criado_em,s.enviado_em,s.pago_em,u.nome as entregador
     from saques_entregador s join entregadores e on e.id=s.entregador_id join usuarios u on u.id=e.usuario_id
     order by case when s.status in ('SOLICITADO','ENVIANDO','ENVIADO') then 0 else 1 end,s.criado_em desc limit 200`,
  );
  return linhas.map((s)=>({id:s.id,entregador:s.entregador,valorCentavos:Number(s.valor_centavos),status:s.status,erro:s.erro??null,
    criadoEm:s.criado_em instanceof Date?s.criado_em.toISOString():s.criado_em,
    enviadoEm:s.enviado_em instanceof Date?s.enviado_em.toISOString():s.enviado_em,
    pagoEm:s.pago_em instanceof Date?s.pago_em.toISOString():s.pago_em}));
}

const mapTipo: Record<string, TipoChavePixPayout> = {
  EMAIL: 'EMAIL', TELEFONE: 'PHONE', CPF: 'CPF', CNPJ: 'CNPJ', ALEATORIA: 'PIX_CODE',
};

/** Saldos são calculados no servidor a partir do ledger imutável. */
export async function carteira(banco: Banco, usuarioId: string, filtros: { de?: string; ate?: string } = {}) {
  const e = await entregadorDoUsuario(banco, usuarioId);
  if (!e) throw proibido('Esta conta não é de entregador.');
  const [s] = await banco.query(
    `select coalesce(sum(valor_centavos),0)::int as disponivel,
       coalesce(sum(valor_centavos) filter (where tipo='CREDITO_ENTREGA'),0)::int as ganhos
     from carteira_entregador_lancamentos where entregador_id=$1`, [e.id],
  );
  const [p] = await banco.query(
    `select coalesce(sum(valor_centavos) filter (where status in ('SOLICITADO','ENVIANDO','ENVIADO','EM_CONCILIACAO')),0)::int as pendente,
       coalesce(sum(valor_centavos) filter (where status='PAGO'),0)::int as sacado
     from saques_entregador where entregador_id=$1`, [e.id],
  );
  const conds = ['l.entregador_id=$1'];
  const params: any[] = [e.id];
  if (filtros.de && /^\d{4}-\d{2}-\d{2}$/.test(filtros.de)) { params.push(filtros.de); conds.push(`l.criado_em::date >= $${params.length}::date`); }
  if (filtros.ate && /^\d{4}-\d{2}-\d{2}$/.test(filtros.ate)) { params.push(filtros.ate); conds.push(`l.criado_em::date <= $${params.length}::date`); }
  const lancamentos = await banco.query(
    `select l.tipo,l.valor_centavos,l.observacao,l.criado_em,p.numero,s.status as saque_status
     from carteira_entregador_lancamentos l left join pedidos p on p.id=l.pedido_id
     left join saques_entregador s on s.id=l.saque_id
     where ${conds.join(' and ')} order by l.criado_em desc limit 100`, params,
  );
  const saques = await banco.query(
    `select id,valor_centavos,status,erro,comprovante,simulado,provedor,criado_em,pago_em from saques_entregador
     where entregador_id=$1 order by criado_em desc limit 50`, [e.id],
  );
  const chaveClara = e.chave_pix ? String(decifrar(e.chave_pix)) : null;
  const tipoChave = chaveClara ? identificarChavePix(chaveClara) : null;
  const chavePixMascarada = chaveClara && tipoChave ? mascararChavePix(chaveClara, tipoChave) : null;
  return {
    disponivelCentavos: Number(s?.disponivel ?? 0),
    ganhosAcumuladosCentavos: Number(s?.ganhos ?? 0),
    pendenteCentavos: Number(p?.pendente ?? 0),
    sacadoCentavos: Number(p?.sacado ?? 0),
    chavePixCadastrada: !!e.chave_pix,
    chavePixValidada: !!e.chave_pix_validada_em,
    chavePixMascarada,
    tipoChavePix: tipoChave,
    lancamentos: lancamentos.map((l) => ({
      tipo: l.tipo, valorCentavos: Number(l.valor_centavos), observacao: l.observacao ?? null,
      pedidoNumero: l.numero ?? null, saqueStatus: l.saque_status ?? null,
      em: l.criado_em instanceof Date ? l.criado_em.toISOString() : l.criado_em,
    })),
    saques: saques.map((x) => ({
      id: x.id, valorCentavos: Number(x.valor_centavos), status: x.status, erro: x.erro ?? null,
      comprovante: x.comprovante ?? null, simulado: !!x.simulado, provedor: x.provedor ?? 'MERCADOPAGO_PAYOUTS',
      seloSimulacao: x.simulado ? 'SIMULAÇÃO — SEM VALOR BANCÁRIO' : null,
      criadoEm: x.criado_em instanceof Date ? x.criado_em.toISOString() : x.criado_em,
      pagoEm: x.pago_em instanceof Date ? x.pago_em.toISOString() : x.pago_em,
    })),
  };
}

/** Gestão da chave Pix do entregador: valida titularidade (CPF) e exige nova verificação após troca. */
export async function atualizarChavePixEntregador(banco: Banco, usuarioId: string, chaveBruta: unknown) {
  const e = await entregadorDoUsuario(banco, usuarioId);
  if (!e) throw proibido('Esta conta não é de entregador.');
  exigir(typeof chaveBruta === 'string' && chaveBruta.trim().length > 0, 'Informe uma chave Pix.');
  const valor = (chaveBruta as string).trim();
  const fmt = validarChavePix(valor);
  exigir(fmt.ok, !fmt.ok ? fmt.erro : 'Chave Pix inválida.');
  const [u] = await banco.query<{ cpf: string }>('select cpf from usuarios where id=$1', [usuarioId]);
  const tit = validarTitularidadeChavePix(valor, String(decifrar(u?.cpf)));
  exigir(tit.ok, !tit.ok ? tit.erro : 'A chave Pix precisa ser da mesma titularidade (CPF) do entregador.');
  const tipo = identificarChavePix(valor)!;
  await banco.query(
    `update entregadores set chave_pix=$2, tipo_chave_pix=$3, chave_pix_validada_em=null where id=$1`,
    [e.id, cifrar(valor), tipo],
  );
  return { chavePixMascarada: mascararChavePix(valor, tipo), tipoChavePix: tipo, chavePixValidada: false };
}

/** Reserva o saldo de modo atômico antes de enfileirar o pedido de transferência. */
export async function solicitar(ctx: Contexto, usuarioId: string, valor: unknown) {
  exigir(Number.isSafeInteger(valor) && Number(valor) >= 100, 'Informe um valor de pelo menos R$ 1,00.');
  const e = await entregadorDoUsuario(ctx.banco, usuarioId);
  if (!e) throw proibido('Esta conta não é de entregador.');
  const solicitado = await ctx.banco.transacao(async (tx) => {
    const [atual] = await tx.query('select * from entregadores where id=$1 for update', [e.id]);
    if (atual.situacao !== 'APROVADO') throw conflito('Só entregadores aprovados podem solicitar saque.');
    if (!ctx.config.saquesPixHabilitados || !ctx.payouts) {
      throw conflito('Saques Pix estão indisponíveis no momento. O valor continua na sua carteira.');
    }
    if (!atual.identidade_verificada_em || !atual.chave_pix_validada_em) throw conflito('A identidade e a chave Pix precisam estar validadas pela equipe antes do primeiro saque.');
    const [bloqueio] = await tx.query("select c.id from contestacoes_mp c join pedidos p on p.id=c.pedido_id where p.entregador_id=$1 and c.status='ABERTA' limit 1", [e.id]);
    if (bloqueio) throw conflito('Há uma contestação em análise que bloqueia o saque temporariamente.');
    const [saldo] = await tx.query('select coalesce(sum(valor_centavos),0)::int as disponivel from carteira_entregador_lancamentos where entregador_id=$1', [e.id]);
    if (Number(valor) > Number(saldo?.disponivel ?? 0)) throw conflito('O valor solicitado é maior que o saldo disponível.');
    const chave = String(decifrar(atual.chave_pix));
    const cpf = (await tx.query<{ cpf: string }>('select cpf from usuarios where id=$1', [usuarioId]))[0]?.cpf;
    const validacao = validarChavePix(chave).ok ? validarTitularidadeChavePix(chave, String(decifrar(cpf))) : { ok: false, erro: 'Chave Pix inválida.' };
    if (!validacao.ok) throw conflito(validacao.erro ?? 'A chave Pix não pertence ao titular cadastrado.');
    const tipo = identificarChavePix(chave);
    const saqueId = randomUUID();
    const [saque] = await tx.query(
      `insert into saques_entregador (id,entregador_id,valor_centavos,chave_pix_cifrada,tipo_chave_pix,idempotencia)
       values ($1,$2,$3,$4,$5,$6) returning id,valor_centavos,status,criado_em`,
      [saqueId,e.id,Number(valor),cifrar(chave),tipo,`saque-${saqueId}`],
    );
    await tx.query(
      `insert into carteira_entregador_lancamentos (entregador_id,tipo,valor_centavos,referencia,saque_id,observacao)
       values ($1,'RESERVA_SAQUE',$2,$3,$4,'Valor reservado para transferência Pix')`,
      [e.id,-Number(valor),`saque-reserva:${saqueId}`,saqueId],
    );
    return { id: saque.id, valorCentavos: Number(saque.valor_centavos), status: saque.status, criadoEm: saque.criado_em };
  });
  await notificarSaque(ctx,e.id,solicitado.id,'SAQUE_SOLICITADO','Saque solicitado','O valor foi reservado e sua solicitação está na fila de processamento.');
  return solicitado;
}

async function notificarSaque(ctx: Contexto,entregadorId:string,saqueId:string,tipo:string,titulo:string,texto:string) {
  if(!ctx.push) return;
  const [e]=await ctx.banco.query<{usuario_id:string}>('select usuario_id from entregadores where id=$1',[entregadorId]);
  if(!e) return;
  await avisarUsuario(ctx.banco,ctx.push,e.usuario_id,{titulo,texto,dados:{tipo,saqueId,tela:'carteira'}},ctx.log,`saque:${saqueId}:${tipo}`);
}

async function estornarReserva(ctx: Contexto, saqueId: string, falha: string) {
  const entregadorId=await ctx.banco.transacao(async (tx) => {
    const [s] = await tx.query("select * from saques_entregador where id=$1 and status in ('ENVIANDO','ENVIADO','SOLICITADO') for update", [saqueId]);
    if (!s) return null;
    await tx.query("update saques_entregador set status='FALHOU',erro=$2,atualizado_em=now() where id=$1", [s.id,String(falha).slice(0,500)]);
    await tx.query(
      `insert into carteira_entregador_lancamentos (entregador_id,tipo,valor_centavos,referencia,saque_id,observacao)
       values ($1,'ESTORNO_SAQUE',$2,$3,$4,'Devolução de saque que falhou') on conflict (referencia) do nothing`,
      [s.entregador_id,s.valor_centavos,`saque-estorno:${s.id}`,s.id],
    );
    return s.entregador_id as string;
  });
  if(entregadorId) await notificarSaque(ctx,entregadorId,saqueId,'SAQUE_FALHOU','Saque não concluído','A transferência não foi concluída. O valor reservado voltou ao seu saldo.');
}

/** Só roda no servidor quando a operação de Payouts foi habilitada pelo operador. */
export async function processarFila(ctx: Contexto) {
  if (!ctx.payouts) return;
  if (ctx.config.saquesPixHabilitados) {
    const fila = await ctx.banco.query<{ id: string }>("select id from saques_entregador where status='SOLICITADO' and tentar_depois<=now() order by criado_em limit 20");
    for (const { id } of fila) await enviar(ctx, id);
  }
  // Consultar envios anteriores mesmo quando a operação estiver pausada.
  const pendentes = await ctx.banco.query<{ id: string; mp_payout_id: string; mp_transacao_id: string }>(
    "select id,mp_payout_id,mp_transacao_id from saques_entregador where status='ENVIADO' and tentar_depois<=now() and mp_payout_id is not null and mp_transacao_id is not null order by enviado_em limit 50",
  );
  for (const s of pendentes) await conferir(ctx, s.id, s.mp_payout_id, s.mp_transacao_id);
}

async function enviar(ctx: Contexto, id: string) {
  if (!ctx.payouts) return;
  const claim = await ctx.banco.transacao(async (tx) => {
    const [s] = await tx.query("select * from saques_entregador where id=$1 and status='SOLICITADO' and tentar_depois<=now() for update", [id]);
    if (!s) return null;
    // A aprovação pode mudar entre a reserva de saldo e a tentativa de envio.
    // Mantenha a mesma reserva e chave de idempotência enquanto a equipe revisa.
    const [titular]=await tx.query('select situacao,identidade_verificada_em,chave_pix_validada_em,chave_pix from entregadores where id=$1 for update',[s.entregador_id]);
    const [disputa]=await tx.query("select 1 from contestacoes_mp c join pedidos p on p.id=c.pedido_id where p.entregador_id=$1 and c.status='ABERTA' limit 1",[s.entregador_id]);
    if(titular?.situacao!=='APROVADO'||!titular.identidade_verificada_em||!titular.chave_pix_validada_em||
        !titular.chave_pix||disputa||decifrar(titular.chave_pix)!==decifrar(s.chave_pix_cifrada)){
      await tx.query("update saques_entregador set tentar_depois=now()+interval '10 minutes',erro=$2,atualizado_em=now() where id=$1",
        [id,'Saque aguardando revisão do cadastro, da chave Pix ou de contestação.']);
      return null;
    }
    await tx.query("update saques_entregador set status='ENVIANDO',tentativas=tentativas+1,atualizado_em=now(),erro=null where id=$1", [id]);
    return s;
  });
  if (!claim) return;
  try {
    const tipo = mapTipo[claim.tipo_chave_pix];
    if (!tipo) throw new Error('Tipo de chave Pix não aceito pelo provedor.');
    const r = await ctx.payouts.criarTransferenciaPix({
      repasseId: `saque_${id}`, valorCentavos: Number(claim.valor_centavos), tipoChave: tipo,
      chavePix: String(decifrar(claim.chave_pix_cifrada)), idempotencia: claim.idempotencia, descricao: 'Saque iLook Entregador',
    });
    const [enviado]=await ctx.banco.query<{entregador_id:string}>("update saques_entregador set status='ENVIADO',mp_payout_id=$2,mp_transacao_id=$3,enviado_em=now(),tentar_depois=now()+interval '2 minutes',atualizado_em=now() where id=$1 and status='ENVIANDO' returning entregador_id", [id,r.payoutId,r.transacaoId]);
    if(enviado) await notificarSaque(ctx,enviado.entregador_id,id,'SAQUE_EM_PROCESSAMENTO','Saque em processamento','O Mercado Pago recebeu a transferência. Vamos avisar quando ela for concluída.');
  } catch (erro) {
    const code = erro instanceof ErroMercadoPago ? erro.status : 0;
    const transitorio = code === 0 || code >= 500;
    if (transitorio) {
      await ctx.banco.query("update saques_entregador set status='SOLICITADO',erro=$2,tentar_depois=now()+interval '5 minutes',atualizado_em=now() where id=$1 and status='ENVIANDO'", [id,String((erro as Error)?.message ?? erro).slice(0,500)]);
    } else await estornarReserva(ctx,id,String((erro as Error)?.message ?? erro));
    ctx.log.error({ erro, saqueId:id }, 'falha ao enviar saque Pix');
  }
}

async function conferir(ctx: Contexto, saqueId: string, payoutId: string, transacaoId: string) {
  if (!ctx.payouts) return;
  try {
    const r = await ctx.payouts.obterTransacao(payoutId,transacaoId);
    const [saque] = await ctx.banco.query("select valor_centavos from saques_entregador where id=$1 and mp_payout_id=$2 and mp_transacao_id=$3 and status='ENVIADO'",[saqueId,payoutId,transacaoId]);
    if (!saque) return;
    if (conferirPayout(r,payoutId,transacaoId,`saque_${saqueId}`,Number(saque.valor_centavos))) {
      const [pago]=await ctx.banco.query<{entregador_id:string}>("update saques_entregador set status='PAGO',pago_em=coalesce(pago_em,now()),erro=null,atualizado_em=now() where id=$1 and status='ENVIADO' returning entregador_id", [saqueId]);
      if(pago) await notificarSaque(ctx,pago.entregador_id,saqueId,'SAQUE_CONCLUIDO','Saque concluído','O Pix foi confirmado pelo Mercado Pago.');
    } else if (['error','rejected','canceled'].includes(r.status)) {
      await estornarReserva(ctx,saqueId,`${r.status}/${r.detalhe}`);
    } else {
      await ctx.banco.query("update saques_entregador set tentar_depois=now()+interval '2 minutes' where id=$1 and status='ENVIADO'", [saqueId]);
    }
  } catch (erro) { ctx.log.warn({ erro, saqueId }, 'não foi possível conciliar o saque Pix'); }
}

export async function processarNotificacao(ctx: Contexto, payoutId: unknown, transacaoId: unknown) {
  if (!ctx.payouts || typeof payoutId !== 'string' || typeof transacaoId !== 'string') return 'ignorada';
  const [s] = await ctx.banco.query<{ id:string }>('select id from saques_entregador where mp_payout_id=$1 and mp_transacao_id=$2', [payoutId,transacaoId]);
  if (!s) return 'ignorada';
  await conferir(ctx,s.id,payoutId,transacaoId);
  return 'processada';
}
