import type { Banco } from '../banco';
import type { ClienteMercadoPago, PagamentoMP } from '../mercadopago/cliente';
import { exigir, naoEncontrado, ErroHttp } from '../erros';

// Operação intencionalmente de leitura. Nunca chama o fluxo que cria estornos e repasses.
export async function conciliar(banco:Banco,mp:ClienteMercadoPago,numero:string){
  exigir(/^[1-9]\d{0,9}$/.test(numero)&&Number(numero)<=2147483647,'Informe o número do pedido.');
  const sql=`select p.id,p.status,p.mp_pagamento_id,p.pagamento_forma,p.total_centavos,p.pago_em,
    (select status from estornos e where e.pedido_id=p.id) estorno,
    exists(select 1 from contestacoes_mp c where c.pedido_id=p.id) contestacao
    from pedidos p where p.numero=$1 and not p.teste`;
  const [p]=await banco.query(sql,[Number(numero)]);
  if(!p)throw naoEncontrado('Pedido não encontrado.');
  const base={numero,local:p.status,ambiente:mp.ficticio?'SIMULADO':'PROVEDOR'};
  if(!p.mp_pagamento_id)return {...base,provedor:null,alertas:['Sem identificação de cobrança. Verifique a preferência e os eventos.']};
  const tipo=p.pagamento_forma==='PIX'?'order':'payment';
  let c:PagamentoMP, conta:string|undefined;
  try{
    c=await mp.obterCobranca(tipo,p.mp_pagamento_id);
    conta=await mp.contaRecebedora?.();
  }catch{throw new ErroHttp(503,'Consulta indisponível. Nenhuma movimentação realizada.');}
  const [atual]=await banco.query(sql,[Number(numero)]);
  if(JSON.stringify(atual)!==JSON.stringify(p)) throw new ErroHttp(409,'O pedido mudou. Consulte novamente.');
  const alertas:string[]=[];
  if(c.id!==p.mp_pagamento_id||c.tipo!==tipo||c.referencia!==p.id)alertas.push('Referência ou cobrança divergente.');
  if(c.valorCentavos!==p.total_centavos||c.moeda!=='BRL')alertas.push('Valor ou moeda divergente.');
  if(!conta||!c.recebedor) alertas.push('Recebedor sem comprovação.');
  else if(c.recebedor!==conta) alertas.push('Recebedor divergente.');
  if(c.statusOriginal.includes('partially_refunded'))alertas.push('Estorno parcial exige conferência do líquido.');
  if(c.status==='charged_back'||p.contestacao)alertas.push('Conferir contestação e bloqueio de repasse.');
  const bate = c.status==='approved' ? !!p.pago_em && !p.estorno && !['CANCELADO','RECUSADO'].includes(p.status)
    : c.status==='refunded' ? p.estorno==='FEITO'
    : c.status==='cancelled' ? !p.pago_em && p.status==='CANCELADO'
    : c.status==='rejected' ? !p.pago_em && p.status==='PAGAMENTO_RECUSADO'
    : ['pending','in_process'].includes(c.status) && !p.pago_em && p.status==='AGUARDANDO_PAGAMENTO';
  if(!bate)alertas.push('Situação financeira divergente ou pendente de revisão.');
  return {...base,provedor:c.status,alertas};
}
