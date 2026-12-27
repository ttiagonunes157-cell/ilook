import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Banco, Linha } from '../banco';
import { conflito, ErroHttp, exigir } from '../erros';
import { Limitador } from '../limites';
import { ehUuid } from '../servicos/lojas';
import { auditar, beneficiosElegiveis, indicar, meusRewards } from '../servicos/rewards';

type Autenticar = (req: FastifyRequest) => Linha;

function inteiro(n: unknown, min: number, max: number, nome: string) {
  exigir(typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max, `${nome} deve ficar entre ${min} e ${max}.`);
  return n;
}

async function painel(banco: Banco, filtro: string) {
  const niveis = await banco.query('select * from rewards_niveis order by ordem');
  const lojas = await banco.query(`select l.id,l.nome_fantasia as nome,r.loja_id is not null as participante
    from lojas l left join rewards_lojas r on r.loja_id=l.id
    where not l.ficticia and l.situacao='APROVADA' and strpos(lower(l.nome_fantasia),lower($1))>0
    order by participante desc,l.nome_fantasia limit 100`, [filtro]);
  const cupons = await banco.query(`select c.id,c.codigo,c.tipo,c.valor,c.ativo,c.rewards_nivel,c.rewards_ativo,l.nome_fantasia as loja
    from cupons c join lojas l on l.id=c.loja_id join rewards_lojas r on r.loja_id=c.loja_id
    where not l.ficticia and l.situacao='APROVADA' and strpos(lower(l.nome_fantasia),lower($1))>0 order by c.criado_em desc limit 100`, [filtro]);
  const campanhas = await banco.query(`select c.*,l.nome_fantasia as loja,
    (select count(*)::int from rewards_movimentos m where m.campanha_id=c.id and tipo='CREDITO') as usos
    from rewards_campanhas c left join lojas l on l.id=c.loja_id order by c.inicia_em desc limit 100`);
  const movimentos = await banco.query(`select m.id,m.cliente_id,m.pedido_id,m.campanha_id,m.valor,m.tipo,m.origem,m.motivo,m.criado_em,m.chave,
      case when c.invalido then 'REVERTIDO' when c.expira_em<=now() then 'EXPIRADO'
        when c.bloqueado then 'EM_ANALISE' else m.status end as status
    from rewards_movimentos m left join rewards_creditos c on c.id=m.id order by m.criado_em desc,m.id desc limit 100`);
  const auditoria = await banco.query('select * from rewards_auditoria order by criado_em desc limit 100');
  const [resultados] = await banco.query(`select
    (select count(*)::int from rewards_contas) as contas,
    (select coalesce(sum(valor),0) from rewards_creditos where not invalido and not bloqueado
      and status='LIBERADO' and libera_em<=now() and expira_em>now()) as pontos,
    count(*)::int as usos, coalesce(sum(u.desconto_centavos),0) as descontos
    from usos_cupom u join pedidos p on p.id=u.pedido_id
    where u.rewards_nivel is not null and not p.teste and p.status='ENTREGUE' and p.pago_em is not null
      and p.mp_pagamento_id is not null and not exists(select 1 from estornos e where e.pedido_id=p.id)
      and not exists(select 1 from contestacoes_mp c where c.pedido_id=p.id and c.status='LOJA_DESFAVORAVEL')
      and not exists(select 1 from rewards_estornos e where e.pedido_id=p.id)
      and not exists(select 1 from solicitacoes_pos_venda s where s.pedido_id=p.id and s.tipo='DEVOLUCAO' and s.status='CONCLUIDA')`);
  return { niveis, lojas, cupons, campanhas, movimentos, auditoria, resultados };
}

