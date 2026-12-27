import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Banco, Linha } from '../banco';
import { avisarUsuario } from '../avisos/push';
import { cifrar, decifrar } from '../cofre';
import { conflito, ErroHttp, exigir, naoEncontrado, proibido } from '../erros';
import { Limitador } from '../limites';
import { iguaisSemVazarTempo } from '../seguranca';
import { validarAgenda } from './horarios';
import { ehUuid, lojaDoUsuario } from './lojas';
import type { Contexto } from './pedidos';

type Opcao = { variacao: string | null; tamanho: string; cor: string };
type Regras = {
  ativa: boolean; automatica: boolean; reagendar: boolean; duracao: number; capacidade: number;
  agenda: Record<string, { fechado?: boolean; abre: string; fecha: string }>;
};
type Ator = 'LOJA' | 'CLIENTE' | 'SISTEMA';
type Resultado = { r: Linha; donoId: string; evento?: string; falha?: ErroHttp };
const minuto = 60_000;
const antesDaVisita = ['AGUARDANDO', 'CONFIRMADA', 'PRONTA'];
const comCodigo = ['CONFIRMADA', 'PRONTA'];
const dias = ['dom','seg','ter','qua','qui','sex','sab'];
const iso = (d: Date | string) => new Date(d).toISOString();
const data = (d: Date | string) => new Date(d).getTime();
const novoCodigo = () => cifrar(String(randomInt(0, 100_000_000)).padStart(8, '0'));
const endereco = (e: Linha) => [e.logradouro,e.numero,e.complemento,e.bairro,e.cidade,e.uf,e.cep].filter(Boolean).join(', ');
const padrao: Regras = {
  ativa: false, automatica: false, reagendar: true, duracao: 30, capacidade: 1,
  agenda: Object.fromEntries(dias.map(d => [d, { fechado: true, abre: '09:00', fecha: '18:00' }])),
};

function lerRegras(c: Linha): Regras {
  exigir(c && ['ativa','automatica','reagendar'].every(k => typeof c[k] === 'boolean'), 'Confira as preferências da agenda.');
  exigir(Number.isInteger(c.duracao) && c.duracao >= 15 && c.duracao <= 120, 'Use uma duração entre 15 e 120 minutos.');
  exigir(Number.isInteger(c.capacidade) && c.capacidade >= 1 && c.capacidade <= 30, 'Escolha de 1 a 30 vagas por horário.');
  exigir(dias.every(d => {
    const h = c.agenda?.[d];
    return h?.fechado === true || (typeof h?.abre === 'string' && typeof h?.fecha === 'string');
  }) && validarAgenda(c.agenda), 'Informe os horários da semana no formato 09:00.');
  const agenda: Regras['agenda'] = {};
  for (const dia of dias) {
    const h = c.agenda[dia];
    if (h.fechado === true) agenda[dia] = padrao.agenda[dia];
    else {
      const minutos = (s: string) => Number(s.slice(0,2)) * 60 + Number(s.slice(3));
      exigir(typeof h.abre === 'string' && typeof h.fecha === 'string' && minutos(h.fecha)-minutos(h.abre) >= c.duracao,
        'Cada dia aberto precisa comportar pelo menos um atendimento, sem atravessar a meia-noite.');
      agenda[dia] = { fechado: false, abre:h.abre, fecha:h.fecha };
    }
  }
  exigir(!c.ativa || dias.some(d => !agenda[d].fechado), 'Abra ao menos um dia da semana.');
  return { ativa:c.ativa, automatica:c.automatica, reagendar:c.reagendar, duracao:c.duracao, capacidade:c.capacidade, agenda };
}

// Uma única opção sem variações pode usar estoque total. Para várias opções,
// cada tamanho/cor precisa corresponder a uma chave real de estoque do checkout.
function variantes(p: Linha): (string | null)[] {
  if (!p.estoque_controlado) return [];
  if (!p.variacoes.length) return Number.isInteger(p.estoque) ? [null] : [];
  return p.variacoes.filter((v: string) => Object.hasOwn(p.estoque_variacoes ?? {},v) && Number.isInteger(p.estoque_variacoes[v]));
}
function opcoesAtuais(p: Linha): Opcao[] {
  const validas = variantes(p);
  return (p.opcoes ?? []).filter((o: Opcao) => validas.includes(o.variacao));
}
function quantidade(p: Linha, v: string | null): number {
  return v === null ? p.estoque : p.estoque_variacoes[v];
}

