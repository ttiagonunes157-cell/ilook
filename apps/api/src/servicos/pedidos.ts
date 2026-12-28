import {
  calcularDivisao,
  calcularComissaoCentavos,
  calcularTaxaPagamentoOnlineCentavos,
  formatarReais,
  efeitoFinanceiro,
  errosDoFormulario,
  planoPorId,
  podeMudar,
  REGRAS_ENDERECO,
  semErros,
  somenteDigitos,
  statusFinal,
  STATUS_COM_DINHEIRO_RETIDO,
  type Ator,
  type FormEndereco,
  type IdPlano,
  type StatusPedido,
} from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import type { Config } from '../config';
import { conflito, ErroHttp, exigir, naoEncontrado, pedidoInvalido } from '../erros';

/** Erros de código de entrega até travar (o código tem 4 números: sem trava, daria para adivinhar). */
export const MAXIMO_ERROS_CODIGO = 5;
import { ErroMercadoPago, type ClienteMercadoPago, type PagamentoMP, type TipoCobranca } from '../mercadopago/cliente';
import type { ClientePayoutsHttp } from '../mercadopago/payouts';
import { SemMapas, type ServicoMapas } from '../mapas';
import { calcularFrete } from './frete';
import { avisarUsuario, type EnviadorPush } from '../avisos/push';
import { cifrar, cifrarJson, decifrar, decifrarRecebimento, indiceCego } from '../cofre';
import { iguaisSemVazarTempo, novoCodigoEntrega } from '../seguranca';
import { pedidoClienteDTO, pedidoLojaDTO, produtoDTO } from './formatos';
import { ehUuid, lojaDoUsuario } from './lojas';
import { processarEventoFatura, processarEventoPreapproval } from './assinaturas';
import { processarFilaRepasses, REPASSE_LIBERADO } from './repasses';
import { horarioAberto } from './horarios';
import { validarDestinoLocal } from './geografia';
import * as melhorEnvio from '../logistica/melhor-envio';
import { verificarCapacidadePedidos } from './operacao-cidades';
import { auditar as auditarRewards, creditarEntrega, reverterRewards, validarBeneficio } from './rewards';

export type Contexto = {
  banco: Banco;
  mp: ClienteMercadoPago;
  payouts?: ClientePayoutsHttp | null;
  push: EnviadorPush;
  config: Config;
  /** Serviço de mapas para a taxa por distância (sem ele, só estimativa por linha reta). */
  mapas?: ServicoMapas;
  log: { info: (o: object, m?: string) => void; warn: (o: object, m?: string) => void; error: (o: object, m?: string) => void };
};

// ---------------------------------------------------------------- Leitura

const SELECT_PEDIDO = `select p.*, l.nome_fantasia as loja_nome, u.nome as cliente_nome
  from pedidos p join lojas l on l.id = p.loja_id left join usuarios u on u.id = p.cliente_id`;

async function historicoDe(banco: Banco, ids: string[]) {
  if (!ids.length) return new Map<string, Linha[]>();
  const linhas = await banco.query('select * from historico_pedido where pedido_id = any($1::uuid[]) order by id', [ids]);
  const mapa = new Map<string, Linha[]>();
  for (const h of linhas) mapa.set(h.pedido_id, [...(mapa.get(h.pedido_id) ?? []), h]);
  return mapa;
}

export async function pedidosDoCliente(banco: Banco, clienteId: string) {
  const ps = await banco.query(`${SELECT_PEDIDO} where p.cliente_id = $1 order by p.criado_em desc limit 50`, [clienteId]);
  const hist = await historicoDe(banco, ps.map((p) => p.id));
  return ps.map((p) => pedidoClienteDTO(p, hist.get(p.id) ?? []));
}

export async function pedidoDoCliente(banco: Banco, clienteId: string, pedidoId: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const [p] = await banco.query(`${SELECT_PEDIDO} where p.id = $1 and p.cliente_id = $2`, [pedidoId, clienteId]);
  if (!p) throw naoEncontrado('Pedido não encontrado.');
  return pedidoClienteDTO(p, (await historicoDe(banco, [p.id])).get(p.id) ?? []);
}

/** Entregas que exigem decisão humana; a tela exige justificativa e cada decisão fica auditada. */
export async function listarEntregasRevisao(banco:Banco) {
  return banco.query(`select p.id,p.numero,p.status,p.atualizado_em,l.nome_fantasia as loja_nome,
      e.id as entregador_id,u.nome as entregador_nome,
      (select count(*)::int from tentativas_otp_entrega t where t.pedido_id=p.id) as tentativas_otp,
      (select motivo from auditoria_entrega_revisada a where a.pedido_id=p.id order by a.id desc limit 1) as ultima_revisao
    from pedidos p join lojas l on l.id=p.loja_id left join entregadores e on e.id=p.entregador_id
    left join usuarios u on u.id=e.usuario_id
    where not p.teste and p.entregador_id is not null and p.status in ('ENTREGADOR_NO_DESTINO','PROBLEMA_NA_ENTREGA')
    order by p.atualizado_em asc limit 100`);
}

/** Emite um novo OTP somente ao comprador autenticado, durante a etapa final da entrega. */
export async function renovarCodigoEntrega(ctx: Contexto, clienteId: string, pedidoId: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const novo = novoCodigoEntrega();
  const resultado = await ctx.banco.transacao(async (tx) => {
    const [p] = await tx.query('select id,status,numero,entregador_id,codigo_entrega_gerado_em from pedidos where id=$1 and cliente_id=$2 for update', [pedidoId,clienteId]);
    if (!p) throw naoEncontrado('Pedido não encontrado.');
    if (!p.entregador_id || !['EM_ROTA','ENTREGADOR_NO_DESTINO'].includes(p.status)) throw conflito('O código só pode ser renovado quando a entrega estiver a caminho ou no seu endereço.');
    if (p.codigo_entrega_gerado_em && Date.now()-new Date(p.codigo_entrega_gerado_em).getTime()<5*60_000) throw conflito('Aguarde 5 minutos antes de pedir outro código.');
    await tx.query(`update pedidos set codigo_entrega=$2,codigo_entrega_hash=$3,codigo_entrega_expira_em=now()+interval '4 hours',
      codigo_entrega_gerado_em=now(),codigo_entrega_bloqueado_ate=null,tentativas_codigo=0 where id=$1`, [p.id,cifrar(novo),indiceCego(novo)]);
    await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,resultado) values ($1,'ENTREGA','REENVIADO')", [p.id]);
    return { numero:p.numero };
  });
  await avisarUsuario(ctx.banco,ctx.push,clienteId,{titulo:'Novo código de entrega',texto:`Um novo código foi gerado para o pedido #${resultado.numero}. Abra o pedido para consultá-lo.`,dados:{tipo:'PEDIDO_CODIGO_RENOVADO',pedidoId,tela:'pedido'}},ctx.log,`otp-renovado:${pedidoId}:${Date.now()}`);
  return { codigoEntrega:novo, expiraEm:new Date(Date.now()+4*60*60_000).toISOString() };
}

/** A loja pode renovar o PIN só quando o entregador chegou, com pausa contra reenvios abusivos. */
export async function renovarCodigoRetirada(ctx:Contexto,lojaId:string,pedidoId:string){
  if(!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const novo=novoCodigoEntrega();
  const dados=await ctx.banco.transacao(async(tx)=>{
    const [p]=await tx.query('select id,status,numero,entregador_id,codigo_retirada_gerado_em from pedidos where id=$1 and loja_id=$2 for update',[pedidoId,lojaId]);
    if(!p) throw naoEncontrado('Pedido não encontrado nesta loja.');
    if(p.status!=='ENTREGADOR_NA_LOJA'||!p.entregador_id) throw conflito('O PIN só pode ser renovado enquanto o entregador estiver na loja.');
    if(p.codigo_retirada_gerado_em&&Date.now()-new Date(p.codigo_retirada_gerado_em).getTime()<5*60_000) throw conflito('Aguarde 5 minutos antes de gerar outro PIN.');
    await tx.query(`update pedidos set codigo_retirada=$2,codigo_retirada_hash=$3,codigo_retirada_expira_em=now()+interval '4 hours',
      codigo_retirada_gerado_em=now(),codigo_retirada_bloqueado_ate=null,codigo_retirada_bloqueado=false,erros_codigo_retirada=0 where id=$1`,[p.id,cifrar(novo),indiceCego(novo)]);
    await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,resultado) values ($1,'RETIRADA','REENVIADO')",[p.id]);
    const [entregador]=await tx.query<{usuario_id:string}>('select usuario_id from entregadores where id=$1',[p.entregador_id]);
    return {numero:p.numero,usuarioId:entregador?.usuario_id};
  });
  if(dados.usuarioId) await avisarUsuario(ctx.banco,ctx.push,dados.usuarioId,{titulo:'Novo código de retirada',texto:`A loja gerou outro PIN para o pedido #${dados.numero}. Peça o novo código ao responsável da loja.`,dados:{tipo:'ENTREGADOR_CODIGO_RETIRADA_RENOVADO',pedidoId,tela:'corrida'}},ctx.log,`otp-retirada:${pedidoId}:${Date.now()}`);
  return {ok:true};
}

/** A loja só vê pedidos dela, e só depois do pagamento confirmado (ou o pedido teste). */
export async function pedidosDaLoja(banco: Banco, usuarioId: string) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return pedidosDaLojaId(banco, loja.id);
}

export async function pedidosDaLojaId(banco: Banco, lojaId: string) {
  const ps = await banco.query(
    `${SELECT_PEDIDO} where p.loja_id = $1 and p.status not in ('AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO')
       and not (p.status = 'CANCELADO' and p.pago_em is null)
     order by p.criado_em desc limit 100`,
    [lojaId],
  );
  const hist = await historicoDe(banco, ps.map((p) => p.id));
  const envios=ps.length?await banco.query('select pedido_id,status,valor_centavos,etiqueta_url,rastreio_codigo,rastreio_url,transportadora,modalidade,previsao_entrega from envios where pedido_id=any($1::uuid[])',[ps.map((p)=>p.id)]):[];
  const porPedido=new Map(envios.map((e)=>[e.pedido_id,e]));
  return ps.map((p) => {
    const envio=porPedido.get(p.id);
    return {...pedidoLojaDTO(p,hist.get(p.id)??[]),envio:envio?{
      status:envio.status,valorCentavos:envio.valor_centavos==null?null:Number(envio.valor_centavos),etiquetaUrl:envio.etiqueta_url??null,
      codigoRastreio:envio.rastreio_codigo??null,urlRastreio:envio.rastreio_url??null,transportadora:envio.transportadora??null,
      modalidade:envio.modalidade??null,previsaoEntrega:envio.previsao_entrega instanceof Date?envio.previsao_entrega.toISOString():envio.previsao_entrega??null,
    }:null};
  });
}

