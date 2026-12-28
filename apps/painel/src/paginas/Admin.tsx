import { useCallback, useEffect, useState } from 'react';
import { formatarReais, mascararDocumento } from '@ilook/shared';
import { api } from '../api';

type Dados = { resumo:any; lojas:any[]; repasses:any[]; fundador?:any; emergencias?:any[] };

function Conferencia(){
  const [numero,editar]=useState(''), [relato,mostrar]=useState(''), [ocupado,aguardar]=useState(false);
  async function consultar(){
    aguardar(true);mostrar('');
    try {
      const r=await api<{numero:string;local:string;provedor:string|null;alertas:string[];ambiente:string}>('GET','/admin/conciliacao/'+encodeURIComponent(numero));
      mostrar([r.ambiente,'Pedido '+r.numero,r.local,r.provedor??'Sem cobrança',r.alertas.join(' ')||'Sem divergências nos campos consultados.'].join(' · '));
    }catch(e){mostrar(e instanceof Error?e.message:'Falha na consulta.');}finally{aguardar(false);}
  }
  return <section className="cartao"><h2>Conferir pagamento</h2>
    <p className="suave">A consulta compara o pedido com o Mercado Pago. Nenhum valor será movimentado.</p>
    <div className="acoes"><input aria-label="Número do pedido" placeholder="Número do pedido" inputMode="numeric" disabled={ocupado}
      value={numero} onChange={e=>{editar(e.target.value.trim());mostrar('');}}/>
      <button className="botao" disabled={ocupado||!/^\d{1,10}$/.test(numero)} onClick={consultar}>{ocupado?'Consultando…':'Conferir'}</button></div>
    {relato&&<p role="status">{relato}</p>}</section>;
}