async function regrasDaLoja(b: Banco, id: string): Promise<Regras> {
  const [a] = await b.query('select regras from reservas_agendas where loja_id=$1', [id]);
  return a?.regras ?? padrao;
}
async function configurar(b: Banco, lojaId: string, c: Linha) {
  await b.transacao(async tx => {
    await tx.query('select id from lojas where id=$1 for no key update', [lojaId]);
    if (c?.produtoId !== undefined) {
      exigir(ehUuid(c.produtoId) && Array.isArray(c.opcoes) && c.opcoes.length <= 30, 'Confira o produto e suas opções.');
      const [p] = await tx.query('select * from produtos where id=$1 and loja_id=$2 for update', [c.produtoId,lojaId]);
      if (!p) throw naoEncontrado();
      const validas = variantes(p);
      const opcoes: Opcao[] = [];
      for (const o of c.opcoes) {
        exigir(validas.includes(o?.variacao) && !opcoes.some(i => i.variacao === o.variacao), 'Defina estoque por opção e selecione cada opção somente uma vez.');
        exigir([o.tamanho,o.cor].every(v => typeof v === 'string' && v.trim().length > 0 && v.length <= 32), 'Informe tamanho e cor com até 32 caracteres.');
        const tamanho = o.tamanho.trim(), cor = o.cor.trim();
        exigir(!opcoes.some(i => i.tamanho.toLowerCase() === tamanho.toLowerCase() && i.cor.toLowerCase() === cor.toLowerCase()), 'Tamanho e cor repetidos.');
        opcoes.push({ variacao:o.variacao, tamanho, cor });
      }
      await tx.query(`insert into reservas_produtos (produto_id,opcoes) values ($1,$2)
        on conflict (produto_id) do update set opcoes=excluded.opcoes`,[p.id,JSON.stringify(opcoes)]);
    } else {
      const regras = lerRegras(c);
      await tx.query(`insert into reservas_agendas (loja_id,regras) values ($1,$2)
        on conflict (loja_id) do update set regras=excluded.regras`,[lojaId,JSON.stringify(regras)]);
    }
  });
  return { salvo:true };
}

// Calcula em hora civil de Brasília e converte cada início em instante UTC no
// PostgreSQL. As reservas antigas continuam ocupando vagas após trocar a grade.
async function horarios(b: Banco, lojaId: string, regras: Regras, ignorar?: string): Promise<string[]> {
  const janelas = dias.map(d => regras.agenda[d]);
  const horas = await b.query(`with dias as (
      select (now() at time zone 'America/Sao_Paulo')::date + n dia from generate_series(0,6) n
    ), agenda as (
      select dia, $1::jsonb -> (extract(dow from dia)::integer) janela from dias
    ), slots as (
      select t at time zone 'America/Sao_Paulo' inicio from agenda
      cross join lateral generate_series(
        dia + (janela->>'abre')::time, dia + (janela->>'fecha')::time - $2 * interval '1 minute',
        $2 * interval '1 minute') t where not (janela->>'fechado')::boolean
    )
    select s.inicio from slots s where s.inicio > statement_timestamp() + interval '5 minutes'
      and (select count(*) from reservas r where r.loja_id=$3 and r.ativa and r.id is distinct from $4::uuid
        and r.inicio < s.inicio + $2 * interval '1 minute' and r.fim > s.inicio) < $5
    order by s.inicio`,[JSON.stringify(janelas), regras.duracao, lojaId, ignorar ?? null, regras.capacidade]);
  return horas.map(h => iso(h.inicio));
}