// ---------------------------------------------------------------- Mudança de status (o coração do pedido)

type Depois = { estornar?: string; cancelarCobranca?: string; erroOtp?: string };

async function registrar(tx: Banco, pedidoId: string, de: string | null, para: string, ator: string) {
  await tx.query('insert into historico_pedido (pedido_id, de, para, ator) values ($1, $2, $3, $4)', [pedidoId, de, para, ator]);
}

function proximaDataDeRepasse(dias: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Aplica uma mudança dentro de uma transação, com o pedido já travado (select ... for update).
 * Regras: quem pode mudar (podeMudar) e o que acontece com o dinheiro (efeitoFinanceiro).
 */
export async function aplicar(ctx: Contexto, tx: Banco, p: Linha, para: StatusPedido, ator: Ator): Promise<Depois> {
  const r = podeMudar(p.status, para, ator);
  if (!r.ok) throw conflito(r.erro);
  await tx.query(
    `update pedidos set status = $2, atualizado_em = now(),
       pago_em = case when $2 = 'PAGO' then now() else pago_em end,
       entregue_em = case when $2 = 'ENTREGUE' then now() else entregue_em end
     where id = $1`,
    [p.id, para],
  );
  await registrar(tx, p.id, p.status, para, ator);
  if (!p.teste && para === 'ENTREGUE' && ctx.config.recursos.rewards) await creditarEntrega(tx, p.id);
  if (!p.teste && ['CANCELADO','RECUSADO','PAGAMENTO_RECUSADO'].includes(para)) {
    await reverterRewards(tx, p.id, 'Pedido cancelado ou recusado');
  }
  if (para === 'ENTREGUE' && p.entregador_id) {
    // A entrega encerra o compartilhamento e coloca o entregador offline até ele voltar a ativar.
    await tx.query('update entregadores set disponivel=false,lat=null,lng=null,posicao_em=null where id=$1', [p.entregador_id]);
    await tx.query(`update consentimento_localizacao_entregador c set encerrado_em=now()
      from entregadores e where e.id=$1 and c.usuario_id=e.usuario_id and c.revogado_em is null and c.encerrado_em is null`,[p.entregador_id]);
  }

  // O pedido de ativação da loja não retém nenhuma unidade, mesmo com estoque controlado.
  if (!p.teste && ['CANCELADO','RECUSADO','PAGAMENTO_RECUSADO'].includes(para) && !p.estoque_devolvido) {
    const itens: any[] = Array.isArray(p.itens) ? p.itens : [];
    for (const item of itens) {
      const [produto] = await tx.query('select id,estoque_controlado,estoque,estoque_variacoes,pausado_por_estoque from produtos where id=$1 for update', [item.produtoId]);
      if (!produto?.estoque_controlado) continue;
      const vars = produto.estoque_variacoes && typeof produto.estoque_variacoes === 'object' ? produto.estoque_variacoes : {};
      if (item.variacao && Object.prototype.hasOwnProperty.call(vars, item.variacao)) {
        const atualizado = { ...vars, [item.variacao]: Number(vars[item.variacao] ?? 0) + Number(item.quantidade) };
        const [depois] = await tx.query(`update produtos set estoque_variacoes=$2,disponivel=case when pausado_por_estoque then true else disponivel end,
          pausado_por_estoque=false,atualizado_em=now() where id=$1 returning id`, [produto.id, JSON.stringify(atualizado)]);
        void depois;
      } else if (produto.estoque != null) {
        await tx.query(`update produtos set estoque=estoque+$2,disponivel=case when pausado_por_estoque then true else disponivel end,
          pausado_por_estoque=false,atualizado_em=now() where id=$1`, [produto.id, item.quantidade]);
      }
    }
    await tx.query('update pedidos set estoque_devolvido=true where id=$1', [p.id]);
  }
  if (['CANCELADO','RECUSADO','PAGAMENTO_RECUSADO'].includes(para) && p.cupom_id) {
    await tx.query('delete from usos_cupom where pedido_id=$1', [p.id]);
  }

  if (p.teste) {
    // Pedido teste: ao despachar, termina sozinho (não chama entregador) e ativa a loja.
    if (para === 'BUSCANDO_ENTREGADOR') {
      await tx.query(`update pedidos set status = 'ENTREGUE', entregue_em = now(), atualizado_em = now() where id = $1`, [p.id]);
      await registrar(tx, p.id, 'BUSCANDO_ENTREGADOR', 'ENTREGUE', 'SISTEMA');
      await tx.query('update lojas set ativada_em = coalesce(ativada_em, now()) where id = $1', [p.loja_id]);
    }
    return {};
  }

  // Chamou entregador (ou o entregador desistiu): começa uma nova busca, sem entregador e sem acréscimo.
  if (para === 'BUSCANDO_ENTREGADOR') {
    const codigoRetirada = novoCodigoEntrega();
    const codigoEntrega = novoCodigoEntrega();
    await tx.query(
      `update pedidos set chamado_em = now(), entregador_id = null, acrescimo_entregador_centavos = 0,
       codigo_retirada = $2, codigo_retirada_hash = $3, codigo_retirada_expira_em = now()+interval '4 hours',
       codigo_retirada_gerado_em = now(), codigo_retirada_bloqueado_ate = null, erros_codigo_retirada = 0, codigo_retirada_bloqueado = false,
       codigo_entrega = $4, codigo_entrega_hash = $5, codigo_entrega_expira_em = now()+interval '24 hours',
       codigo_entrega_gerado_em = now(), codigo_entrega_bloqueado_ate = null, tentativas_codigo = 0 where id = $1`,
      [p.id, cifrar(codigoRetirada), indiceCego(codigoRetirada), cifrar(codigoEntrega), indiceCego(codigoEntrega)],
    );
  }

  // Pedido cancelado antes de pagar: cancela o Pix no Mercado Pago para o cliente não pagar por engano.
  if (p.status === 'AGUARDANDO_PAGAMENTO' && para === 'CANCELADO' && p.mp_pagamento_id) return { cancelarCobranca: p.mp_pagamento_id };

  const efeito = efeitoFinanceiro(p.status, para);
  if (efeito === 'LIBERAR_GARANTIA') {
    const [perdeuContestacao] = await tx.query(
      `select id from contestacoes_mp where pedido_id = $1 and status = 'LOJA_DESFAVORAVEL' limit 1`,
      [p.id],
    );
    const d = calcularDivisao({
      // O desconto do cupom reduz a base da divisão: o lojista patrocina a promoção, e todos recebem somente o valor efetivamente cobrado.
      subtotalCentavos: Math.max(0, p.subtotal_centavos - Number(p.desconto_centavos ?? 0)),
      taxaEntregaCentavos: p.taxa_entrega_centavos,
      freteParaLoja: p.frete_provedor === 'MELHOR_ENVIO',
      // O acréscimo que a loja autorizou para achar entregador sai da parte dela e vai para o entregador.
      acrescimoEntregadorCentavos: p.acrescimo_entregador_centavos ?? 0,
      comissaoBps: p.comissao_bps,
      taxaPagamentoOnlineBps: p.taxa_pagamento_online_bps ?? 0,
    });
    if (p.entregador_id) {
      await tx.query(
        `insert into ganhos_entregador (pedido_id, entregador_id, valor_centavos, previsto_para, status)
         values ($1, $2, $3, $4, $5) on conflict (pedido_id) do nothing`,
        [p.id, p.entregador_id, d.entregadorCentavos, proximaDataDeRepasse(ctx.config.prazoRepasseDias), perdeuContestacao ? 'CANCELADO' : 'CARTEIRA'],
      );
      if (!perdeuContestacao && d.entregadorCentavos > 0) {
        await tx.query(
          `insert into carteira_entregador_lancamentos (entregador_id,tipo,valor_centavos,referencia,pedido_id,observacao)
           values ($1,'CREDITO_ENTREGA',$2,$3,$4,'Entrega confirmada pelo código do cliente') on conflict (referencia) do nothing`,
          [p.entregador_id, d.entregadorCentavos, `entrega:${p.id}`, p.id],
        );
      }
    }
    const baseMercadoria = Math.max(0, p.subtotal_centavos - Number(p.desconto_centavos ?? 0));
    const comissaoPedido = calcularComissaoCentavos(baseMercadoria, p.comissao_bps);
    const taxaOnlinePedido = calcularTaxaPagamentoOnlineCentavos(baseMercadoria, p.taxa_pagamento_online_bps ?? 0);
    await tx.query(
      `insert into repasses (pedido_id, loja_id, valor_centavos, comissao_centavos, taxa_pagamento_online_centavos, previsto_para, status, erro)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (pedido_id) do nothing`,
      [p.id, p.loja_id, d.lojaCentavos, comissaoPedido, taxaOnlinePedido,
        proximaDataDeRepasse(ctx.config.prazoRepasseDias), perdeuContestacao ? 'CANCELADO' : 'A_PAGAR',
        perdeuContestacao ? 'Chargeback decidido contra a loja; repasse não criado.' : null],
    );
    // Registra a comissão histórica separada da tarifa online em APROVADO_A_LIBERAR (aguardando liquidação/conciliação).
    await tx.query(
      `insert into comissoes_pedido_liquidacao
         (pedido_id, loja_id, plano, comissao_bruta_centavos, tarifa_online_centavos, situacao, motivo_indisponibilidade, ficticio)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (pedido_id) do nothing`,
      [
        p.id, p.loja_id, p.comissao_bps === 300 ? 'PROFISSIONAL' : 'ESSENCIAL',
        comissaoPedido, taxaOnlinePedido,
        perdeuContestacao ? 'CONTESTADA' : 'APROVADO_A_LIBERAR',
        perdeuContestacao ? 'Chargeback decidido contra a loja.' : 'Aguardando confirmação da liquidação no provedor.',
        !!p.teste,
      ],
    );
  }
  if (efeito === 'ESTORNAR' && p.mp_pagamento_id) {
    await tx.query(
      `insert into estornos (pedido_id, valor_centavos) values ($1, $2) on conflict (pedido_id) do nothing`,
      [p.id, p.total_centavos],
    );
    return { estornar: p.id };
  }
  return {};
}

/** Pede o estorno ao Mercado Pago. Se falhar, fica marcado para o admin tentar de novo. */
export async function executarEstorno(ctx: Contexto, pedidoId: string) {
  const [e] = await ctx.banco.query(
    `select e.*, p.mp_pagamento_id from estornos e join pedidos p on p.id = e.pedido_id where e.pedido_id = $1`,
    [pedidoId],
  );
  if (!e || e.status === 'FEITO') return;
  try {
    const r = await ctx.mp.estornar(e.mp_pagamento_id, `estorno-${pedidoId}`);
    const confirmado = r.status === 'refunded' || (r.status === 'approved' && !/^ORD/i.test(e.mp_pagamento_id));
    if (!confirmado) {
      const falhou = ['rejected','failed','cancelled','canceled'].includes(r.status);
      await ctx.banco.query(`update estornos set status=$2, mp_estorno_id=$3, erro=$4, atualizado_em=now()
        where pedido_id=$1 and status<>'FEITO'`, [pedidoId,falhou?'FALHOU':'PENDENTE',r.id || null,
        falhou?'Estorno recusado pelo provedor.':'Aguardando confirmação do estorno pelo provedor.']);
      return;
    }
    await ctx.banco.query(`update estornos set status = 'FEITO', mp_estorno_id = $2, erro = null, atualizado_em = now() where pedido_id = $1`, [
      pedidoId,
      r.id,
    ]);
  } catch (erro) {
    ctx.log.error({ pedidoId, status: erro instanceof ErroMercadoPago ? erro.status : undefined }, 'estorno falhou');
    await ctx.banco.query(`update estornos set status = 'FALHOU', erro = $2, atualizado_em = now() where pedido_id = $1 and status <> 'FEITO'`, [
      pedidoId,
      'Não foi possível confirmar o estorno. Confira a operação antes de repetir.',
    ]);
  }
}

export async function mudar(
  ctx: Contexto,
  filtro: { pedidoId: string; lojaId?: string; clienteId?: string; entregadorId?: string },
  para: StatusPedido,
  ator: Ator,
  codigoEntrega?: unknown,
) {
  if (!ehUuid(filtro.pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const depois = await ctx.banco.transacao(async (tx) => {
    // Cada um só mexe no que é seu: loja nos pedidos dela, cliente nos dele, entregador na corrida dele.
    const [coluna, valor] = filtro.lojaId
      ? ['loja_id', filtro.lojaId]
      : filtro.clienteId
        ? ['cliente_id', filtro.clienteId]
        : filtro.entregadorId
          ? ['entregador_id', filtro.entregadorId]
          : [null, null];
    const cond = coluna ? `and ${coluna} = $2` : '';
    const params = [filtro.pedidoId, ...(coluna ? [valor] : [])];
    const [p] = await tx.query(`select * from pedidos where id = $1 ${cond} for update`, params);
    if (!p) throw naoEncontrado('Pedido não encontrado.');
    if(para==='BUSCANDO_ENTREGADOR'&&p.frete_provedor==='MELHOR_ENVIO') throw conflito('Este pedido usa envio nacional. Gere a etiqueta do Melhor Envio no painel da loja.');
    if(para==='BUSCANDO_ENTREGADOR'&&p.status!=='BUSCANDO_ENTREGADOR'&&!p.teste){
      const [loja]=await tx.query('select municipio_ibge,lat,lng from lojas where id=$1',[p.loja_id]);
      await verificarCapacidadePedidos(tx,loja?.municipio_ibge??'',p.id,{lat:loja?.lat??null,lng:loja?.lng??null},true);
    }
    if (para === 'ENTREGUE' && ator === 'ENTREGADOR') {
      const erroOtp = await validarOtpEntrega(tx, p, codigoEntrega, filtro.entregadorId ?? p.entregador_id);
      if (erroOtp) return { erroOtp };
    }
    return aplicar(ctx, tx, p, para, ator);
  });
  if (depois.erroOtp) {
    if (depois.erroOtp === 'bloqueado') throw new ErroHttp(429, 'Código de entrega temporariamente bloqueado. Aguarde 15 minutos ou peça ajuda ao suporte.');
    if (depois.erroOtp === 'expirado') throw conflito('O código de entrega expirou. Peça um novo código pelo pedido.');
    if (depois.erroOtp === 'fora-etapa') throw conflito('A entrega só pode ser concluída depois que o entregador marcar que chegou ao destino.');
    throw pedidoInvalido('Código de entrega incorreto. Confira com o comprador; após 5 tentativas, aguarde o desbloqueio.');
  }
  if (depois.estornar) await executarEstorno(ctx, depois.estornar);
  if (depois.cancelarCobranca) await cancelarCobranca(ctx, filtro.pedidoId, depois.cancelarCobranca);
  if (para === 'ENTREGUE') await processarFilaRepasses(ctx);
  await notificarMudancaPedido(ctx, filtro.pedidoId, para);
}

/** Fluxo excepcional auditável: só admin, só após chegada/ocorrência e com justificativa humana. */
export async function confirmarEntregaRevisada(ctx:Contexto,adminId:string,pedidoId:string,motivo:unknown){
  if(!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  exigir(typeof motivo==='string'&&motivo.trim().length>=10&&motivo.trim().length<=1000,'Descreva a revisão da entrega em pelo menos 10 caracteres.');
  await ctx.banco.transacao(async(tx)=>{
    const [p]=await tx.query('select * from pedidos where id=$1 for update',[pedidoId]);
    if(!p) throw naoEncontrado('Pedido não encontrado.');
    if(p.teste||!p.entregador_id||!['ENTREGADOR_NO_DESTINO','PROBLEMA_NA_ENTREGA'].includes(p.status)) throw conflito('A revisão manual só está disponível para uma entrega ativa que chegou ao destino ou foi registrada como ocorrência.');
    await tx.query('insert into auditoria_entrega_revisada (pedido_id,admin_id,motivo) values ($1,$2,$3)',[pedidoId,adminId,motivo.trim()]);
    await aplicar(ctx,tx,p,'ENTREGUE','ADMIN');
  });
  await processarFilaRepasses(ctx);
  await notificarMudancaPedido(ctx,pedidoId,'ENTREGUE');
  return {status:'ENTREGUE' as const};
}

/** Verifica e consome o OTP dentro da mesma transação que conclui a entrega. */
async function validarOtpEntrega(tx: Banco, p: Linha, codigo: unknown, entregadorId?: string | null): Promise<string | null> {
  if (p.status !== 'ENTREGADOR_NO_DESTINO') return 'fora-etapa';
  const [agoraLinha] = await tx.query<{ agora: Date | string }>('select now() as agora');
  const agora = new Date(agoraLinha.agora).getTime();
  if (p.codigo_entrega_bloqueado_ate && new Date(p.codigo_entrega_bloqueado_ate).getTime() > agora) {
    await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'ENTREGA',$2,'BLOQUEADO')", [p.id, entregadorId ?? null]);
    return 'bloqueado';
  }
  let hash = p.codigo_entrega_hash as string | null;
  let expira = p.codigo_entrega_expira_em ? new Date(p.codigo_entrega_expira_em).getTime() : 0;
  // Migra código de pedidos antigos sob o lock da linha. A validade começa uma vez e nunca é prorrogada por tentativa.
  if (!hash) {
    const legado = String(decifrar(p.codigo_entrega) ?? '');
    if (/^\d{4}$/.test(legado)) {
      hash = indiceCego(legado);
      expira = agora + 24 * 60 * 60 * 1000;
      await tx.query('update pedidos set codigo_entrega_hash=$2,codigo_entrega_expira_em=to_timestamp($3/1000.0),codigo_entrega_gerado_em=coalesce(codigo_entrega_gerado_em,now()) where id=$1', [p.id, hash, expira]);
    }
  }
  if (!expira) {
    expira = agora + 24 * 60 * 60 * 1000;
    await tx.query('update pedidos set codigo_entrega_expira_em=to_timestamp($2/1000.0) where id=$1', [p.id, expira]);
  }
  if (expira <= agora) {
    await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'ENTREGA',$2,'EXPIRADO')", [p.id, entregadorId ?? null]);
    return 'expirado';
  }
  const informado = typeof codigo === 'string' ? codigo.trim() : '';
  if (hash && /^\d{4}$/.test(informado) && iguaisSemVazarTempo(indiceCego(informado), hash)) {
    await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'ENTREGA',$2,'CORRETO')", [p.id, entregadorId ?? null]);
    // Código de uso único; status/financeiro e consumo são commitados juntos.
    await tx.query('update pedidos set codigo_entrega_hash=null,codigo_entrega_bloqueado_ate=null where id=$1', [p.id]);
    return null;
  }
  const erros = Number(p.tentativas_codigo ?? 0) + 1;
  const bloqueia = erros >= MAXIMO_ERROS_CODIGO;
  await tx.query('update pedidos set tentativas_codigo=$2,codigo_entrega_bloqueado_ate=case when $3 then now()+interval \'15 minutes\' else codigo_entrega_bloqueado_ate end where id=$1', [p.id, bloqueia ? 0 : erros, bloqueia]);
  await tx.query("insert into tentativas_otp_entrega (pedido_id,tipo,entregador_id,resultado) values ($1,'ENTREGA',$2,'INCORRETO')", [p.id, entregadorId ?? null]);
  return 'incorreto';
}

async function notificarMudancaPedido(ctx: Contexto, pedidoId: string, para: StatusPedido) {
  const [p] = await ctx.banco.query(
    `select p.numero,p.cliente_id,e.usuario_id as entregador_usuario_id,l.dono_id,
       (select id from historico_pedido where pedido_id=p.id order by id desc limit 1) as evento_id
     from pedidos p join lojas l on l.id=p.loja_id left join entregadores e on e.id=p.entregador_id where p.id=$1`, [pedidoId],
  );
  if (!p) return;
  const mensajes: { usuario: string | null; tipo: string; titulo: string; texto: string; tela: string }[] = [];
  const numero = `Pedido #${p.numero}`;
  const estados: Partial<Record<StatusPedido, { titulo: string; texto: string }>> = {
    EM_PREPARO: { titulo: 'Pedido em preparação', texto: `${numero} está sendo preparado pela loja.` },
    PRONTO: { titulo: 'Pedido pronto', texto: `${numero} está pronto para retirada pelo entregador.` },
    ENTREGADOR_A_CAMINHO: { titulo: 'Entrega atribuída', texto: `Você aceitou ${numero}. Siga para a loja.` },
    ENTREGADOR_NA_LOJA: { titulo: 'Entregador chegou à loja', texto: `O entregador chegou para retirar ${numero}.` },
    EM_ROTA: { titulo: 'Pedido saiu para entrega', texto: `${numero} está a caminho.` },
    ENTREGADOR_NO_DESTINO: { titulo: 'Entregador chegou', texto: `O entregador chegou com ${numero}. Informe o código de entrega.` },
    ENTREGUE: { titulo: 'Entrega concluída', texto: `${numero} foi concluído.` },
    CANCELADO: { titulo: 'Pedido cancelado', texto: `${numero} foi cancelado.` },
  };
  const copy = estados[para];
  if (!copy) return;
  const tela = para === 'ENTREGUE' ? 'pedido' : 'pedido';
  if (p.cliente_id && ['EM_PREPARO','PRONTO','ENTREGADOR_A_CAMINHO','EM_ROTA','ENTREGADOR_NO_DESTINO','ENTREGUE','CANCELADO'].includes(para))
    mensajes.push({ usuario:p.cliente_id,tipo:`PEDIDO_${para}`,titulo:copy.titulo,texto:copy.texto,tela });
  if (p.dono_id && ['ENTREGADOR_A_CAMINHO','ENTREGADOR_NA_LOJA','EM_ROTA','ENTREGUE','CANCELADO'].includes(para))
    mensajes.push({ usuario:p.dono_id,tipo:`PEDIDO_${para}`,titulo:copy.titulo,texto:copy.texto,tela });
  if (p.entregador_usuario_id && ['ENTREGADOR_A_CAMINHO','PRONTO','CANCELADO','ENTREGUE'].includes(para))
    mensajes.push({ usuario:p.entregador_usuario_id,tipo:`ENTREGADOR_PEDIDO_${para}`,titulo:copy.titulo,texto:copy.texto,tela:'corrida' });
  for (const m of mensajes) await avisarUsuario(ctx.banco,ctx.push,m.usuario!,{titulo:m.titulo,texto:m.texto,dados:{tipo:m.tipo,pedidoId,tela:m.tela}},ctx.log,`pedido:${pedidoId}:evento:${p.evento_id}:${m.tipo}`);
}

/**
 * Melhor esforço: se o Mercado Pago não deixar cancelar (ex.: o cliente acabou de pagar),
 * o webhook do pagamento chega depois e o servidor devolve o dinheiro sozinho.
 */
async function cancelarCobranca(ctx: Contexto, pedidoId: string, cobrancaId: string) {
  try {
    await ctx.mp.cancelar(cobrancaId, `cancelar-${pedidoId}`);
  } catch (erro) {
    ctx.log.error({ erro, pedidoId, cobrancaId }, 'não foi possível cancelar o Pix no Mercado Pago');
  }
}

const STATUS_VALIDOS = new Set<string>([
  'AGUARDANDO_PAGAMENTO', 'PAGAMENTO_RECUSADO', 'PAGO', 'ACEITO', 'RECUSADO', 'EM_PREPARO', 'PRONTO', 'AGUARDANDO_POSTAGEM', 'EM_TRANSPORTE', 'BUSCANDO_ENTREGADOR',
  'ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO', 'ENTREGUE', 'PROBLEMA_NA_ENTREGA', 'CANCELADO',
]);

export async function mudarPelaLoja(ctx: Contexto, usuarioId: string, pedidoId: string, para: unknown) {
  exigir(typeof para === 'string' && STATUS_VALIDOS.has(para), 'Status inválido.');
  const loja = await lojaDoUsuario(ctx.banco, usuarioId);
  return mudarPelaLojaId(ctx, loja.id, pedidoId, para);
}

export async function mudarPelaLojaId(ctx: Contexto, lojaId: string, pedidoId: string, para: unknown) {
  exigir(typeof para === 'string' && STATUS_VALIDOS.has(para), 'Status inválido.');
  await mudar(ctx, { pedidoId, lojaId }, para as StatusPedido, 'LOJA');
  const [p] = await ctx.banco.query(`${SELECT_PEDIDO} where p.id = $1`, [pedidoId]);
  return pedidoLojaDTO(p, (await historicoDe(ctx.banco, [pedidoId])).get(pedidoId) ?? []);
}

/** A compra da etiqueta começa a etapa de postagem sem buscar um entregador local. */
export async function marcarEtiquetaComprada(ctx:Contexto,lojaId:string,pedidoId:string) {
  await ctx.banco.transacao(async(tx)=>{
    const [p]=await tx.query('select status,frete_provedor from pedidos where id=$1 and loja_id=$2 for update',[pedidoId,lojaId]);
    if(!p) throw naoEncontrado('Pedido não encontrado nesta loja.');
    if(p.frete_provedor!=='MELHOR_ENVIO') throw conflito('Este pedido não usa envio nacional.');
    if(p.status==='AGUARDANDO_POSTAGEM') return;
    if(p.status!=='PRONTO') throw conflito('O pedido precisa estar pronto antes da compra da etiqueta.');
    await tx.query("update pedidos set status='AGUARDANDO_POSTAGEM',atualizado_em=now() where id=$1",[pedidoId]);
    await registrar(tx,pedidoId,'PRONTO','AGUARDANDO_POSTAGEM','SISTEMA');
  });
}

/** Só libera o pagamento quando o comprador confirma que recebeu o envio nacional. */
export async function confirmarEntregaNacional(ctx:Contexto,clienteId:string,pedidoId:string) {
  const [e]=await ctx.banco.query('select e.status from envios e join pedidos p on p.id=e.pedido_id where e.pedido_id=$1 and p.cliente_id=$2 and e.provedor=\'MELHOR_ENVIO\'',[pedidoId,clienteId]);
  if(!e) throw naoEncontrado('Envio não encontrado.');
  if(e.status!=='ENTREGUE') throw conflito('A transportadora ainda não marcou o pacote como entregue.');
  await mudar(ctx,{pedidoId,clienteId},'ENTREGUE','CLIENTE');
  return pedidoDoCliente(ctx.banco,clienteId,pedidoId);
}

export async function cancelarPeloCliente(ctx: Contexto, clienteId: string, pedidoId: string) {
  await mudar(ctx, { pedidoId, clienteId }, 'CANCELADO', 'CLIENTE');
  return pedidoDoCliente(ctx.banco, clienteId, pedidoId);
}

export async function confirmarRetirada(ctx: Contexto, clienteId: string, pedidoId: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const [pedido] = await ctx.banco.query('select tipo_entrega,status from pedidos where id=$1 and cliente_id=$2', [pedidoId, clienteId]);
  if (!pedido) throw naoEncontrado('Pedido não encontrado.');
  if (pedido.tipo_entrega !== 'RETIRADA') throw conflito('Este pedido não foi marcado para retirada.');
  if (pedido.status !== 'PRONTO') throw conflito('A retirada fica disponível quando a loja marcar o pedido como pronto.');
  await mudar(ctx, { pedidoId, clienteId }, 'ENTREGUE', 'CLIENTE');
  return pedidoDoCliente(ctx.banco, clienteId, pedidoId);
}

/** Reordenação segura: devolve os itens para a tela; o cliente confere estoque e preço antes de pagar de novo. */
export async function itensParaRepetir(banco: Banco, clienteId: string, pedidoId: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const [p] = await banco.query(`select p.itens,p.loja_id,l.nome_fantasia from pedidos p join lojas l on l.id=p.loja_id
    where p.id=$1 and p.cliente_id=$2 and p.status='ENTREGUE'`, [pedidoId, clienteId]);
  if (!p) throw naoEncontrado('Pedido entregue não encontrado.');
  const ids = (Array.isArray(p.itens) ? p.itens : []).map((i: any) => i.produtoId).filter(ehUuid);
  const produtos = await banco.query('select * from produtos where loja_id=$1 and id=any($2::uuid[])', [p.loja_id, ids]);
  const porId = new Map(produtos.map((x) => [x.id, x]));
  const itens = (Array.isArray(p.itens) ? p.itens : []).map((i: any) => {
    const atual = porId.get(i.produtoId);
    const vars = atual?.estoque_variacoes && typeof atual.estoque_variacoes === 'object' ? atual.estoque_variacoes : {};
    const estoque = i.variacao && Object.prototype.hasOwnProperty.call(vars, i.variacao) ? Number(vars[i.variacao]) : Number(atual?.estoque ?? 0);
    return { produto: atual ? produtoDTO(atual) : null, quantidade: i.quantidade, variacao: i.variacao, disponivel: !!atual?.disponivel && (!atual.estoque_controlado || estoque >= i.quantidade) };
  });
  return { lojaId: p.loja_id, lojaNome: p.nome_fantasia, itens };
}

// ---------------------------------------------------------------- Criar pedido (cliente)

type ItemEntrada = { produtoId: string; quantidade: number; variacao?: string; observacao?: string };

function lerEndereco(e: any): FormEndereco {
  const t = (k: keyof FormEndereco) => (typeof e?.[k] === 'string' ? e[k].trim() : '');
  return { cep: t('cep'), logradouro: t('logradouro'), numero: t('numero'), complemento: t('complemento'), bairro: t('bairro'), cidade: t('cidade'), uf: t('uf').toUpperCase() };
}

export async function criarPedido(ctx: Contexto, cliente: Linha, corpo: any) {
  const { banco, mp, config } = ctx;
  exigir(ehUuid(corpo?.lojaId), 'Loja inválida.');
  exigir(corpo?.pagamento === 'PIX' || corpo?.pagamento === 'CARTAO', 'Escolha Pix ou cartão.');
  if (!mp.ficticio) {
    const faltando = [!config.mpAccessToken && 'MERCADOPAGO_ACCESS_TOKEN', !config.mpWebhookSecret && 'MERCADOPAGO_WEBHOOK_SECRET'].filter(Boolean);
    if (faltando.length) throw new ErroHttp(503, `Pagamentos indisponíveis: configure ${faltando.join(' e ')} no ambiente da API.`);
  }
  const itensEntrada: ItemEntrada[] = Array.isArray(corpo?.itens) ? corpo.itens : [];
  exigir(itensEntrada.length > 0 && itensEntrada.length <= 50, 'O carrinho está vazio.');
  const tipoEntrega = corpo?.tipoEntrega === 'RETIRADA' ? 'RETIRADA' : 'ENTREGA';
  const endereco = tipoEntrega === 'RETIRADA' ? lerEndereco({}) : lerEndereco(corpo?.endereco);
  const errosEndereco = tipoEntrega === 'RETIRADA' ? {} : errosDoFormulario(endereco, REGRAS_ENDERECO);
  if (!semErros(errosEndereco)) throw pedidoInvalido('Confira o endereço de entrega.', errosEndereco);

  const [loja] = await banco.query(`select * from lojas where id = $1 and situacao = 'APROVADA' and ativada_em is not null`, [corpo.lojaId]);
  if (!loja) throw naoEncontrado('Loja não encontrada.');
  if (loja.assinatura_status !== 'ATIVA') throw conflito('A mensalidade do plano precisa estar ativa para receber pedidos.');
  if (!horarioAberto(loja)) throw conflito('A loja está fechada agora.');
  if (tipoEntrega === 'RETIRADA' && !loja.retirada_habilitada) throw conflito('Esta loja não aceita retirada no balcão.');
  const cotacaoFreteId = typeof corpo?.cotacaoFreteId === 'string' ? corpo.cotacaoFreteId : '';
  const freteServicoId = typeof corpo?.freteServicoId === 'string' ? corpo.freteServicoId : '';
  const usaTransportadora = Boolean(cotacaoFreteId || freteServicoId);
  if (tipoEntrega === 'RETIRADA' && usaTransportadora) throw pedidoInvalido('Retirada na loja não usa cotação de transportadora.');
  if (tipoEntrega === 'ENTREGA' && !usaTransportadora) validarDestinoLocal(loja, endereco);
  if (usaTransportadora && (!cotacaoFreteId || !freteServicoId || !ehUuid(cotacaoFreteId) || freteServicoId.length > 100)) {
    throw pedidoInvalido('A cotação ou a modalidade de frete é inválida. Calcule novamente.');
  }
  if (usaTransportadora) {
    const ufs = Array.isArray(loja.ufs_atendidas) ? loja.ufs_atendidas : [];
    if (!loja.melhor_envio_conectado) throw conflito('Esta loja ainda não habilitou transportadoras para envio nacional.');
    if (!ufs.includes(endereco.uf)) throw conflito(`Esta loja não configurou envio para ${endereco.uf}.`);
  }

  // Preço sempre do banco, nunca do aparelho.
  const ids = [...new Set(itensEntrada.map((i) => i?.produtoId))];
  exigir(ids.every(ehUuid), 'Produto inválido.');
  const produtos = new Map(
    (await banco.query('select * from produtos where loja_id = $1 and id = any($2::uuid[])', [loja.id, ids])).map((p) => [p.id, p]),
  );
  const itens = itensEntrada.map((i) => {
    const p = produtos.get(i.produtoId);
    if (!p) throw pedidoInvalido('Um dos produtos não é desta loja. Cada pedido é de uma loja só.');
    if (!p.disponivel) throw conflito(`${p.nome} ficou indisponível. Remova do carrinho.`);
    exigir(Number.isInteger(i.quantidade) && i.quantidade >= 1 && i.quantidade <= 99, 'Quantidade inválida.');
    const variacoes: string[] = p.variacoes ?? [];
    if (variacoes.length) exigir(typeof i.variacao === 'string' && variacoes.includes(i.variacao), `Escolha uma opção de ${p.nome}.`);
    const estoqueVariacoes = p.estoque_variacoes && typeof p.estoque_variacoes === 'object' ? p.estoque_variacoes : {};
    if (p.estoque_controlado) {
      const disponivel = i.variacao && Object.prototype.hasOwnProperty.call(estoqueVariacoes, i.variacao)
        ? Number(estoqueVariacoes[i.variacao]) : Number(p.estoque);
      exigir(Number.isInteger(disponivel) && disponivel >= i.quantidade, `Estoque insuficiente de ${p.nome}${i.variacao ? ` (${i.variacao})` : ''}.`);
    }
    const observacao = typeof i.observacao === 'string' ? i.observacao.trim().slice(0, 140) : '';
    return {
      produtoId: p.id,
      nome: p.nome,
      precoCentavos: p.preco_centavos,
      quantidade: i.quantidade,
      variacao: variacoes.length ? i.variacao : null,
      observacao: observacao || null,
      fotoUrl: p.foto_id ? `/imagens/${p.foto_id}` : null,
    };
  });
  const subtotal = itens.reduce((s, i) => s + i.precoCentavos * i.quantidade, 0);
  // Retirada não cobra entrega; em entrega o servidor calcula o frete para o endereço conferido.
  let frete: { taxaCentavos: number; distanciaMetros: number | null; destino?: Record<string, unknown> | null };
  let opcaoNacional: melhorEnvio.OpcaoFreteNacional | null = null;
  if (tipoEntrega === 'RETIRADA') {
    frete = { taxaCentavos: 0, distanciaMetros: null, destino: null };
  } else if (usaTransportadora) {
    const dadosEmbalagem = itens.map((item) => {
      const p = produtos.get(item.produtoId)!;
      return {
        id: p.id as string, nome: p.nome as string, quantidade: item.quantidade, precoCentavos: Number(p.preco_centavos),
        pesoGramas: Number(p.peso_gramas), alturaCm: Number(p.embalagem_altura_cm), larguraCm: Number(p.embalagem_largura_cm), comprimentoCm: Number(p.embalagem_comprimento_cm),
      };
    });
    const validada = await melhorEnvio.validarCotacao(banco, loja.id, cliente.id, cotacaoFreteId, freteServicoId, somenteDigitos(endereco.cep), dadosEmbalagem);
    const opcoesAtuais = await melhorEnvio.cotar(banco, config, loja, somenteDigitos(endereco.cep), dadosEmbalagem);
    opcaoNacional = opcoesAtuais.find((o) => o.id === validada.opcao.id) ?? null;
    if (!opcaoNacional || opcaoNacional.precoCentavos !== validada.opcao.precoCentavos) {
      throw conflito('O preço ou a disponibilidade desta transportadora mudou. Calcule o frete novamente.');
    }
    frete = { taxaCentavos: opcaoNacional.precoCentavos, distanciaMetros: null, destino: null };
  } else {
    frete = await calcularFrete(banco, ctx.mapas ?? new SemMapas(), loja, endereco, corpo?.ponto);
  }
  const taxa = frete.taxaCentavos;
  const comissao = planoPorId(loja.plano as IdPlano).comissaoBps;

  const codigoEntrega = novoCodigoEntrega();
  const { pedido, total } = await banco.transacao(async (tx) => {
    // Carrinhos com os mesmos produtos em ordens diferentes adquirem travas
    // na mesma ordem. O catálogo pode mudar durante o cálculo do frete.
    const atuais = new Map((await tx.query('select * from produtos where loja_id=$1 and id=any($2::uuid[]) order by id for update', [loja.id, ids])).map((p) => [p.id, p]));
    for (const item of itens) {
      const atual = atuais.get(item.produtoId);
      if (!atual || !atual.disponivel) throw conflito(`${item.nome} não está disponível agora.`);
      if (atual.preco_centavos !== item.precoCentavos) throw conflito('O preço mudou. Atualize o carrinho antes de pagar.');
      const anterior = produtos.get(item.produtoId)!;
      const porOpcao = (p: Linha) => item.variacao != null && Object.hasOwn(p.estoque_variacoes ?? {}, item.variacao);
      if (atual.estoque_controlado !== anterior.estoque_controlado || porOpcao(atual) !== porOpcao(anterior) ||
          (item.variacao == null ? atual.variacoes.length > 0 : !atual.variacoes.includes(item.variacao))) {
        throw conflito('As opções ou o controle de estoque mudaram. Atualize o carrinho antes de pagar.');
      }
    }
    let cupom: Linha | undefined;
    let desconto = 0;
    const codigoCupom = typeof corpo?.cupom === 'string' ? corpo.cupom.trim().toUpperCase() : '';
    if (codigoCupom) {
      [cupom] = await tx.query(`select * from cupons where upper(codigo)=$1 and ativo and (loja_id=$2 or loja_id is null)
        and (inicia_em is null or inicia_em<=now()) and (termina_em is null or termina_em>now())
        order by (loja_id is null),criado_em desc limit 1 for update`, [codigoCupom, loja.id]);
      if (!cupom) throw pedidoInvalido('Cupom inválido ou fora do prazo.');
      await validarBeneficio(tx, cupom, cliente.id, config.recursos.rewards);
      if (subtotal < Number(cupom.minimo_centavos)) throw pedidoInvalido(`Este cupom exige compras a partir de R$ ${(Number(cupom.minimo_centavos)/100).toFixed(2).replace('.',',')}.`);
      const [usos] = await tx.query('select count(*)::int as n from usos_cupom where cupom_id=$1', [cupom.id]);
      const [usoCliente] = await tx.query('select count(*)::int as n from usos_cupom where cupom_id=$1 and cliente_id=$2', [cupom.id, cliente.id]);
      if (cupom.limite_usos != null && usos.n >= cupom.limite_usos) throw conflito('Este cupom já atingiu o limite de usos.');
      if (cupom.limite_por_cliente != null && usoCliente.n >= cupom.limite_por_cliente) throw conflito('Você já usou este cupom o máximo permitido.');
      desconto = cupom.tipo === 'PERCENTUAL' ? Math.floor(subtotal * Number(cupom.valor) / 100) : Math.min(subtotal, Number(cupom.valor));
    }
    const total = subtotal - desconto + taxa;
    if (total <= 0) throw pedidoInvalido('O total precisa ser maior que zero.');
    const [p] = await tx.query(
      `insert into pedidos (loja_id, cliente_id, status, itens, subtotal_centavos, taxa_entrega_centavos, total_centavos, comissao_bps,
         taxa_pagamento_online_bps, endereco, pagamento_forma, codigo_entrega, codigo_entrega_hash, codigo_entrega_expira_em, codigo_entrega_gerado_em,
         distancia_metros, tipo_entrega, cupom_id, desconto_centavos,
         cotacao_frete_id, frete_provedor, frete_servico)
       values ($1,$2,'AGUARDANDO_PAGAMENTO',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) returning *`,
      [loja.id, cliente.id, JSON.stringify(itens), subtotal, taxa, total, comissao, config.taxaPagamentoOnlineBps,
        // O ponto do destino vai cifrado junto com o endereço (o entregador recebe depois da coleta).
        JSON.stringify(cifrarJson(tipoEntrega === 'RETIRADA' ? {} : { ...endereco, cep: somenteDigitos(endereco.cep), ...(frete.destino ?? {}) })),
        corpo.pagamento, cifrar(codigoEntrega), indiceCego(codigoEntrega), new Date(Date.now()+24*60*60_000), new Date(),
        frete.distanciaMetros, tipoEntrega, cupom?.id ?? null, desconto,
        opcaoNacional ? cotacaoFreteId : null, opcaoNacional ? 'MELHOR_ENVIO' : null,
        opcaoNacional ? JSON.stringify({ id: opcaoNacional.id, servicoId: opcaoNacional.servicoId, transportadoraId: opcaoNacional.transportadoraId,
          transportadora: opcaoNacional.transportadora, modalidade: opcaoNacional.modalidade, prazoDias: opcaoNacional.prazoDias,
          prazoPreparacaoDias: Number(loja.prazo_preparacao_dias ?? 1), pacotes: opcaoNacional.pacotes }) : null],
    );
    if (opcaoNacional) {
      const [cotacao] = await tx.query(
        `update cotacoes_frete set cliente_id=$3,pedido_id=$2 where id=$1 and loja_id=$4 and (cliente_id=$3 or cliente_id is null) and pedido_id is null and expira_em>now() returning id`,
        [cotacaoFreteId,p.id,cliente.id,loja.id],
      );
      if (!cotacao) throw conflito('A cotação expirou ou já foi usada. Calcule o frete novamente.');
    }
    await registrar(tx, p.id, null, 'AGUARDANDO_PAGAMENTO', 'CLIENTE');
    for (const item of itens) {
      const atual = atuais.get(item.produtoId)!;
      if (!atual.estoque_controlado) continue;
      const vars = atual.estoque_variacoes && typeof atual.estoque_variacoes === 'object' ? atual.estoque_variacoes : {};
      if (item.variacao && Object.prototype.hasOwnProperty.call(vars, item.variacao)) {
        const [alterado] = await tx.query(`update produtos set estoque_variacoes=jsonb_set(estoque_variacoes,array[$2]::text[],to_jsonb(coalesce((estoque_variacoes->>$2)::int,0)-$3),false),atualizado_em=now()
          where id=$1 and coalesce((estoque_variacoes->>$2)::int,0)>=$3 returning estoque_variacoes`, [atual.id, item.variacao, item.quantidade]);
        if (!alterado) throw conflito(`Estoque insuficiente de ${item.nome} (${item.variacao}).`);
        const v = alterado.estoque_variacoes;
        if (v && Object.values(v).every((n: any) => Number(n) <= 0)) await tx.query('update produtos set disponivel=false,pausado_por_estoque=true where id=$1', [atual.id]);
      } else {
        const [alterado] = await tx.query(`update produtos set estoque=estoque-$2,disponivel=case when estoque-$2=0 then false else disponivel end,
          pausado_por_estoque=case when estoque-$2=0 then true else pausado_por_estoque end,atualizado_em=now()
          where id=$1 and estoque_controlado and estoque >= $2 returning id`, [atual.id, item.quantidade]);
        if (!alterado) throw conflito(`Estoque insuficiente de ${item.nome}.`);
      }
    }
    if (cupom) await tx.query('insert into usos_cupom (cupom_id,pedido_id,cliente_id,desconto_centavos,rewards_nivel) values ($1,$2,$3,$4,$5)', [cupom.id, p.id, cliente.id, desconto, cupom.rewards_nivel]);
    return { pedido: p, total, desconto };
  });

  const expiraEm = new Date(Date.now() + config.minutosParaPagarPix * 60_000);
  try {
    if (corpo.pagamento === 'PIX') {
      const pix = await mp.criarPix({
        valorCentavos: total,
        referencia: pedido.id,
        pagador: { email: cliente.email, nome: cliente.nome, cpf: String(decifrar(cliente.cpf)) },
        minutosParaPagar: config.minutosParaPagarPix,
        chaveIdempotencia: `pedido-${pedido.id}`,
      });
      await banco.query(
        `update pedidos set mp_pagamento_id = $2, pix_copia_cola = $3, pix_qr_base64 = $4, pix_link = $5, pagamento_expira_em = $6 where id = $1`,
        [pedido.id, pix.id, pix.copiaECola, pix.qrBase64, pix.linkPagamento || null, pix.expiraEm],
      );
    } else {
      const ck = await mp.criarCheckout({
        valorCentavos: total,
        titulo: `Pedido ${pedido.numero} - ${loja.nome_fantasia}`,
        referencia: pedido.id,
        emailPagador: cliente.email,
        urlRetorno: config.urlRetornoCheckout || undefined,
        expiraEm,
      });
      await banco.query(`update pedidos set mp_preferencia_id = $2, checkout_url = $3, pagamento_expira_em = $4 where id = $1`, [
        pedido.id,
        ck.id,
        ck.url,
        expiraEm.toISOString(),
      ]);
    }
  } catch (erro) {
    const statusMP = erro instanceof ErroMercadoPago ? erro.status : undefined;
    const recusado = corpo.pagamento === 'PIX' && statusMP === 402;
    // O corpo de erro do provedor pode conter dados do pagador.
    ctx.log.warn({ statusMP, pedidoId: pedido.id }, recusado ? 'Pix recusado' : 'falha ao gerar pagamento');
    const situacao = await banco.transacao(async tx => {
      const [atual] = await tx.query('select * from pedidos where id = $1 for update', [pedido.id]);
      // Um webhook pode ter chegado antes da resposta HTTP da criação.
      if (atual.status !== 'AGUARDANDO_PAGAMENTO') return atual.status;
      const destino = recusado ? 'PAGAMENTO_RECUSADO' : 'CANCELADO';
      await aplicar(ctx, tx, atual, destino, 'SISTEMA');
      return destino;
    });
    if (situacao === 'PAGAMENTO_RECUSADO') {
      throw new ErroHttp(402, 'O Mercado Pago recusou o Pix. Confira seus dados ou escolha outra forma de pagamento.');
    }
    if (situacao !== 'CANCELADO') return pedidoDoCliente(banco, cliente.id, pedido.id);
    throw new ErroHttp(502, 'Não foi possível gerar o pagamento agora. Tente de novo em instantes.');
  }
  return pedidoDoCliente(banco, cliente.id, pedido.id);
}

// ---------------------------------------------------------------- Pedido teste (como no vídeo do iFood)

/**
 * Cria o pedido teste da loja: não é cobrado, não aparece para clientes e não chama entregador.
 * A loja aceita, separa, marca pronto e despacha. Ao despachar, a loja fica ativada.
 */
export async function criarPedidoTeste(ctx: Contexto, usuarioId: string) {
  const loja = await lojaDoUsuario(ctx.banco, usuarioId);
  if (loja.situacao !== 'APROVADA') throw conflito('O pedido teste fica disponível depois que a loja for aprovada.');
  const [aberto] = await ctx.banco.query(
    `select id from pedidos where loja_id = $1 and teste and status not in ('ENTREGUE', 'CANCELADO', 'RECUSADO')`,
    [loja.id],
  );
  if (aberto) return pedidoTesteDTO(ctx, aberto.id);
  const [produto] = await ctx.banco.query('select * from produtos where loja_id = $1 and disponivel order by criado_em limit 1', [loja.id]);
  if (!produto) throw conflito('Confira o estoque: cadastre e ative pelo menos um produto antes do pedido teste.');

  const item = {
    produtoId: produto.id,
    nome: produto.nome,
    precoCentavos: produto.preco_centavos,
    quantidade: 1,
    variacao: produto.variacoes?.[0] ?? null,
    observacao: 'PEDIDO TESTE — NÃO ENTREGAR',
    fotoUrl: produto.foto_id ? `/imagens/${produto.foto_id}` : null,
  };
  const id = await ctx.banco.transacao(async (tx) => {
    const [p] = await tx.query(
      `insert into pedidos (loja_id, cliente_id, teste, status, itens, subtotal_centavos, taxa_entrega_centavos, total_centavos, comissao_bps, endereco, codigo_entrega, codigo_entrega_hash, codigo_entrega_expira_em, codigo_entrega_gerado_em)
       values ($1, null, true, 'PAGO', $2, $3, $4, $5, 0, $6, $7, $8, now()+interval '24 hours', now()) returning id`,
      [
        loja.id,
        JSON.stringify([item]),
        produto.preco_centavos,
        loja.taxa_entrega_centavos,
        produto.preco_centavos + loja.taxa_entrega_centavos,
        JSON.stringify(cifrarJson({ cep: '00000000', logradouro: 'Rua Teste', numero: '0', complemento: 'Pedido teste — não entregar', bairro: 'Teste', cidade: 'Teste', uf: 'MG' })),
        cifrar('0000'), indiceCego('0000'),
      ],
    );
    await registrar(tx, p.id, null, 'PAGO', 'SISTEMA');
    return p.id as string;
  });
  return pedidoTesteDTO(ctx, id);
}

async function pedidoTesteDTO(ctx: Contexto, id: string) {
  const [p] = await ctx.banco.query(`${SELECT_PEDIDO} where p.id = $1`, [id]);
  return pedidoLojaDTO(p, (await historicoDe(ctx.banco, [id])).get(id) ?? []);
}

// ---------------------------------------------------------------- Webhook do Mercado Pago

export type ResultadoNotificacao = 'ignorada' | 'duplicada' | 'processada';

/**
 * Processa uma notificação já com a assinatura conferida.
 * Nunca confia no corpo da notificação: busca o pagamento na API do Mercado Pago.
 * Cada notificação é processada uma vez só (tabela notificacoes_mp).
 */
export async function processarNotificacao(ctx: Contexto, n: { chave: string; tipo: string; recursoId: string }): Promise<ResultadoNotificacao> {
  if (!n.recursoId) return 'ignorada';
  const handlersEspeciais: Record<string, () => Promise<string>> = {
    subscription_preapproval: () => processarEventoPreapproval(ctx, n.recursoId),
    subscription_authorized_payment: () => processarEventoFatura(ctx, n.recursoId),
    topic_chargebacks_wh: () => processarContestacao(ctx, n.recursoId),
  };
  const handlerEspecial = Object.hasOwn(handlersEspeciais,n.tipo) ? handlersEspeciais[n.tipo] : undefined;
  if (handlerEspecial) {
    const [inserida] = await ctx.banco.query(
      `insert into notificacoes_mp (chave, tipo, recurso_id) values ($1, $2, $3) on conflict (chave) do nothing returning chave`,
      [n.chave, n.tipo, n.recursoId],
    );
    if (!inserida) {
      const [existente] = await ctx.banco.query('select processada_em from notificacoes_mp where chave = $1', [n.chave]);
      if (existente?.processada_em) return 'duplicada';
    }
    let resultado: string;
    try {
      resultado = await handlerEspecial();
    } catch (erro) {
      // Id que não existe no Mercado Pago (ex.: botão "Simular" do painel): registra e responde 200.
      // Qualquer outro erro sobe: o webhook responde 500 e o Mercado Pago reenvia.
      if (!(erro instanceof ErroMercadoPago && erro.status === 404)) throw erro;
      resultado = `${n.tipo} ${n.recursoId} não existe no Mercado Pago (simulação?)`;
      ctx.log.warn({ notificacao: n.chave, tipo: n.tipo }, 'notificação de recurso que não existe no Mercado Pago');
    }
    await ctx.banco.query('update notificacoes_mp set processada_em = now(), resultado = $2 where chave = $1', [n.chave, resultado]);
    return 'processada';
  }
  // "order" = Pix (API Orders). "payment" = cartão (Checkout Pro).
  if (n.tipo !== 'payment' && n.tipo !== 'order') return 'ignorada';
  const tipo = n.tipo as TipoCobranca;
  const [inserida] = await ctx.banco.query(
    `insert into notificacoes_mp (chave, tipo, recurso_id) values ($1, $2, $3) on conflict (chave) do nothing returning chave`,
    [n.chave, n.tipo, n.recursoId],
  );
  if (!inserida) {
    const [existente] = await ctx.banco.query('select processada_em from notificacoes_mp where chave = $1', [n.chave]);
    if (existente?.processada_em) return 'duplicada';
  }

  let pagamento: PagamentoMP;
  try {
    pagamento = await ctx.mp.obterCobranca(tipo, n.recursoId);
  } catch (erro) {
    // Não existe (ex.: o botão "Simular" do painel do Mercado Pago manda um id inventado): registra e encerra.
    // Qualquer outro erro (Mercado Pago fora do ar, sem internet): sobe, o webhook responde 500 e o MP reenvia.
    if (erro instanceof ErroMercadoPago && erro.status === 404) {
      await ctx.banco.query('update notificacoes_mp set processada_em = now(), resultado = $2 where chave = $1', [
        n.chave,
        `${tipo} ${n.recursoId} não existe no Mercado Pago (simulação?)`,
      ]);
      ctx.log.warn({ notificacao: n.chave, tipo, id: n.recursoId }, 'notificação de cobrança que não existe no Mercado Pago');
      return 'processada';
    }
    throw erro;
  }
  let resultado = 'sem pedido';
  let estornar: string | undefined;
  let pedidoPago: string | undefined;

  if(pagamento.tipo!==tipo || pagamento.id.toLowerCase()!==n.recursoId.toLowerCase()){
    await ctx.banco.query("update notificacoes_mp set processada_em=now(),resultado='Recurso divergente' where chave=$1",[n.chave]);
    return 'ignorada';
  }
  if (pagamento.status === 'charged_back' && pagamento.referencia && ehUuid(pagamento.referencia)) {
    resultado = await bloquearRepassePorPagamento(ctx, pagamento.referencia, pagamento.id, pagamento.valorCentavos);
    await ctx.banco.query('update notificacoes_mp set processada_em = now(), resultado = $2 where chave = $1', [n.chave, resultado]);
    ctx.log.info({ notificacao: n.chave, tipo, cobranca: pagamento.id, status: pagamento.statusOriginal, resultado }, 'notificação do Mercado Pago');
    return 'processada';
  }

  if (pagamento.referencia && ehUuid(pagamento.referencia)) {
    const saida = await ctx.banco.transacao(async (tx) => {
      const [p] = await tx.query('select * from pedidos where id = $1 for update', [pagamento.referencia]);
      if (!p || p.teste) return { resultado: 'sem pedido' };
      if ((p.pagamento_forma==='PIX'?'order':'payment')!==tipo) return {resultado:'modalidade divergente'};
      if (p.mp_pagamento_id && p.mp_pagamento_id !== pagamento.id) return { resultado: `pagamento ${pagamento.id} diferente do pedido; conferir` };

      if (pagamento.statusOriginal.endsWith('/partially_refunded') && (p.mp_pagamento_id === pagamento.id ||
          (pagamento.status === 'approved' && pagamento.valorCentavos === p.total_centavos && pagamento.moeda === 'BRL'))) {
        // Falta o valor líquido confirmado. Suspende os pontos sem mudar o estado financeiro do pedido.
        const [novo] = await tx.query('insert into rewards_estornos (pedido_id,parcial) values ($1,true) on conflict do nothing returning pedido_id', [p.id]);
        if (novo) await auditarRewards(tx, p.cliente_id, 'ESTORNO_PARCIAL', { pedidoId: p.id });
      }
      if (pagamento.status === 'refunded' && p.mp_pagamento_id === pagamento.id) {
        await tx.query("update estornos set status='FEITO',erro=null,atualizado_em=now() where pedido_id=$1 and status<>'FEITO'", [p.id]);
        await tx.query('insert into rewards_estornos (pedido_id) values ($1) on conflict (pedido_id) do update set parcial=false', [p.id]);
        await reverterRewards(tx, p.id, 'Estorno confirmado pelo Mercado Pago');
        return { resultado: 'estorno confirmado; recompensas revertidas' };
      }

      if (pagamento.status === 'approved') {
        if (pagamento.valorCentavos !== p.total_centavos || pagamento.moeda !== 'BRL') {
          return { resultado: `valor divergente: pago ${pagamento.valorCentavos}, pedido ${p.total_centavos}` };
        }
        await tx.query('update pedidos set mp_pagamento_id = $2 where id = $1', [p.id, pagamento.id]);
        if (p.status === 'AGUARDANDO_PAGAMENTO') {
          await aplicar(ctx, tx, p, 'PAGO', 'SISTEMA');
          return { resultado: 'pedido pago', pedidoPago: p.id as string };
        }
        if ((p.status === 'CANCELADO' || p.status === 'PAGAMENTO_RECUSADO') && !p.pago_em) {
          // A unidade já foi liberada. Uma aprovação tardia exige o mesmo estorno idempotente.
          await tx.query(`insert into estornos (pedido_id, valor_centavos) values ($1, $2) on conflict (pedido_id) do nothing`, [p.id, p.total_centavos]);
          return { resultado: p.status === 'CANCELADO' ? 'pago após cancelamento; estorno pedido' : 'pago após recusa; estorno pedido', estornar: p.id };
        }
        return { resultado: 'já estava pago' };
      }
      if (pagamento.status === 'cancelled' && p.status === 'AGUARDANDO_PAGAMENTO') {
        await aplicar(ctx, tx, p, 'CANCELADO', 'SISTEMA');
        return { resultado: 'pagamento expirou; pedido cancelado' };
      }
      if (pagamento.status === 'rejected' && p.status === 'AGUARDANDO_PAGAMENTO' && p.pagamento_forma === 'PIX') {
        await aplicar(ctx, tx, p, 'PAGAMENTO_RECUSADO', 'SISTEMA');
        return { resultado: 'pagamento recusado' };
      }
      return { resultado: `status ${pagamento.status} registrado` };
    });
    resultado = saida.resultado;
    estornar = 'estornar' in saida ? saida.estornar : undefined;
    pedidoPago = 'pedidoPago' in saida ? saida.pedidoPago : undefined;
  }

  await ctx.banco.query('update notificacoes_mp set processada_em = now(), resultado = $2 where chave = $1', [n.chave, resultado]);
  if (estornar) await executarEstorno(ctx, estornar);
  if (pedidoPago) await avisarLojaDoPedido(ctx, pedidoPago);
  ctx.log.info({ notificacao: n.chave, tipo, cobranca: pagamento.id, status: pagamento.statusOriginal, resultado }, 'notificação do Mercado Pago');
  return 'processada';
}

async function bloquearRepassePorPagamento(ctx: Contexto, pedidoId: string, pagamentoId: string, valorCentavos: number) {
  return ctx.banco.transacao(async (tx) => {
    // A referência externa não basta. A cobrança deve ser a que financiou o pedido.
    const [pedido] = await tx.query(`select id from pedidos where id=$1 and not teste
      and mp_pagamento_id=$2 for update`, [pedidoId, pagamentoId]);
    if (!pedido) return 'chargeback sem cobrança correspondente ao pedido';
    // O aviso genérico pode chegar depois da decisão detalhada ou ser reenviado.
    const [novo] = await tx.query(
      `insert into contestacoes_mp (mp_caso_id, mp_pagamento_id, pedido_id, valor_centavos, status)
       select $1,$2,$3,$4,'ABERTA' where not exists (
         select 1 from contestacoes_mp where mp_pagamento_id=$2 and pedido_id=$3
       ) on conflict (mp_caso_id) do nothing returning id`,
      [`payment:${pagamentoId}`, pagamentoId, pedidoId, valorCentavos],
    );
    if (!novo) return 'chargeback já registrado para a cobrança';
    await tx.query(
      `update repasses set status = 'BLOQUEADO', erro = 'Chargeback informado pelo Mercado Pago; aguarda análise.', atualizado_em = now()
       where pedido_id = $1 and status in ('A_PAGAR', 'ENVIADO')`,
      [pedidoId],
    );
    return 'chargeback registrado; repasse bloqueado para análise, sem novo estorno';
  });
}

async function processarContestacao(ctx: Contexto, casoId: string) {
  const caso = await ctx.mp.obterContestacao(casoId);
  if (!caso.pagamentoIds.length) return 'chargeback sem pagamento associado';
  let registrados = 0;
  for (const pagamentoId of caso.pagamentoIds) {
    const situacao = caso.coverageApplied === true ? 'LOJA_FAVORAVEL' : caso.coverageApplied === false ? 'LOJA_DESFAVORAVEL' : 'ABERTA';
    await ctx.banco.transacao(async (tx) => {
      const [pedido] = await tx.query('select id, total_centavos from pedidos where mp_pagamento_id = $1 and not teste for update', [pagamentoId]);
      await tx.query(
        `insert into contestacoes_mp (mp_caso_id, mp_pagamento_id, pedido_id, valor_centavos, status, coverage_applied, motivo, prazo_resposta)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (mp_caso_id) do update set mp_pagamento_id = excluded.mp_pagamento_id, pedido_id = excluded.pedido_id,
           valor_centavos = excluded.valor_centavos, status = excluded.status, coverage_applied = excluded.coverage_applied,
           motivo = excluded.motivo, prazo_resposta = excluded.prazo_resposta, atualizado_em = now()`,
        [`${caso.id}:${pagamentoId}`, pagamentoId, pedido?.id ?? null, caso.valorCentavos ?? pedido?.total_centavos ?? null,
          situacao, caso.coverageApplied, caso.motivo, caso.prazoResposta],
      );
      await tx.query(
        `update contestacoes_mp set status = 'LOJA_FAVORAVEL', atualizado_em = now()
         where mp_caso_id = $1 and mp_caso_id <> $2`,
        [`payment:${pagamentoId}`, `${caso.id}:${pagamentoId}`],
      );
      if (pedido?.id && situacao === 'ABERTA') {
        await tx.query(
          `update repasses set status = 'BLOQUEADO', erro = 'Chargeback em análise; repasse bloqueado.', atualizado_em = now()
           where pedido_id = $1 and status in ('A_PAGAR', 'ENVIADO')`,
          [pedido.id],
        );
      } else if (pedido?.id && situacao === 'LOJA_FAVORAVEL') {
        await tx.query(
          `update repasses set status = case when mp_payout_id is null then 'A_PAGAR' else 'ENVIADO' end,
               erro = null, tentar_depois = now(), atualizado_em = now()
           where pedido_id = $1 and status = 'BLOQUEADO'
             and not exists (select 1 from contestacoes_mp c where c.pedido_id = $1 and c.status in ('ABERTA','LOJA_DESFAVORAVEL'))
             and not exists (select 1 from rewards_estornos e where e.pedido_id = $1)
             and not exists (select 1 from estornos e where e.pedido_id = $1)`,
          [pedido.id],
        );
      } else if (pedido?.id && situacao === 'LOJA_DESFAVORAVEL') {
        await reverterRewards(tx, pedido.id, 'Contestação confirmada');
        await tx.query(
          `update repasses set status = 'CANCELADO', erro = 'Chargeback confirmado; repasse cancelado.', atualizado_em = now()
           where pedido_id = $1 and status in ('A_PAGAR','BLOQUEADO') and mp_payout_id is null`,
          [pedido.id],
        );
      }
    });
    registrados++;
  }
  return `${registrados} pagamento(s) do chargeback registrado(s); nenhum estorno automático adicional`;
}

/** Manda a notificação "Novo pedido" para os celulares do dono da loja. */
async function avisarLojaDoPedido(ctx: Contexto, pedidoId: string) {
  const [p] = await ctx.banco.query(
    'select p.numero, p.itens, p.subtotal_centavos, l.dono_id from pedidos p join lojas l on l.id = p.loja_id where p.id = $1',
    [pedidoId],
  );
  if (!p) return;
  const itens = (p.itens as { nome: string; quantidade: number; variacao: string | null }[])
    .map((i) => `${i.quantidade}× ${i.nome}${i.variacao ? ` (${i.variacao})` : ''}`)
    .join(', ');
  await avisarUsuario(
    ctx.banco,
    ctx.push,
    p.dono_id,
    { titulo: `Novo pedido nº ${p.numero}`, texto: `${itens} · ${formatarReais(p.subtotal_centavos)}`, dados: { tipo: 'NOVO_PEDIDO', pedidoId } },
    ctx.log,
  );
}

/** Para o alerta do app da loja: quantos pedidos pagos esperam ser aceitos e qual o mais novo. */
export async function pedidosNovos(banco: Banco, usuarioId: string) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return pedidosNovosDaLoja(banco, loja.id);
}

