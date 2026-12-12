import { coordenadaValida, distanciaMetros } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { conflito, exigir, pedidoInvalido } from '../erros';
import { municipioPorCodigo } from './geografia';
import { validarAgenda } from './horarios';

const DIAS: Record<string,string> = { Mon:'seg',Tue:'ter',Wed:'qua',Thu:'qui',Fri:'sex',Sat:'sab',Sun:'dom' };
const VEICULOS = new Set(['BICICLETA','MOTO','CARRO']);

export type OperacaoCidade = {
  municipioIbge: string; nome: string; uf: string; ativo: boolean;
  centro: { lat:number; lng:number } | null; raioCoberturaKm:number;
  modalidades:string[]; maxEntregadores:number; maxPedidosAbertos:number;
  fusoHorario:string; horarios:Record<string,{abre:string;fecha:string;fechado?:boolean}>;
  revisaoJuridicaExterna:boolean; responsavelRevisao:string|null; referenciaRevisao:string|null;
  atualizadoEm:string; atualizadoPor:string|null;
};

function dto(row:Linha):OperacaoCidade {
  const municipio=municipioPorCodigo(row.municipio_ibge)!;
  return {
    municipioIbge:row.municipio_ibge,nome:municipio.nome,uf:municipio.uf,ativo:!!row.ativo,
    centro:row.centro_lat==null?null:{lat:Number(row.centro_lat),lng:Number(row.centro_lng)},
    raioCoberturaKm:Number(row.raio_cobertura_km),modalidades:row.modalidades??[],
    maxEntregadores:Number(row.max_entregadores),maxPedidosAbertos:Number(row.max_pedidos_abertos),
    fusoHorario:row.fuso_horario,horarios:row.horarios??{},revisaoJuridicaExterna:!!row.revisao_juridica_externa,
    responsavelRevisao:row.responsavel_revisao??null,referenciaRevisao:row.referencia_revisao??null,
    atualizadoEm:row.atualizado_em instanceof Date?row.atualizado_em.toISOString():String(row.atualizado_em),
    atualizadoPor:row.atualizado_por??null,
  };
}

export async function listarOperacoesCidade(banco:Banco) {
  const rows=await banco.query('select * from operacao_cidades order by municipio_ibge');
  return rows.filter((r)=>municipioPorCodigo(r.municipio_ibge)).map(dto);
}

export async function salvarOperacaoCidade(banco:Banco,adminId:string,body:any) {
  const codigo=typeof body?.municipioIbge==='string'?body.municipioIbge.trim():'';
  const municipio=municipioPorCodigo(codigo);
  if(!municipio) throw pedidoInvalido('Escolha uma cidade da lista oficial do IBGE.');
  const ativo=body?.ativo===true;
  const lat=body?.centro?.lat, lng=body?.centro?.lng;
  exigir(coordenadaValida({lat:Number(lat),lng:Number(lng)}),'Informe a coordenada central da área operacional.');
  exigir(typeof body?.raioCoberturaKm==='number'&&Number.isFinite(body.raioCoberturaKm)&&body.raioCoberturaKm>=1&&body.raioCoberturaKm<=100,'O raio de cobertura precisa ficar entre 1 e 100 km.');
  exigir(Array.isArray(body?.modalidades)&&body.modalidades.length>0&&body.modalidades.every((v:unknown)=>typeof v==='string'&&VEICULOS.has(v)),'Selecione pelo menos uma modalidade válida.');
  exigir(Number.isInteger(body?.maxEntregadores)&&body.maxEntregadores>=1&&body.maxEntregadores<=1000,'Limite de entregadores entre 1 e 1000.');
  exigir(Number.isInteger(body?.maxPedidosAbertos)&&body.maxPedidosAbertos>=1&&body.maxPedidosAbertos<=10000,'Limite de pedidos entre 1 e 10000.');
  const fuso=typeof body?.fusoHorario==='string'?body.fusoHorario.trim():'America/Sao_Paulo';
  try { new Intl.DateTimeFormat('pt-BR',{timeZone:fuso}).format(new Date()); } catch { throw pedidoInvalido('Fuso horário inválido.'); }
  const horarios=body?.horarios;
  exigir(validarAgenda(horarios)&&Object.values(horarios as Record<string,any>).some((h:any)=>h?.fechado!==true),'Configure horários válidos para pelo menos um dia.');
  const revisao=body?.revisaoJuridicaExterna===true;
  const responsavel=typeof body?.responsavelRevisao==='string'?body.responsavelRevisao.trim():'';
  const referencia=typeof body?.referenciaRevisao==='string'?body.referenciaRevisao.trim():'';
  if(ativo) exigir(revisao&&responsavel.length>=3,'Para ativar a cidade, registre a confirmação da revisão jurídica externa e o responsável.');
  if(revisao) exigir(responsavel.length>=3,'Informe o profissional ou responsável pela revisão externa.');

  const result=await banco.transacao(async(tx)=>{
    const [antes]=await tx.query('select * from operacao_cidades where municipio_ibge=$1 for update',[codigo]);
    const [depois]=await tx.query(`insert into operacao_cidades
      (municipio_ibge,ativo,centro_lat,centro_lng,raio_cobertura_km,modalidades,max_entregadores,max_pedidos_abertos,fuso_horario,horarios,revisao_juridica_externa,responsavel_revisao,referencia_revisao,atualizado_por,atualizado_em)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,now())
      on conflict (municipio_ibge) do update set ativo=excluded.ativo,centro_lat=excluded.centro_lat,centro_lng=excluded.centro_lng,
        raio_cobertura_km=excluded.raio_cobertura_km,modalidades=excluded.modalidades,max_entregadores=excluded.max_entregadores,
        max_pedidos_abertos=excluded.max_pedidos_abertos,fuso_horario=excluded.fuso_horario,horarios=excluded.horarios,
        revisao_juridica_externa=excluded.revisao_juridica_externa,responsavel_revisao=excluded.responsavel_revisao,
        referencia_revisao=excluded.referencia_revisao,atualizado_por=excluded.atualizado_por,atualizado_em=now() returning *`,
      [codigo,ativo,Number(lat),Number(lng),body.raioCoberturaKm,[...new Set(body.modalidades)],body.maxEntregadores,body.maxPedidosAbertos,fuso,JSON.stringify(horarios),revisao,responsavel||null,referencia||null,adminId]);
    await tx.query('insert into auditoria_operacao_cidade (municipio_ibge,admin_id,antes,depois) values ($1,$2,$3::jsonb,$4::jsonb)',
      [codigo,adminId,antes?JSON.stringify(antes):null,JSON.stringify(depois)]);
    return depois;
  });
  return dto(result);
}