async function ficha(b: Banco, id: string, travar = false) {
  if (!ehUuid(id)) throw naoEncontrado();
  const [p] = await b.query(`select p.*,rp.opcoes,l.nome_fantasia,l.endereco,l.dono_id
    from produtos p join lojas l on l.id=p.loja_id join reservas_produtos rp on rp.produto_id=p.id
    where p.id=$1 and not l.ficticia and l.situacao='APROVADA' and l.ativada_em is not null and l.assinatura_status='ATIVA'
    ${travar ? 'for update of p' : ''}`, [id]);
  return p;
}
async function disponibilidades(b: Banco, id: string, resumo: boolean, reservaId?: string, cliente?: string) {
  const p = await ficha(b,id);
  if (!p) return { elegivel:false };
  const regras = await regrasDaLoja(b,p.loja_id);
  if (!regras.ativa) return { elegivel:false };
  let opcoes = opcoesAtuais(p).filter(o => p.disponivel && quantidade(p,o.variacao) > 0);
  if (reservaId) {
    if (!ehUuid(reservaId)) throw naoEncontrado();
    const [r] = await b.query(`select variacao,tamanho,cor from reservas where id=$1 and cliente_id=$2 and produto_id=$3
      and ativa and estado<>'PRESENTE' and inicio>now() and tentativas<5`,[reservaId,cliente,id]);
    if (!r || !regras.reagendar || !opcaoMantida(p,r)) throw conflito('Esta reserva não permite reagendamento.');
    opcoes = [{ variacao:r.variacao, tamanho:r.tamanho, cor:r.cor }];
  }
  if (!opcoes.length || resumo) return { elegivel:!!opcoes.length };
  return { elegivel:true, produto:p.nome, loja:p.nome_fantasia, endereco:endereco(p.endereco), opcoes,
    horarios:await horarios(b,p.loja_id,regras,reservaId), duracao:regras.duracao, automatica:regras.automatica };
}

// A própria retenção pode ter zerado a peça. Uma pausa manual ou a remoção
// da opção pelo lojista, por outro lado, impede prolongar a retenção.
function opcaoMantida(p: Linha | undefined, r: Linha) {
  return !!p && (p.disponivel || p.pausado_por_estoque) &&
    opcoesAtuais(p).some(o => o.variacao === r.variacao && o.tamanho === r.tamanho && o.cor === r.cor);
}

async function moverEstoque(tx: Banco, p: Linha, v: string | null, delta: 1 | -1) {
  if (!variantes(p).includes(v) || quantidade(p,v) + delta < 0) throw conflito('Esta opção não tem mais estoque.');
  const mapa = { ...p.estoque_variacoes };
  let total = p.estoque;
  if (v === null) total += delta;
  else mapa[v] += delta;
  const zerou = v === null ? total === 0 : Object.values(mapa).every(n => Number(n) === 0);
  await tx.query(`update produtos set estoque=$2, estoque_variacoes=$3, pausado_por_estoque=$4,
    disponivel=case when $4 then false when pausado_por_estoque then true else disponivel end,
    atualizado_em=now() where id=$1`,[p.id,total,JSON.stringify(mapa),zerou]);
}

async function historico(tx: Banco, r: Linha, ator: Ator, evento: string) {
  await tx.query(`insert into reservas_historico(reserva_id,versao,ator,evento,estado,inicio,fim)
    values ($1,$2,$3,$4,$5,$6,$7)`,[r.id,r.versao,ator,evento,r.estado,r.inicio,r.fim]);
}
async function alterar(tx: Banco, r: Linha, ator: Ator, evento: string, estado: string, novaData?: {inicio:string; fim:string}) {
  const codigo = comCodigo.includes(estado) ? (novaData ? novoCodigo() : r.codigo_cifrado ?? novoCodigo()) : null;
  const [atual] = await tx.query(`update reservas set estado=$2,inicio=$3,fim=$4,codigo_cifrado=$5,
      versao=versao+1, tentativas=case when $5 is distinct from codigo_cifrado then 0 else tentativas end
    where id=$1 and ativa returning *`,[r.id,estado,novaData?.inicio ?? r.inicio,novaData?.fim ?? r.fim,codigo]);
  if (!atual) throw conflito('Esta reserva já foi encerrada.');
  if (!atual.ativa && estado !== 'COMPRA_REALIZADA') {
    const [p] = await tx.query('select * from produtos where id=$1 for update',[r.produto_id]);
    await moverEstoque(tx,p,r.variacao,1);
  }
  await historico(tx,atual,ator,evento);
  return atual;
}