export async function pedidosNovosDaLoja(banco: Banco, lojaId: string) {
  const [r] = await banco.query(
    `select count(*)::int as quantidade, max(numero) as ultimo from pedidos where loja_id = $1 and status = 'PAGO' and not teste`,
    [lojaId],
  );
  return { quantidade: r.quantidade as number, ultimoNumero: (r.ultimo as number | null) ?? null };
}

// ---------------------------------------------------------------- Financeiro

export async function financeiroDaLoja(banco: Banco, usuarioId: string) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  const retidos = await banco.query(
    `select greatest(0,subtotal_centavos-coalesce(desconto_centavos,0)) as subtotal_centavos,
       taxa_entrega_centavos, comissao_bps, taxa_pagamento_online_bps, acrescimo_entregador_centavos, frete_provedor
     from pedidos where loja_id = $1 and not teste and status = any($2::text[])`,
    [loja.id, STATUS_COM_DINHEIRO_RETIDO],
  );
  const emGarantia = retidos.reduce(
    (s, p) =>
      s +
      calcularDivisao({
        subtotalCentavos: p.subtotal_centavos,
        taxaEntregaCentavos: p.taxa_entrega_centavos,
        freteParaLoja: p.frete_provedor === 'MELHOR_ENVIO',
        acrescimoEntregadorCentavos: p.acrescimo_entregador_centavos ?? 0,
        comissaoBps: p.comissao_bps,
        taxaPagamentoOnlineBps: p.taxa_pagamento_online_bps,
      }).lojaCentavos,
    0,
  );
  const repasses = await banco.query(
    `select r.*, to_char(r.previsto_para, 'YYYY-MM-DD') as previsto, p.numero,
       sum(r.valor_centavos) filter (where r.status='PAGO') over () as recebido,
       sum(r.valor_centavos) filter (where r.status in ('A_PAGAR','ENVIANDO','ENVIADO','BLOQUEADO','FALHOU')) over () as aguardando
     from repasses r join pedidos p on p.id = r.pedido_id
     where r.loja_id = $1 and not p.teste order by r.criado_em desc, r.id limit 100`,
    [loja.id],
  );
  return {
    plano: loja.plano,
    emGarantiaCentavos: emGarantia,
    pedidosEmGarantia: retidos.length,
    aReceberCentavos: Number(repasses[0]?.aguardando ?? 0),
    recebidoCentavos: Number(repasses[0]?.recebido ?? 0),
    repasses: repasses.map((r) => ({
      id: r.id,
      pedidoNumero: r.numero,
      confirmacao: r.status === 'PAGO' ? (r.mp_transacao_id ? 'PAYOUTS' : 'MANUAL') : null,
      transacaoPix: r.status === 'PAGO' ? r.mp_transacao_id ?? null : null,
      valorCentavos: r.valor_centavos,
      comissaoCentavos: r.comissao_centavos,
      taxaPagamentoOnlineCentavos: r.taxa_pagamento_online_centavos,
      status: r.status,
      previstoPara: r.previsto,
      pagoEm: r.pago_em instanceof Date ? r.pago_em.toISOString() : r.pago_em,
    })),
  };
}

