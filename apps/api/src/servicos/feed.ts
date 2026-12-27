import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Banco, Linha } from '../banco';
import { ErroHttp, conflito, exigir, naoEncontrado, proibido } from '../erros';
import { Limitador } from '../limites';
import { lojaPublicaDTO, produtoDTO } from './formatos';
import { ehUuid, lojaDoUsuario } from './lojas';
import { horarioAberto } from './horarios';
import { converterVideo, intervalo, limiteVideo } from './video';

type Auth = (req: FastifyRequest) => Linha;
type Param = { Params: { id: string }; Body: Linha; Querystring: Record<string,string> };
const validarId = (s: unknown) => { exigir(ehUuid(s),'Identificador inválido.'); return s as string; };
const texto = (v: unknown,min:number,max:number) => {
  exigir(typeof v === 'string' && v.trim().length>=min && v.length<=max,'Confira o tamanho do texto.');
  return v.trim();
};
const visivel = `v.status='PUBLICADO' and not l.ficticia and l.situacao='APROVADA' and l.ativada_em is not null
  and l.assinatura_status='ATIVA' and exists(select 1 from feed_produtos fp join produtos p on p.id=fp.produto_id
  where fp.video_id=v.id and p.loja_id=l.id and p.disponivel and (not p.estoque_controlado or coalesce(p.estoque,0)>0 or
    exists(select 1 from jsonb_each_text(p.estoque_variacoes) a where a.value::int>0)))`;

const quota = (l:Limitador,chave:string) => {
  if(!l.tentar(chave))throw new ErroHttp(429,'Muitas tentativas. Espere um pouco antes de continuar.');
};

async function visivelPara(banco:Banco,id:string,usuario:string) {
  const [v] = await banco.query(`select v.*, l.dono_id from feed_videos v join lojas l on l.id=v.loja_id
    where v.id=$1 and `+visivel+` and not exists(select 1 from feed_perfis b where b.usuario_id=$2 and b.loja_id=l.id and b.tipo='BLOQUEAR')`,[validarId(id),usuario]);
  if(!v)throw naoEncontrado('Este vídeo não está mais disponível.');
  return v;
}

async function produtos(banco:Banco,ids:string[]) {
  if(!ids.length)return [];
  const itens=await banco.query(`select p.*, fp.video_id from feed_produtos fp join produtos p on p.id=fp.produto_id
    join feed_videos v on v.id=fp.video_id and v.loja_id=p.loja_id where fp.video_id=any($1::uuid[]) order by p.nome`,[ids]);
  return itens.map(p=>({videoId:p.video_id,produto:produtoDTO(p)}));
}