async function validarHorario(tx: Banco, loja: string, regras: Regras, inicio: unknown, id?: string) {
  if (!regras.ativa || typeof inicio !== 'string' || !(await horarios(tx,loja,regras,id)).includes(inicio)) {
    throw conflito('Horário indisponível. Atualize a agenda e escolha outro horário.');
  }
  return { inicio, fim:iso(new Date(data(inicio) + regras.duracao * minuto)) };
}
async function criar(tx: Banco, cliente: string, c: Linha): Promise<Resultado> {
  exigir(ehUuid(c?.produtoId) && typeof c.chave === 'string' && /^[\w-]{16,80}$/.test(c.chave), 'Identificação da solicitação inválida.');
  // Serializa as cotas do cliente e da loja sem conflitar com o KEY SHARE
  // das chaves estrangeiras quando o checkout já detém a trava do produto.
  const [u] = await tx.query('select id from usuarios where id=$1 and excluido_em is null for no key update',[cliente]);
  if (!u) throw proibido();
  const [repetida] = await tx.query('select * from reservas where cliente_id=$1 and chave=$2',[cliente,c.chave]);
  if (repetida) {
    if (repetida.produto_id !== c.produtoId || repetida.variacao !== c.variacao || repetida.tamanho !== c.tamanho ||
      repetida.cor !== c.cor || iso(repetida.inicio) !== c.inicio) throw conflito('Solicitação já utilizada. Consulte Minhas reservas.');
    return { r:repetida, donoId:'' };
  }
  const [loja] = await tx.query('select l.id from lojas l join produtos p on p.loja_id=l.id where p.id=$1 for no key update of l',[c.produtoId]);
  if (!loja) throw naoEncontrado();
  const p = await ficha(tx,c.produtoId,true);
  if (!p?.disponivel || p.dono_id === cliente) throw conflito('Produto indisponível para reserva.');
  const o = opcoesAtuais(p).find(i => i.variacao === c.variacao && i.tamanho === c.tamanho && i.cor === c.cor);
  exigir(o, 'Escolha uma opção válida de tamanho e cor.');
  const abertas = await tx.query('select produto_id from reservas where cliente_id=$1 and ativa',[cliente]);
  if (abertas.length >= 3 || abertas.some(i => i.produto_id === p.id)) throw conflito('Você pode manter até três reservas, uma por produto.');
  const regras = await regrasDaLoja(tx,loja.id);
  const {inicio,fim} = await validarHorario(tx,loja.id,regras,c.inicio);
  await moverEstoque(tx,p,o.variacao,-1);
  const [r] = await tx.query(`insert into reservas(loja_id,cliente_id,produto_id,produto_nome,variacao,tamanho,cor,inicio,fim,estado,codigo_cifrado,chave)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
    [loja.id,cliente,p.id,p.nome,o.variacao,o.tamanho,o.cor,inicio,fim,regras.automatica ? 'CONFIRMADA' : 'AGUARDANDO',regras.automatica ? novoCodigo() : null,c.chave]);
  await historico(tx,r,'CLIENTE','SOLICITAR');
  return { r, donoId:p.dono_id, evento:regras.automatica ? 'APROVAR' : 'SOLICITAR' };
}

const mensagens: Record<string,string> = {
  SOLICITAR:'Nova solicitação de reserva', APROVAR:'Reserva confirmada', PRONTA:'Peça pronta para experimentar',
  RECUSAR:'Reserva recusada', CANCELAR:'Reserva cancelada', REAGENDAR:'Reserva reagendada',
  PRESENTE:'Presença confirmada', COMPRAR:'Compra registrada pela loja', SEM_COMPRA:'Visita finalizada sem compra',
  EXPIRADA:'Reserva expirada', NAO_COMPARECEU:'Não comparecimento', LEMBRETE:'Visita em até uma hora', VENCIMENTO:'Reserva perto do vencimento',
};
const instante = new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
async function avisar(ctx: Contexto, {r,donoId,evento}: Resultado) {
  if (!evento) return;
  const dados = { tipo:'RESERVA', reservaId:r.id, evento };
  const titulo = mensagens[evento];
  const texto = `${r.produto_nome} · ${instante.format(new Date(r.inicio))} (Brasília).${r.estado === 'AGUARDANDO' ? ' Aguarda aprovação da loja.' : ''}`;
  const chave = `reserva:${r.id}:${r.versao}:${evento}`;
  await Promise.all([[r.cliente_id,'/reservas'],[donoId,'/lojista/reservas']].map(([id,destino]) =>
    avisarUsuario(ctx.banco,ctx.push,id,{ titulo,texto,dados:{...dados,destino} },ctx.log,chave)));
}

async function concluir(ctx: Contexto, resultado: Resultado) {
  await avisar(ctx,resultado);
  if (resultado.falha) throw resultado.falha;
  return { id:resultado.r.id, estado:resultado.r.estado };
}

function vencida(r: Linha) {
  if (r.estado === 'AGUARDANDO' && data(r.inicio) <= Date.now()) return 'EXPIRADA';
  if (comCodigo.includes(r.estado) && data(r.fim) <= Date.now()) return 'NAO_COMPARECEU';
  return null;
}
async function acao(tx: Banco, id: string, usuarioId: string, ator: 'CLIENTE' | 'LOJA', c: Linha): Promise<Resultado> {
  if (!ehUuid(id)) throw naoEncontrado();
  const [loja] = await tx.query(`select l.id,l.dono_id from lojas l join reservas r on r.loja_id=l.id
    where r.id=$1 and ${ator === 'LOJA' ? 'l.dono_id' : 'r.cliente_id'}=$2 for no key update of l`,[id,usuarioId]);
  if (!loja) throw naoEncontrado();
  const [r] = await tx.query('select * from reservas where id=$1 for update',[id]);
  const donoId = loja.dono_id;
  if (!r.ativa || c?.versao !== r.versao) throw conflito('A reserva mudou. Atualize e confira a situação antes de continuar.');
  const expirou = vencida(r);
  if (expirou) return { r:await alterar(tx,r,'SISTEMA',expirou,expirou), donoId, evento:expirou, falha:conflito('Prazo da reserva encerrado.') };
  const evento = c.acao;
  const mudar = async (estado: string, novaData?: {inicio:string;fim:string}) =>
    ({ r:await alterar(tx,r,ator,evento,estado,novaData), donoId, evento });

  if (evento === 'CANCELAR' && antesDaVisita.includes(r.estado)) return mudar('CANCELADA');
  if (ator === 'CLIENTE') {
    if (evento !== 'REAGENDAR') throw proibido();
    const regras = await regrasDaLoja(tx,loja.id);
    if (!regras.reagendar || r.tentativas >= 5 || !antesDaVisita.includes(r.estado) || data(r.inicio) <= Date.now() ||
        iso(r.inicio) === c.inicio || !opcaoMantida(await ficha(tx,r.produto_id,true), r)) {
      throw conflito('Não é possível reagendar para esse horário.');
    }
    const novas = await validarHorario(tx,loja.id,regras,c.inicio,r.id);
    return mudar(regras.automatica ? 'CONFIRMADA' : 'AGUARDANDO',novas);
  }
  if (r.estado === 'AGUARDANDO' && evento === 'RECUSAR') return mudar('CANCELADA');
  if (r.estado === 'AGUARDANDO' && evento === 'APROVAR') return mudar('CONFIRMADA');
  if (r.estado === 'CONFIRMADA' && evento === 'PRONTA') return mudar('PRONTA');
  if (comCodigo.includes(r.estado) && evento === 'PRESENTE') {
    if (Date.now() < data(r.inicio) - 15*minuto) throw conflito('Valide a partir de 15 minutos antes da visita.');
    if (r.tentativas >= 5) throw new ErroHttp(429,'Limite de tentativas atingido. Cancele e solicite outra reserva.');
    // O leitor envia o texto original. O servidor confere novamente a referência
    // para que um QR pertencente a outra reserva nunca confirme esta visita.
    const prefixo = `ilook:reserva:${r.id}:`;
    const codigo = c.qr !== undefined
      ? (typeof c.qr === 'string' && c.qr.startsWith(prefixo) ? c.qr.slice(prefixo.length) : '')
      : (typeof c.codigo === 'string' ? c.codigo : '');
    const esperado = String(decifrar(r.codigo_cifrado));
    if (!/^\d{8}$/.test(codigo) || !iguaisSemVazarTempo(esperado,codigo)) {
      // Retorna o erro depois do commit para não desfazer a contagem.
      await tx.query('update reservas set tentativas=tentativas+1 where id=$1',[id]);
      return { r,donoId,falha:proibido('Código inválido. Confira com o cliente.') };
    }
    return mudar('PRESENTE');
  }
  if (r.estado === 'PRESENTE' && evento === 'COMPRAR') return mudar('COMPRA_REALIZADA');
  if (r.estado === 'PRESENTE' && evento === 'SEM_COMPRA') return mudar('SEM_COMPRA');
  throw conflito('Essa ação não está disponível na situação atual.');
}

async function listar(b: Banco, id: string, loja: boolean, pagina: number, agendaHabilitada: boolean) {
  const linhas = await b.query(`select r.*,l.nome_fantasia,l.endereco,a.regras,
      (not l.ficticia and l.situacao='APROVADA' and l.ativada_em is not null and l.assinatura_status='ATIVA'
        and (p.disponivel or p.pausado_por_estoque)
        and rp.opcoes @> jsonb_build_array(jsonb_build_object('variacao',r.variacao,'tamanho',r.tamanho,'cor',r.cor))) as opcao_ativa,
      (select json_agg(json_build_object('evento',h.evento,'estado',h.estado,'ator',h.ator,'inicio',h.inicio,'em',h.criado_em)
       order by h.versao) from reservas_historico h where h.reserva_id=r.id) as historico
    from reservas r join lojas l on l.id=r.loja_id left join reservas_agendas a on a.loja_id=r.loja_id
    left join produtos p on p.id=r.produto_id left join reservas_produtos rp on rp.produto_id=p.id
    where ${loja ? 'l.dono_id' : 'r.cliente_id'}=$1
    order by r.ativa desc,case when r.ativa then r.inicio end,r.criado_em desc,r.id limit 31 offset $2`,[id,pagina*30]);
  return { mais:linhas.length > 30, itens:linhas.slice(0,30).map(r => ({
    id:r.id, versao:r.versao, estado:r.estado, produto:r.produto_nome, produtoId:r.produto_id, loja:r.nome_fantasia, endereco:endereco(r.endereco),
    tamanho:r.tamanho, cor:r.cor, variacao:r.variacao, inicio:iso(r.inicio), fim:iso(r.fim), historico:r.historico,
    cancelar:antesDaVisita.includes(r.estado) && !vencida(r),
    reagendar:!!(agendaHabilitada && r.opcao_ativa && r.tentativas<5 && r.regras?.ativa && r.regras?.reagendar && antesDaVisita.includes(r.estado) && data(r.inicio)>Date.now()),
    ...(!loja && r.codigo_cifrado && !vencida(r) ? { codigo:decifrar(r.codigo_cifrado) } : {}),
  })) };
}

// Nunca devolve uma peça já entregue ao provador antes da decisão da loja.
export async function rotinaReservas(ctx: Contexto) {
  const vencidas = await ctx.banco.query(`select id from reservas where ativa and
    ((estado='AGUARDANDO' and inicio<=now()) or (estado in ('CONFIRMADA','PRONTA') and fim<=now())) order by fim limit 100`);
  for (const {id} of vencidas) {
    const resultado = await ctx.banco.transacao(async tx => {
      const [r] = await tx.query('select r.*,l.dono_id from reservas r join lojas l on l.id=r.loja_id where r.id=$1 for update of r',[id]);
      const evento = r && vencida(r);
      if (!evento) return;
      return { r:await alterar(tx,r,'SISTEMA',evento,evento), donoId:r.dono_id, evento };
    });
    if (resultado) await avisar(ctx,resultado);
  }
  const alertas = await ctx.banco.query(`with pendentes as (
    select r.id,r.versao,r.inicio,r.produto_nome,r.cliente_id,r.estado,l.dono_id,
      case when r.fim<=now()+interval '10 minutes' then 'VENCIMENTO' else 'LEMBRETE' end evento
    from reservas r join lojas l on l.id=r.loja_id where r.ativa and r.estado in ('CONFIRMADA','PRONTA')
      and ((r.inicio>now() and r.inicio<=now()+interval '1 hour') or (r.fim>now() and r.fim<=now()+interval '10 minutes'))
    ) select * from pendentes p where not exists
      (select 1 from notificacoes_app n where n.usuario_id=p.cliente_id and n.chave='reserva:'||p.id||':'||p.versao||':'||p.evento)
     order by p.inicio limit 100`);
  for (const r of alertas) await avisar(ctx,{ r, donoId:r.dono_id, evento:r.evento });
}

export async function excluirReservas(tx: Banco, usuarioId: string) {
  const ativas = await tx.query(`select r.* from reservas r join lojas l on r.loja_id=l.id
    where r.ativa and (r.cliente_id=$1 or l.dono_id=$1) order by r.produto_id,r.id for update of r`,[usuarioId]);
  if (ativas.some(r => r.estado === 'PRESENTE')) throw conflito('Conclua a visita em andamento na loja antes de excluir a conta.');
  for (const r of ativas) await alterar(tx,r,'SISTEMA','CANCELAR','CANCELADA');
  await tx.query('delete from reservas_agendas where loja_id in (select id from lojas where dono_id=$1)',[usuarioId]);
}

export function registrarReservas(app: FastifyInstance, ctx: Contexto, logado: (req: FastifyRequest) => Linha) {
  const b = ctx.banco;
  type Id = { Params: { id:string } };
  const limite = new Limitador(30,15*minuto);
  const limitar = (req: FastifyRequest) => {
    const id = logado(req).id;
    if (!limite.tentar(id)) throw new ErroHttp(429,'Muitas solicitações. Aguarde alguns minutos.');
    return id;
  };
  // A pausa impede novos horários. Visitas em andamento precisam continuar
  // acessíveis, inclusive PRESENTE, que não pode expirar com o cliente na loja.
  const exigirAgenda = () => {
    if (!ctx.config.recursos.reservas) throw naoEncontrado('Novas reservas estão desativadas.');
  };
  app.get('/reservas/pendencias',async req => {
    const id = logado(req).id;
    const [estado] = await b.query(`select
      exists(select 1 from reservas where cliente_id=$1 and ativa) as cliente,
      exists(select 1 from lojas l join reservas r on r.loja_id=l.id where l.dono_id=$1 and r.ativa) as loja`,[id]);
    return estado;
  });
  app.get<Id & { Querystring:{reservaId?:string;resumo?:string} }>('/produtos/:id/reservas',async req => {
    exigirAgenda();
    return disponibilidades(b,req.params.id,req.query.resumo === '1',req.query.reservaId,req.query.reservaId ? logado(req).id : undefined);
  });
  app.get('/minha-loja/reservas/config',async req => {
    exigirAgenda();
    const loja = await lojaDoUsuario(b, logado(req).id);
    const produtos = await b.query(`select p.id,p.nome,p.estoque_controlado,p.estoque,p.variacoes,p.estoque_variacoes,r.opcoes
      from produtos p left join reservas_produtos r on r.produto_id=p.id where p.loja_id=$1 order by p.nome,p.id`,[loja.id]);
    return { regras:await regrasDaLoja(b,loja.id), produtos:produtos.map(p => ({
      id:p.id, nome:p.nome, variantes:variantes(p), opcoes:opcoesAtuais(p),
    })) };
  });
  app.put<{Body:Linha}>('/minha-loja/reservas/config',async req => {
    exigirAgenda();
    const loja = await lojaDoUsuario(b,logado(req).id);
    return configurar(b,loja.id,req.body);
  });
  app.post<{Body:Linha}>('/reservas',async req => {
    exigirAgenda();
    const cliente = limitar(req);
    return concluir(ctx,await b.transacao(tx => criar(tx,cliente,req.body)));
  });
  for (const loja of [false,true]) {
    const caminho = loja ? '/minha-loja/reservas' : '/reservas';
    app.get<{Querystring:{pagina?:string}}>(caminho,async req => {
      const id = logado(req).id;
      if (loja) await lojaDoUsuario(b,id);
      const pagina = Number(req.query.pagina ?? 0);
      exigir(Number.isInteger(pagina) && pagina>=0 && pagina<=10000,'Página inválida.');
      return listar(b,id,loja,pagina,ctx.config.recursos.reservas);
    });
    app.post<Id & {Body:Linha}>(caminho+'/:id/acao',async req => {
      const id = req.params.id, dono = logado(req).id;
      if (!loja && req.body?.acao === 'REAGENDAR') {
        exigirAgenda();
        limitar(req);
      }
      return concluir(ctx,await b.transacao(tx => acao(tx,id,dono,loja ? 'LOJA' : 'CLIENTE',req.body)));
    });
  }
}