export async function listarRepasses(banco: Banco, status = 'A_PAGAR') {
  const linhas = await banco.query(
    `select r.id, r.valor_centavos, r.comissao_centavos, r.taxa_pagamento_online_centavos, r.status, r.erro,
       to_char(r.previsto_para, 'YYYY-MM-DD') as previsto_para,
       p.numero, l.nome_fantasia, l.recebimento, l.documento
     from repasses r join pedidos p on p.id = r.pedido_id join lojas l on l.id = r.loja_id
     where r.status = $1 order by r.previsto_para, p.numero`,
    [status],
  );
  return linhas.map((r) => ({ ...r, recebimento: decifrarRecebimento(r.recebimento), documento: decifrar(r.documento) }));
}

export async function marcarRepassePago(banco: Banco, id: string, comprovante: unknown) {
  if (!ehUuid(id)) throw naoEncontrado('Repasse não encontrado.');
  exigir(typeof comprovante === 'string' && comprovante.trim().length >= 4 && comprovante.length <= 200, 'Informe o comprovante (ex.: ID do Pix).');
  const [r] = await banco.query(
    `update repasses x set status = 'PAGO', pago_em = now(), comprovante = $2
       where id = $1 and status = 'A_PAGAR' and mp_idempotencia_key is null
         and mp_payout_id is null and mp_transacao_id is null
         and not exists (select 1 from saques_loja_repasses slr where slr.repasse_id = x.id and slr.ativo)
         and ${REPASSE_LIBERADO} returning id`,
    [id, (comprovante as string).trim()],
  );
  if (!r) throw conflito('Repasse indisponível. Confira entrega, estornos, contestações, saques da loja e pagamentos anteriores.');
}