async function salvar(banco:Banco,loja:Linha,d: Linha,id?:string){
  if(loja.ficticia||loja.situacao!=='APROVADA')throw proibido('Somente lojas aprovadas fora do catálogo de demonstração podem publicar.');
  const status=d?.status;
  exigir(['RASCUNHO','PUBLICADO','ARQUIVADO'].includes(status),'Escolha o destino do vídeo.');
  exigir(d.direitos===true,'Confirme a autorização para publicar as imagens e o áudio.');
  const descricao=texto(d.descricao,1,600);
  exigir(Array.isArray(d.produtos)&&d.produtos.length<=8&&(status!=='PUBLICADO'||d.produtos.length>0),'Vincule de uma a oito peças para publicar.');
  const ids=Array.from(new Set<string>(d.produtos.map(validarId)));
  const validar=async (b:Banco)=>{
    const itens=await b.query('select id, disponivel from produtos where loja_id=$1 and id=any($2::uuid[])',[loja.id,ids]);
    exigir(itens.length===ids.length,'Use somente produtos da sua loja.');
    if(status==='PUBLICADO')exigir(!!loja.ativada_em&&loja.assinatura_status==='ATIVA'&&itens.some(i=>i.disponivel),'Ative a loja e selecione uma peça disponível.');
  };
  await validar(banco);
  const arquivo=id?null:await converterVideo(d.videoBase64,d.capaEm);
  return banco.transacao(async tx=>{
    await validar(tx);
    let v:Linha;
    if(arquivo){
      // Cota global e por loja serializadas para proteger o PostgreSQL do piloto.
      await tx.query("select pg_advisory_xact_lock(240020)");
      const [uso]=await tx.query('select coalesce(sum(tamanho),0) as bytes,count(*) filter(where loja_id=$1) as meus from feed_videos',[loja.id]);
      if(Number(uso.bytes)+arquivo.filme.length>256*1024*1024||Number(uso.meus)>=30)throw conflito('Limite de armazenamento do Feed atingido.');
      [v]=await tx.query(`insert into feed_videos(loja_id,descricao,status,duracao_ms,tamanho,publicado_em)
        values($1,$2,$3,$4,$5,case when $3='PUBLICADO' then now() end) returning id,status`,
        [loja.id,descricao,status,arquivo.duracao,arquivo.filme.length]);
      await tx.query('insert into feed_midia(video_id,filme,capa) values($1,$2,$3)',[v.id,arquivo.filme,arquivo.capa]);
    } else {
      [v]=await tx.query(`update feed_videos set descricao=$3,status=$4,atualizado_em=now(),
        publicado_em=case when $4='PUBLICADO' then coalesce(publicado_em,now()) else publicado_em end
        where id=$1 and loja_id=$2 and status<>'BLOQUEADO' returning id,status`,[id,loja.id,descricao,status]);
      if(!v)throw naoEncontrado('Vídeo bloqueado ou indisponível.');
      await tx.query('delete from feed_produtos where video_id=$1',[id]);
    }
    for(const p of ids)await tx.query('insert into feed_produtos(video_id,produto_id) values ($1,$2)',[v.id,p]);
    return v;
  });
}