async function administrar(tx: Banco, recurso: string, corpo: Linha) {
  if (recurso === 'lojas') {
    exigir(ehUuid(corpo.lojaId) && typeof corpo.ativa === 'boolean', 'Informe uma loja e a participação.');
    const [l] = await tx.query(`select id from lojas where id=$1 and not ficticia and situacao='APROVADA'`, [corpo.lojaId]);
    exigir(l, 'Use uma loja aprovada.');
    if (corpo.ativa) await tx.query('insert into rewards_lojas (loja_id) values ($1) on conflict do nothing', [l.id]);
    else await tx.query('delete from rewards_lojas where loja_id=$1', [l.id]);
    return { lojaId: l.id, ativa: corpo.ativa };
  }
  if (recurso === 'niveis') {
    const ordem = inteiro(corpo.ordem, 1, 4, 'Nível');
    const minimo = inteiro(corpo.minimo, 0, 100000000, 'Pontuação mínima');
    const bps = inteiro(corpo.multiplicadorBps, 10000, 100000, 'Multiplicador em pontos-base');
    const todos = await tx.query('select * from rewards_niveis order by ordem for update');
    todos[ordem-1].minimo = minimo;
    exigir(todos[0].minimo === 0 && todos.every((n,i) => !i || n.minimo > todos[i-1].minimo), 'Bronze começa em zero. Os níveis seguintes devem estar em ordem crescente.');
    const [r] = await tx.query('update rewards_niveis set minimo=$1,multiplicador_bps=$2 where ordem=$3 returning *', [minimo, bps, ordem]);
    return r;
  }
  if (recurso === 'beneficios') {
    exigir(ehUuid(corpo.cupomId) && typeof corpo.ativo === 'boolean', 'Benefício inválido.');
    const nivel = inteiro(corpo.nivel, 1, 4, 'Nível mínimo');
    const [r] = await tx.query(`update cupons set rewards_nivel=$2,rewards_ativo=$3
      where id=$1 and loja_id in (select r.loja_id from rewards_lojas r join lojas l on l.id=r.loja_id
        where l.situacao='APROVADA' and not l.ficticia) and (rewards_nivel is not null or $3)
      returning id,rewards_nivel,rewards_ativo`, [corpo.cupomId, nivel, corpo.ativo]);
    if (!r) throw conflito('Escolha um cupom da loja participante.');
    return r;
  }
  exigir(recurso === 'campanhas', 'Configuração inválida.');
  if (corpo.id != null) {
    exigir(ehUuid(corpo.id) && typeof corpo.ativa === 'boolean', 'Campanha inválida.');
    const [r] = await tx.query('update rewards_campanhas set ativa=$2 where id=$1 returning id,ativa', [corpo.id, corpo.ativa]);
    exigir(r, 'Campanha não encontrada.');
    return r;
  }
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
  exigir(nome.length >= 3 && nome.length <= 72, 'Nome da campanha deve ter de 3 a 72 caracteres.');
  exigir(['COMPRA','PRIMEIRA','INDICACAO','PROMOCAO','PARCEIRA','META'].includes(corpo.tipo), 'Tipo de campanha inválido.');
  const pontos = inteiro(corpo.pontos, 1, 1000000, 'Pontos');
  const minimo = inteiro(corpo.minimoCentavos, 0, 100000000, 'Mínimo em centavos');
  const meta = corpo.tipo === 'META' ? inteiro(corpo.meta, 1, 10000, 'Meta de compras') : 1;
  const limite = ['META','PRIMEIRA'].includes(corpo.tipo) ? 1 : inteiro(corpo.limiteCliente, 1, 10000, 'Limite por cliente');
  const total = inteiro(corpo.limiteTotal, 1, 10000000, 'Limite total');
  const prazo = inteiro(corpo.diasLiberacao, 0, 365, 'Dias para liberar');
  const validade = inteiro(corpo.diasValidade, 1, 3650, 'Dias de validade');
  const duracao = inteiro(corpo.diasDuracao, 1, 3650, 'Dias de campanha');
  if (corpo.lojaId != null) {
    exigir(ehUuid(corpo.lojaId), 'Loja inválida.');
    const [parceira] = await tx.query(`select r.loja_id from rewards_lojas r join lojas l on l.id=r.loja_id
      where r.loja_id=$1 and not l.ficticia and l.situacao='APROVADA'`, [corpo.lojaId]);
    exigir(parceira, 'A loja deve participar do programa.');
  }
  // Um PUT repetido após perda de conexão não pode gerar duas regras acumuláveis.
  // A trava por nome cobre também duas requisições recebidas simultaneamente.
  const parametros = [nome, corpo.tipo, pontos, minimo, meta, limite, total, prazo, validade, duracao, corpo.lojaId ?? null];
  await tx.query('select pg_advisory_xact_lock(21021,hashtext(lower($1)))', [nome]);
  const [existente] = await tx.query(`select * from rewards_campanhas where ativa and termina_em>now()
    and lower(nome)=lower($1) and tipo=$2 and pontos=$3 and minimo_centavos=$4 and meta=$5
    and limite_cliente=$6 and limite_total=$7 and dias_liberacao=$8 and dias_validade=$9
    and termina_em=inicia_em+$10::int*interval '1 day' and loja_id is not distinct from $11::uuid
    order by inicia_em desc limit 1`, parametros);
  if (existente) return existente;
  const [r] = await tx.query(`insert into rewards_campanhas(nome,tipo,pontos,minimo_centavos,meta,limite_cliente,limite_total,
      dias_liberacao,dias_validade,termina_em,loja_id)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+$10::int*interval '1 day',$11) returning *`,
    parametros);
  return r;
}

export function registrarRewards(app: FastifyInstance, banco: Banco, logado: Autenticar, admin: Autenticar) {
  const leituras = new Limitador(60, 60000);
  const convites = new Limitador(5, 15 * 60000);
  const edicoes = new Limitador(60, 60000);
  function limitar(regra: Limitador, id: string) {
    if (!regra.tentar(id)) throw new ErroHttp(429, 'Muitas tentativas. Aguarde antes de tentar novamente.');
  }
  app.get('/rewards', async req => {
    const u = logado(req);
    limitar(leituras, u.id);
    return meusRewards(banco, u.id);
  });
  app.get<{ Params: { lojaId: string } }>('/rewards/beneficios/:lojaId', async req => {
    const u = logado(req);
    limitar(leituras, u.id);
    exigir(ehUuid(req.params.lojaId), 'Loja inválida.');
    return beneficiosElegiveis(banco, u.id, req.params.lojaId);
  });
  app.post<{ Body: { codigo?: string } }>('/rewards/indicacao', async req => {
    const u = logado(req);
    limitar(convites, u.id);
    return indicar(banco, u.id, req.body?.codigo);
  });
  app.get<{ Querystring: { loja?: string } }>('/admin/rewards', async req => {
    limitar(leituras, admin(req).id);
    const filtro = req.query.loja ?? '';
    exigir(typeof filtro === 'string' && filtro.length <= 80, 'Filtro de loja inválido.');
    return painel(banco, filtro);
  });
  app.put<{ Params: { recurso: string }; Body: Linha }>('/admin/rewards/:recurso', async req => {
    const u = admin(req);
    limitar(edicoes, u.id);
    exigir(req.body && typeof req.body === 'object' && !Array.isArray(req.body), 'Informe a configuração.');
    return banco.transacao(async tx => {
      const dados = await administrar(tx, req.params.recurso, req.body);
      await auditar(tx, u.id, req.params.recurso, dados);
      return dados;
    });
  });
}