export async function estornosComFalha(banco: Banco) {
  return banco.query(`select e.*, p.numero from estornos e join pedidos p on p.id = e.pedido_id where e.status <> 'FEITO' order by e.criado_em`);
}

// ---------------------------------------------------------------- Só desenvolvimento

/**
 * SOMENTE DESENVOLVIMENTO: faz o papel do entregador (que ainda não tem app) para testar o fluxo
 * até a entrega e o repasse. Usa as mesmas regras do pedido de verdade, com o código do cliente.
 */
export async function avancarComoEntregadorDev(ctx: Contexto, pedidoId: string, codigo?: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const [p] = await ctx.banco.query('select * from pedidos where id = $1', [pedidoId]);
  if (!p) throw naoEncontrado('Pedido não encontrado.');
  if (statusFinal(p.status)) throw conflito('Pedido encerrado.');
  if (p.entregador_id) throw conflito('Este pedido está com um entregador de verdade.');
  const proximo: Record<string, StatusPedido> = {
    BUSCANDO_ENTREGADOR: 'ENTREGADOR_A_CAMINHO',
    ENTREGADOR_A_CAMINHO: 'ENTREGADOR_NA_LOJA',
    ENTREGADOR_NA_LOJA: 'EM_ROTA',
    EM_ROTA: 'ENTREGADOR_NO_DESTINO',
    ENTREGADOR_NO_DESTINO: 'ENTREGUE',
  };
  const para = proximo[p.status];
  if (!para) throw conflito('Este pedido ainda não está com entregador.');
  await mudar(ctx, { pedidoId }, para, 'ENTREGADOR', para === 'ENTREGUE' ? codigo : undefined);
  return { status: para };
}
