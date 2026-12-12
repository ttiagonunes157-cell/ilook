import { useCallback, useEffect, useState } from 'react';
import { formatarReais, mascararDocumento } from '@ilook/shared';
import { api } from '../api';

type Dados = { resumo:any; lojas:any[]; repasses:any[] };

export function Admin(){
  const [dados,setDados]=useState<Dados|null>(null),[erro,setErro]=useState(''),[comprovantes,setComprovantes]=useState<Record<string,string>>({}),[ocupado,setOcupado]=useState<string|null>(null);
  const carregar=useCallback(async()=>{setErro('');try{const [resumo,lojas,repasses]=await Promise.all([api('GET','/admin/resumo'),api<any[]>('GET','/admin/lojas?situacao=EM_ANALISE'),api<any[]>('GET','/admin/repasses?status=A_PAGAR')]);setDados({resumo,lojas,repasses});}catch(e){setErro(e instanceof Error?e.message:'Não foi possível carregar a administração.');}},[]);
  useEffect(()=>{carregar();},[carregar]);
  async function decidir(id:string,aprovar:boolean){setOcupado(id);try{await api('POST',`/admin/lojas/${id}/decisao`,{aprovar,motivo:aprovar?undefined:'Confira os dados enviados e tente novamente.'});await carregar();}catch(e){setErro(e instanceof Error?e.message:'Não foi possível atualizar a loja.');}finally{setOcupado(null);}}
  async function marcar(id:string){setOcupado(id);try{await api('POST',`/admin/repasses/${id}/pago`,{comprovante:comprovantes[id]??''});await carregar();}catch(e){setErro(e instanceof Error?e.message:'Não foi possível atualizar o repasse.');}finally{setOcupado(null);}}
  return <><div className="topo-pagina"><div><h1>Administração do Ilook</h1><p>Operação diária, aprovações e acompanhamento de repasses.</p></div><button className="botao secundario" onClick={carregar}>Atualizar</button></div>
    {erro&&<p className="erro-geral" role="alert">{erro}</p>}{!dados?<div className="cartao">Carregando…</div>:<>
      <div className="grade-admin">
        <Kpi titulo="Lojas aprovadas" valor={dados.resumo.lojas_ativas}/><Kpi titulo="Lojas em análise" valor={dados.resumo.lojas_em_analise}/><Kpi titulo="Pedidos hoje" valor={dados.resumo.pedidos_hoje}/><Kpi titulo="Vendas concluídas hoje" valor={formatarReais(Number(dados.resumo.vendas_hoje))}/><Kpi titulo="Pedidos com problema" valor={dados.resumo.pedidos_com_problema}/><Kpi titulo="Atendimentos abertos" valor={dados.resumo.pos_venda_abertas}/>
      </div>
      <section className="cartao"><div className="cartao-topo"><h2>Lojas em análise ({dados.lojas.length})</h2></div>{dados.lojas.length===0?<p className="suave">Nenhuma loja esperando.</p>:<div className="grade-admin">{dados.lojas.map(l=><article className="admin-item" key={l.id}><strong>{l.nome}</strong><span>{l.razaoSocial} · {l.tipoDocumento} {mascararDocumento(l.documento)}</span><span>{l.endereco?.cidade}/{l.endereco?.uf} · plano {l.plano}</span><div className="acoes"><button className="botao pequeno" disabled={ocupado===l.id} onClick={()=>decidir(l.id,true)}>Aprovar</button><button className="botao perigo pequeno" disabled={ocupado===l.id} onClick={()=>decidir(l.id,false)}>Reprovar</button></div></article>)}</div>}</section>
      <section className="cartao"><div className="cartao-topo"><h2>Repasses pendentes ({dados.repasses.length})</h2></div>{dados.repasses.length===0?<p className="suave">Nenhum repasse esperando confirmação.</p>:<div className="grade-admin">{dados.repasses.map(r=><article className="admin-item" key={r.id}><strong>{r.nome_fantasia} · pedido {r.numero}</strong><span>{formatarReais(r.valor_centavos)} · previsto {String(r.previsto_para).slice(0,10)}</span><span>{r.recebimento?.tipo==='PIX'?`Pix ${r.recebimento.chave}`:'Conta bancária cadastrada'}</span><label className="campo"><span className="campo-rotulo">Comprovante / ID da transferência</span><input value={comprovantes[r.id]??''} onChange={e=>setComprovantes(v=>({...v,[r.id]:e.target.value}))}/></label><button className="botao secundario pequeno" disabled={ocupado===r.id||!comprovantes[r.id]} onClick={()=>marcar(r.id)}>Confirmar como pago</button></article>)}</div>}</section>
      <p className="aviso-dev">Os pedidos com problema e solicitações de troca/devolução aparecem nos respectivos fluxos. O painel não dispara estornos automáticos.</p>
    </>}</>;
}
function Kpi({titulo,valor}:{titulo:string;valor:unknown}){return <div className="kpi"><span>{titulo}</span><strong>{String(valor??0)}</strong></div>}