export function horarioOperacionalAtivo(op:Linha,agora=new Date()) {
  let partes:Record<string,string>={};
  try { partes=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:op.fuso_horario,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(agora).map((p)=>[p.type,p.value])); }
  catch { return false; }
  const janela=op.horarios?.[DIAS[partes.weekday]];
  if(!janela||janela.fechado||!/^\d{2}:\d{2}$/.test(janela.abre??'')||!/^\d{2}:\d{2}$/.test(janela.fecha??''))return false;
  const atual=Number(partes.hour)*60+Number(partes.minute),abre=Number(janela.abre.slice(0,2))*60+Number(janela.abre.slice(3)),fecha=Number(janela.fecha.slice(0,2))*60+Number(janela.fecha.slice(3));
  return fecha>abre?atual>=abre&&atual<fecha:atual>=abre||atual<fecha;
}

export async function exigirCidadeOperacional(banco:Banco,codigo:unknown,veiculo?:string,agora=new Date(),bloquearCidade=false) {
  if(typeof codigo!=='string'||!municipioPorCodigo(codigo))throw conflito('A loja não está vinculada a um município IBGE válido; não é possível abrir entregas locais.');
  const [op]=await banco.query(`select * from operacao_cidades where municipio_ibge=$1${bloquearCidade?' for update':''}`,[codigo]);
  if(!op||!op.ativo||!op.revisao_juridica_externa)throw conflito('A cidade está sem operação logística ativa ou sem revisão jurídica externa registrada.');
  if(veiculo&&!op.modalidades.includes(veiculo))throw conflito(`A modalidade ${veiculo.toLowerCase()} não está autorizada na operação desta cidade.`);
  if(!horarioOperacionalAtivo(op,agora))throw conflito('A operação de entregas desta cidade está fora do horário configurado.');
  return op;
}

export async function verificarCapacidadePedidos(banco:Banco,codigo:string,pedidoId?:string,lojaPonto?:{lat:number|null;lng:number|null}|null,bloquearCidade=false) {
  const op=await exigirCidadeOperacional(banco,codigo,undefined,new Date(),bloquearCidade);
  if(lojaPonto){
    if(lojaPonto.lat==null||lojaPonto.lng==null)throw conflito('A loja precisa salvar uma localização verificada antes de disponibilizar entregas.');
    const centro={lat:Number(op.centro_lat),lng:Number(op.centro_lng)};
    const loja={lat:Number(lojaPonto.lat),lng:Number(lojaPonto.lng)};
    if(!coordenadaValida(loja)||distanciaMetros(centro,loja)>Number(op.raio_cobertura_km)*1000)throw conflito('A loja está fora da região de cobertura configurada para esta cidade.');
  }
  const [{n}]=await banco.query<{n:number}>(`select count(*)::int as n from pedidos p join lojas l on l.id=p.loja_id
    where l.municipio_ibge=$1 and p.id<>coalesce($2::uuid,'00000000-0000-0000-0000-000000000000'::uuid)
      and p.status in ('BUSCANDO_ENTREGADOR','ENTREGADOR_A_CAMINHO','ENTREGADOR_NA_LOJA','EM_ROTA','ENTREGADOR_NO_DESTINO','PROBLEMA_NA_ENTREGA') and not p.teste`,[codigo,pedidoId??null]);
  if(Number(n)>=Number(op.max_pedidos_abertos))throw conflito('A operação desta cidade atingiu o limite de entregas simultâneas. Tente novamente mais tarde.');
  return op;
}