export function registrarFeed(app:FastifyInstance,b:Banco,logado:Auth,admin:Auth){
  const envios=new Limitador(5,3_600_000), interacoes=new Limitador(90,60_000);
  const comentarios=new Limitador(6,60_000), reportes=new Limitador(10,3_600_000);
  const eventoUnico=new Limitador(1, 3_600_000), leituras=new Limitador(160,60_000);
  const autor=(req:FastifyRequest)=>{const u=logado(req);quota(interacoes,u.id);return u.id as string;};
  app.post<Param>('/minha-loja/feed',{bodyLimit:4*limiteVideo/3+65536,onRequest:async req=>quota(envios,logado(req).id)},async(req,res)=>{
    const loja=await lojaDoUsuario(b,logado(req).id);
    const v=await salvar(b,loja,req.body);
    return res.code(201).send(v);
  });
  app.patch<Param>('/minha-loja/feed/:id',async req=>salvar(b,await lojaDoUsuario(b,autor(req)),req.body,validarId(req.params.id)));
  app.delete<Param>('/minha-loja/feed/:id',async(req,res)=>{
    const loja=await lojaDoUsuario(b,autor(req));
    const [v]=await b.query(`delete from feed_videos where id=$1 and loja_id=$2 and status<>'BLOQUEADO'
      and not exists(select 1 from feed_denuncias d where d.video_id=$1 and d.decisao is null) returning id`,[validarId(req.params.id),loja.id]);
    if(!v)throw conflito('Vídeo indisponível ou em análise.');
    return res.code(204).send();
  });
  app.get('/minha-loja/feed',async req=>{
    const loja=await lojaDoUsuario(b,logado(req).id);
    const lista=await b.query(`select v.*,
     (select count(*) from feed_reacoes r where r.video_id=v.id and tipo='CURTIR')::int as curtidas,
     (select count(*) from feed_atribuicoes a join pedidos p on p.id=a.pedido_id
       where a.video_id=v.id and p.pago_em is not null and p.status not in ('CANCELADO','RECUSADO'))::int as pedidos
      from feed_videos v where loja_id=$1 order by criado_em desc`,[loja.id]);
    const itens=await produtos(b,lista.map(v=>v.id));
    return lista.map(v=>({id:v.id,descricao:v.descricao,status:v.status,produtos:itens.filter(p=>p.videoId===v.id).map(p=>p.produto.id),
       visualizacoes:v.visualizacoes,mediaSegundos:v.visualizacoes?Math.round(Number(v.assistido_ms)/v.visualizacoes/1000):0,
       conclusao:v.visualizacoes?Math.round(100*v.conclusoes/v.visualizacoes):0,curtidas:v.curtidas,
       compartilhamentos:v.compartilhamentos,cliques:v.cliques,adicoes:v.adicoes,pedidos:v.pedidos}));
  });

  app.get<Param>('/feed',async req=>{
    quota(leituras,req.ip);
    const q=req.query, u=req.usuario?.id??null, pagina=Number(q.pagina??0);
    exigir(Number.isInteger(pagina)&&pagina>=0&&pagina<=1000,'Página inválida.');
    exigir(!q.cidade||/^\d{7}$/.test(q.cidade),'Município inválido.');
    if(q.produtoId)validarId(q.produtoId);
    if(q.videoId)validarId(q.videoId);
    const [pref]=u?await b.query('select personalizar from feed_preferencias where usuario_id=$1',[u]):[];
    const vs=await b.query(`with candidatos as (
      select v.id,v.descricao,v.duracao_ms,v.publicado_em,v.loja_id,to_jsonb(l)-'recebimento'-'documento' as loja,
        coalesce(f.tipo='SEGUIR',false) as seguindo,
        exists(select 1 from feed_reacoes r where r.video_id=v.id and r.tipo='CURTIR' and r.usuario_id=$1) as curtido,
        exists(select 1 from feed_reacoes r where r.video_id=v.id and r.tipo='SALVAR' and r.usuario_id=$1) as salvo,
        (select count(*) from feed_reacoes r where r.video_id=v.id and r.tipo='CURTIR')::int as curtidas,
        (select count(*) from feed_comentarios c where c.video_id=v.id and not c.oculto) ::int as comentarios,
        case when l.municipio_ibge=$2 then 10 when left(l.municipio_ibge,2)=left($2,2) then 2 else 0 end
        +case when f.tipo='SEGUIR' then 4 else 0 end
        +case when $6 and exists(select 1 from favoritos fav left join produtos pf on pf.id=fav.produto_id
          join lojas lf on lf.id=coalesce(fav.loja_id,pf.loja_id) where fav.usuario_id=$1 and lf.categoria=l.categoria) then 2 else 0 end
        -case when $6 and exists(select 1 from feed_historico h where h.video_id=v.id and h.usuario_id=$1 and h.visto_em>now()-interval '7 days') then 5 else 0 end
        +case when v.publicado_em>now()-interval '48 hours' then 2 else 0 end
        +least(2.0,3.0*v.conclusoes/(v.visualizacoes+10)) as peso
      from feed_videos v join lojas l on l.id=v.loja_id left join feed_perfis f on f.loja_id=l.id and f.usuario_id=$1
      where `+visivel+` and f.tipo is distinct from 'BLOQUEAR'
       and ($3::uuid is null or exists(select 1 from feed_produtos where video_id=v.id and produto_id=$3))
       and ($4::uuid is null or v.id=$4)
    ), ordenados as (select *, row_number() over(partition by loja_id order by peso desc,publicado_em desc,id) as rodada
        from candidatos where ($5=false or salvo))
    select * from ordenados order by rodada,peso desc,publicado_em desc,id limit 7 offset $7`,
      [u,q.cidade||null,q.produtoId||null,q.videoId||null,q.salvos==='1',!!pref?.personalizar,pagina*6]);
    const itens=await produtos(b,vs.map(v=>v.id));
    return {mais:vs.length>6,personalizar:!!pref?.personalizar,videos:vs.slice(0,6).map(v=>({
      id:v.id,descricao:v.descricao,duracaoMs:v.duracao_ms,loja:{...lojaPublicaDTO(v.loja),abertaAgora:horarioAberto(v.loja)},
      produtos:itens.filter(p=>p.videoId===v.id).map(p=>p.produto),curtidas:v.curtidas,salvo:v.salvo,curtido:v.curtido,
      seguindo:v.seguindo,comentarios:v.comentarios,
    }))};
  });

  for(const tipo of ['video','capa']){
    app.get<Param>('/feed/:id/'+tipo,async(req,res)=>{
      const id=validarId(req.params.id);
      const [meta]=await b.query('select v.tamanho from feed_videos v join lojas l on l.id=v.loja_id where v.id=$1 and '+visivel,[id]);
      if(!meta)throw naoEncontrado('Vídeo indisponível.');
      res.header('cache-control','private, max-age=60, must-revalidate');
      if(tipo==='capa'){
        const [r]=await b.query('select capa from feed_midia where video_id=$1',[id]);
        if(!r)throw naoEncontrado();
        return res.type('image/jpeg').send(Buffer.from(r.capa));
      }
      res.header('accept-ranges','bytes');
      const partes=intervalo(req.headers.range,meta.tamanho);
      if(!partes)return res.code(416).header('content-range','bytes */'+meta.tamanho).send();
      const {inicio,fim}=partes;
      const [r]=await b.query('select substring(filme from $2::int for $3::int) as trecho from feed_midia where video_id=$1',[id,inicio+1,fim-inicio+1]);
      if(!r)throw naoEncontrado();
      if(req.headers.range)res.code(206).header('content-range','bytes '+inicio+'-'+fim+'/'+meta.tamanho);
      return res.type('video/mp4').header('content-length',fim-inicio+1).send(Buffer.from(r.trecho));
    });
  }
  app.put<Param>('/feed/preferencias',async req=>{
    const u=autor(req), valor=req.body?.personalizar;
    exigir(typeof valor==='boolean','Preferência inválida.');
    await b.transacao(async tx=>{
      await tx.query('insert into feed_preferencias(usuario_id,personalizar) values($1,$2) on conflict(usuario_id) do update set personalizar=$2',[u,valor]);
      if(!valor)await tx.query('delete from feed_historico where usuario_id=$1',[u]);
    });
    return {personalizar:valor};
  });
  app.get('/feed/bloqueios',async req=>{
    const u=autor(req);
    return b.query(`select l.id,l.nome_fantasia as nome,'loja' as tipo from feed_perfis p
      join lojas l on l.id=p.loja_id where p.usuario_id=$1 and p.tipo='BLOQUEAR'
      union all select x.id,split_part(x.nome,' ',1),'perfil' from feed_bloqueios f
      join usuarios x on x.id=f.perfil_id where f.usuario_id=$1 and x.excluido_em is null order by nome limit 100`,[u]);
  });
  app.delete<{Params:{tipo:string;id:string}}>('/feed/bloqueios/:tipo/:id',async(req,res)=>{
    const u=autor(req), id=validarId(req.params.id);
    exigir(['loja','perfil'].includes(req.params.tipo),'Tipo de bloqueio inválido.');
    if(req.params.tipo==='loja')await b.query("delete from feed_perfis where usuario_id=$1 and loja_id=$2 and tipo='BLOQUEAR'",[u,id]);
    else await b.query('delete from feed_bloqueios where usuario_id=$1 and perfil_id=$2',[u,id]);
    return res.code(204).send();
  });
  app.put<Param>('/feed/:id/acao',async req=>{
    const u=autor(req), v=await visivelPara(b,req.params.id,u), tipo=req.body?.tipo, ativo=req.body?.ativo;
    exigir(typeof ativo==='boolean','Ação inválida.');
    if(tipo==='SEGUIR'||tipo==='BLOQUEAR'){
      if(ativo)await b.query('insert into feed_perfis(usuario_id,loja_id,tipo) values($1,$2,$3) on conflict(usuario_id,loja_id) do update set tipo=$3',[u,v.loja_id,tipo]);
      else await b.query('delete from feed_perfis where usuario_id=$1 and loja_id=$2 and tipo=$3',[u,v.loja_id,tipo]);
    }else{
      exigir(tipo==='CURTIR'||tipo==='SALVAR','Escolha uma ação.');
      exigir(v.dono_id!==u||tipo!=='CURTIR','Você não pode curtir o vídeo da sua própria loja.');
      if(ativo)await b.query('insert into feed_reacoes(usuario_id,video_id,tipo) values($1,$2,$3) on conflict do nothing',[u,v.id,tipo]);
      else await b.query('delete from feed_reacoes where usuario_id=$1 and video_id=$2 and tipo=$3',[u,v.id,tipo]);
    }
    return {ativo};
  });
  app.post<Param>('/feed/:id/evento',async req=>{
    const u=autor(req), v=await visivelPara(b,req.params.id,u);
    const tipo=req.body?.tipo;
    exigir(['ASSISTIR','COMPARTILHAR','CLICAR','ADICIONAR'].includes(tipo),'Métrica inválida.');
    const tempo=Math.round(Number(req.body?.tempoMs??0));
    exigir(Number.isFinite(tempo)&&tempo>=0&&tempo<=v.duracao_ms+1000,'Duração inválida.');
    if(tipo==='ASSISTIR'&&tempo<Math.min(1000,v.duracao_ms))return {registrado:false};
    if(v.dono_id===u||!eventoUnico.tentar([u,v.id,tipo].join(':')))return {registrado:false};
    if(tipo==='ASSISTIR'){
      const ms=Math.min(tempo,v.duracao_ms);
      await b.query(`update feed_videos set visualizacoes=visualizacoes+1,assistido_ms=assistido_ms+$2,
        conclusoes=conclusoes+$3 where id=$1`,[v.id,ms,ms>=v.duracao_ms*0.95?1:0]);
      await b.query(`insert into feed_historico(usuario_id,video_id)
        select usuario_id,$2 from feed_preferencias where usuario_id=$1 and personalizar
        on conflict(usuario_id,video_id) do update set visto_em=now()`,[u,v.id]);
    }else{
      const col=tipo==='CLICAR'?'cliques':tipo==='ADICIONAR'?'adicoes':'compartilhamentos';
      await b.query('update feed_videos set '+col+'='+col+'+1 where id=$1',[v.id]);
    }
    return {registrado:true};
  });
  app.get<Param>('/feed/:id/comentarios',async req=>{
    const u=autor(req),v=await visivelPara(b,req.params.id,u);
    return b.query(`select c.id,c.texto,split_part(u.nome,' ',1) as nome,c.usuario_id=$2 as proprio
      from feed_comentarios c join usuarios u on u.id=c.usuario_id where c.video_id=$1 and not c.oculto
      and u.excluido_em is null and not exists(select 1 from feed_bloqueios f where
      (f.usuario_id=$2 and f.perfil_id=u.id) or (f.usuario_id=u.id and f.perfil_id=$2))
      order by c.criado_em desc limit 60`,[v.id,u]);
  });
  app.post<Param>('/feed/:id/comentarios',async req=>{
    const u=autor(req);quota(comentarios,u);
    const v=await visivelPara(b,req.params.id,u), t=texto(req.body?.texto,1,300);
    exigir(!/https?:|www\./i.test(t),'Links não são permitidos nos comentários.');
    const [item]=await b.query(`insert into feed_comentarios(video_id,usuario_id,texto) select $1,$2,$3
      where not exists(select 1 from feed_comentarios where video_id=$1 and usuario_id=$2 and texto=$3 and criado_em>now()-interval '1 day')
      returning id`,[v.id,u,t]);
    if(!item)throw conflito('Comentário repetido.');
    return item;
  });
  app.delete<Param>('/feed/comentarios/:id',async(req,res)=>{
    const u=autor(req);
    await b.query('update feed_comentarios set oculto=true,texto=$3 where id=$1 and usuario_id=$2',[validarId(req.params.id),u,'Removido']);
    return res.code(204).send();
  });
  app.post<Param>('/feed/:id/denunciar',async req=>{
    const u=autor(req);quota(reportes,u);
    const v=await visivelPara(b,req.params.id,u), t=texto(req.body?.motivo,3,200);
    const comentario=req.body.comentarioId?validarId(req.body.comentarioId):null;
    await b.transacao(async tx=>{
      if(comentario){
        const [c]=await tx.query('select usuario_id from feed_comentarios where id=$1 and video_id=$2 and not oculto',[comentario,v.id]);
        exigir(c&&c.usuario_id!==u,'Comentário inválido.');
        if(req.body.bloquear===true)await tx.query('insert into feed_bloqueios values($1,$2) on conflict do nothing',[u,c.usuario_id]);
      }
      await tx.query('insert into feed_denuncias(video_id,comentario_id,usuario_id,motivo) values ($1,$2,$3,$4) on conflict do nothing',[v.id,comentario,u,t]);
    });
    return {ok:true};
  });
  app.get('/admin/feed',async req=>{
    admin(req);
    return b.query(`select d.id,d.motivo,d.video_id as "videoId",v.descricao,l.nome_fantasia as loja,c.texto as comentario
      from feed_denuncias d join feed_videos v on d.video_id=v.id join lojas l on l.id=v.loja_id
      left join feed_comentarios c on c.id=d.comentario_id where d.decisao is null order by d.criado_em limit 60`);
  });
  app.post<Param>('/admin/feed/:id',async req=>{
    const a=admin(req), acao=req.body?.decisao;
    exigir(['MANTER','OCULTAR'].includes(acao),'Decisão inválida.');
    return b.transacao(async tx=>{
      const [d]=await tx.query(`update feed_denuncias set decisao=$2,admin_id=$3,decidido_em=now()
         where id=$1 and decisao is null returning *`,[validarId(req.params.id),acao,a.id]);
      if(!d)throw conflito('Denúncia já analisada ou indisponível.');
      if(acao==='OCULTAR'){
        if(d.comentario_id)await tx.query('update feed_comentarios set oculto=true where id=$1',[d.comentario_id]);
        else await tx.query("update feed_videos set status='BLOQUEADO' where id=$1",[d.video_id]);
      }
      return {ok:true};
    });
  });
}