export function Admin(){
  const [dados,setDados]=useState<Dados|null>(null),[erro,setErro]=useState(''),[comprovantes,setComprovantes]=useState<Record<string,string>>({}),[ocupado,setOcupado]=useState<string|null>(null);
  const carregar=useCallback(async()=>{setErro('');try{const [resumo,lojas,repasses,fundador,emergencias]=await Promise.all([api('GET','/admin/resumo'),api<any[]>('GET','/admin/lojas?situacao=EM_ANALISE'),api<any[]>('GET','/admin/repasses?status=A_PAGAR'),api<any>('GET','/admin/fundador').catch(()=>null),api<any[]>('GET','/admin/emergencias').catch(()=>[])]);setDados({resumo,lojas,repasses,fundador,emergencias});}catch(e){setErro(e instanceof Error?e.message:'Não foi possível carregar a administração.');}},[]);
  useEffect(()=>{carregar();},[carregar]);
  async function decidir(id:string,aprovar:boolean){setOcupado(id);try{await api('POST',`/admin/lojas/${id}/decisao`,{aprovar,motivo:aprovar?undefined:'Confira os dados enviados e tente novamente.'});await carregar();}catch(e){setErro(e instanceof Error?e.message:'Não foi possível atualizar a loja.');}finally{setOcupado(null);}}
  async function marcar(id:string){setOcupado(id);try{await api('POST',`/admin/repasses/${id}/pago`,{comprovante:comprovantes[id]??''});await carregar();}catch(e){setErro(e instanceof Error?e.message:'Não foi possível atualizar o repasse.');}finally{setOcupado(null);}}
  async function assumir(id:string,versao:number){setOcupado(id);try{await api('POST',`/admin/emergencias/${id}/assumir`,{versao});await carregar();}catch(e){setErro(e instanceof Error?e.message:'Não foi possível assumir o alerta.');}finally{setOcupado(null);}}
  return <><div className="topo-pagina"><div><h1>Administração do Ilook</h1><p>Operação diária, painel do fundador, emergências e repasses.</p></div><div className="acoes"><a className="botao" href="#/admin-receitas">Financeiro · Receitas do iLook</a><button className="botao secundario" onClick={carregar}>Atualizar</button></div></div>
    {erro&&<p className="erro-geral" role="alert">{erro}</p>}{!dados?<div className="cartao">Carregando…</div>:<>
      <Conferencia/>
      {dados.fundador&&<section className="cartao"><div className="cartao-topo"><h2>Painel do fundador · {dados.fundador.periodo.de} a {dados.fundador.periodo.ate}</h2><span className="suave">{dados.fundador.fuso}</span></div>
        <div className="grade-admin">
          <Kpi titulo="Mercadoria líquida" valor={formatarReais(dados.fundador.vendas.mercadoriaLiquidaCentavos)}/>
          <Kpi titulo="Frete (clientes)" valor={formatarReais(dados.fundador.vendas.freteClientesCentavos)}/>
          <Kpi titulo="Repasse lojas" valor={formatarReais(dados.fundador.destinacao.lojasCentavos)}/>
          <Kpi titulo="Entregadores" valor={formatarReais(dados.fundador.destinacao.entregadoresCentavos)}/>
          <Kpi titulo="Receita própria iLook" valor={formatarReais(dados.fundador.receitaPropria.totalBrutoCentavos)}/>
          <Kpi titulo="Contribuição líquida" valor={formatarReais(dados.fundador.resultado.contribuicaoAntesFixosCentavos)}/>
        </div>
        {dados.fundador.resultado.observacao&&<p className="suave">{dados.fundador.resultado.observacao}</p>}
      </section>}
      <section className="cartao"><div className="cartao-topo"><h2>Central de emergência ({dados.emergencias?.length??0})</h2></div>
        {!dados.emergencias?.length?<p className="suave">Nenhum alerta operacional aberto.</p>:<div className="grade-admin">{dados.emergencias.map(a=><article className="admin-item" key={a.id}><strong>[{a.urgencia}] {a.titulo}</strong><span>{a.resumo}</span><span>Próxima ação: {a.proxima_acao}</span><span>Status: {a.status}{a.responsavel_nome?` · ${a.responsavel_nome}`:''}</span><div className="acoes">{a.status==='ABERTO'&&<button className="botao pequeno" disabled={ocupado===a.id} onClick={()=>assumir(a.id,a.versao)}>Assumir</button>}</div></article>)}</div>}
      </section>
      <div className="grade-admin">
        <Kpi titulo="Lojas aprovadas" valor={dados.resumo.lojas_ativas}/><Kpi titulo="Lojas em análise" valor={dados.resumo.lojas_em_analise}/><Kpi titulo="Pedidos hoje" valor={dados.resumo.pedidos_hoje}/><Kpi titulo="Vendas concluídas hoje" valor={formatarReais(Number(dados.resumo.vendas_hoje))}/><Kpi titulo="Pedidos com problema" valor={dados.resumo.pedidos_com_problema}/><Kpi titulo="Atendimentos abertos" valor={dados.resumo.pos_venda_abertas}/>
      </div>
      <section className="cartao"><div className="cartao-topo"><h2>Lojas em análise ({dados.lojas.length})</h2></div>{dados.lojas.length===0?<p className="suave">Nenhuma loja esperando.</p>:<div className="grade-admin">{dados.lojas.map(l=><article className="admin-item" key={l.id}><strong>{l.nome}</strong><span>{l.razaoSocial} · {l.tipoDocumento} {mascararDocumento(l.documento)}</span><span>{l.endereco?.cidade}/{l.endereco?.uf} · plano {l.plano}</span><div className="acoes"><button className="botao pequeno" disabled={ocupado===l.id} onClick={()=>decidir(l.id,true)}>Aprovar</button><button className="botao perigo pequeno" disabled={ocupado===l.id} onClick={()=>decidir(l.id,false)}>Reprovar</button></div></article>)}</div>}</section>
      <section className="cartao"><div className="cartao-topo"><h2>Repasses pendentes ({dados.repasses.length})</h2></div>{dados.repasses.length===0?<p className="suave">Nenhum repasse esperando confirmação.</p>:<div className="grade-admin">{dados.repasses.map(r=><article className="admin-item" key={r.id}><strong>{r.nome_fantasia} · pedido {r.numero}</strong><span>{formatarReais(r.valor_centavos)} · previsto {String(r.previsto_para).slice(0,10)}</span><span>{r.recebimento?.tipo==='PIX'?`Pix ${r.recebimento.chave}`:'Conta bancária cadastrada'}</span><label className="campo"><span className="campo-rotulo">Comprovante / ID da transferência</span><input value={comprovantes[r.id]??''} onChange={e=>setComprovantes(v=>({...v,[r.id]:e.target.value}))}/></label><button className="botao secundario pequeno" disabled={ocupado===r.id||!comprovantes[r.id]} onClick={()=>marcar(r.id)}>Confirmar como pago</button></article>)}</div>}</section>
      <p className="aviso-dev">Os pedidos com problema e solicitações de troca/devolução aparecem nos respectivos fluxos. O painel não dispara estornos automáticos.</p>
    </>}</>;
}
function Kpi({titulo,valor}:{titulo:string;valor:unknown}){return <div className="kpi"><span>{titulo}</span><strong>{String(valor??0)}</strong></div>}