// A origem nunca altera preço, comissão, estoque ou a aprovação de um pedido.
export async function atribuirFeed(b:Banco, pedido:Linha, usuarioId:string, corpo:unknown) {
  const itens=(corpo as any)?.itens;
  if(!Array.isArray(itens))return;
  for(const item of itens.slice(0,50)){
    if(!ehUuid(item?.videoId)||!ehUuid(item?.produtoId)||!pedido.itens.some((p:Linha)=>p.produtoId===item.produtoId)) continue;
    await b.query(`insert into feed_atribuicoes(pedido_id,video_id)
      select p.id,v.id from pedidos p join feed_videos v on v.loja_id=p.loja_id
      join feed_produtos f on f.video_id=v.id and f.produto_id=$3
      where p.id=$1 and p.cliente_id=$4 and v.id=$2 and v.status='PUBLICADO' and not p.teste on conflict do nothing`,
      [pedido.id,item.videoId,item.produtoId,usuarioId]);
  }
}

export async function excluirFeed(tx:Banco,id:string) {
  for(const tabela of ['feed_reacoes','feed_perfis','feed_preferencias','feed_historico','feed_comentarios'])
    await tx.query('delete from '+tabela+' where usuario_id=$1',[id]);
  await tx.query('delete from feed_bloqueios where usuario_id=$1 or perfil_id=$1',[id]);
  await tx.query("update feed_denuncias set usuario_id=null,motivo='Conta excluída' where usuario_id=$1",[id]);
  await tx.query('delete from feed_videos where loja_id in (select id from lojas where dono_id=$1)',[id]);
}
