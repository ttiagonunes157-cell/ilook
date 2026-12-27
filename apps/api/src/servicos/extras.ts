import type { Banco, Linha } from '../banco';
import { cifrar, decifrar } from '../cofre';
import { conflito, exigir, naoEncontrado, proibido } from '../erros';
import { ehUuid, lojaDoColaborador } from './lojas';
import { lojaPublicaDTO } from './formatos';
import { reverterRewards, validarBeneficio } from './rewards';

export async function lojasFavoritas(banco: Banco, usuarioId: string) {
  const linhas = await banco.query(`select l.* from favoritos f join lojas l on l.id=f.loja_id where f.usuario_id=$1 and l.situacao='APROVADA' order by f.criado_em desc`, [usuarioId]);
  return linhas;
}

export async function listarFavoritos(banco: Banco, usuarioId: string) {
  const linhas = await banco.query(`select f.loja_id, f.produto_id, f.criado_em,
      l.nome_fantasia, l.categoria, l.aberta, l.endereco, l.logo_id, l.capa_id,
      p.nome as produto_nome, p.preco_centavos, p.disponivel as produto_disponivel, p.foto_id
    from favoritos f left join lojas l on l.id=f.loja_id left join produtos p on p.id=f.produto_id
    where f.usuario_id=$1 order by f.criado_em desc`, [usuarioId]);
  return linhas.map((f) => ({
    tipo: f.loja_id ? 'LOJA' : 'PRODUTO', id: f.loja_id ?? f.produto_id,
    nome: f.nome_fantasia ?? f.produto_nome, categoria: f.categoria ?? null,
    disponivel: f.loja_id ? !!f.aberta : !!f.produto_disponivel,
    precoCentavos: f.preco_centavos ?? null,
    fotoUrl: f.foto_id ? `/imagens/${f.foto_id}` : null,
    logoUrl: f.logo_id ? `/imagens/${f.logo_id}` : null,
  }));
}

export async function alternarFavorito(banco: Banco, usuarioId: string, tipo: unknown, id: unknown) {
  exigir((tipo === 'LOJA' || tipo === 'PRODUTO') && ehUuid(id), 'Favorito inválido.');
  const loja = tipo === 'LOJA';
  const tabela = loja ? 'lojas' : 'produtos';
  const [alvo] = await banco.query(`select id from ${tabela} where id=$1`, [id]);
  if (!alvo) throw naoEncontrado('Este item não está disponível.');
  const coluna = loja ? 'loja_id' : 'produto_id';
  const [existente] = await banco.query(`select usuario_id from favoritos where usuario_id=$1 and ${coluna}=$2`, [usuarioId, id]);
  if (existente) {
    await banco.query(`delete from favoritos where usuario_id=$1 and ${coluna}=$2`, [usuarioId, id]);
    return { favorito: false };
  }
  await banco.query(`insert into favoritos (usuario_id, ${coluna}) values ($1,$2) on conflict do nothing`, [usuarioId, id]);
  return { favorito: true };
}

export async function listarAvaliacoes(banco: Banco, lojaId: string) {
  if (!ehUuid(lojaId)) throw naoEncontrado('Loja não encontrada.');
  const linhas = await banco.query(`select a.nota, a.comentario, a.criado_em, split_part(u.nome,' ',1) as cliente
    from avaliacoes a join usuarios u on u.id=a.cliente_id where a.loja_id=$1 order by a.criado_em desc limit 50`, [lojaId]);
  const [resumo] = await banco.query(`select coalesce(round(avg(nota)::numeric,1),0) as media, count(*)::int as quantidade from avaliacoes where loja_id=$1`, [lojaId]);
  return { media: Number(resumo.media), quantidade: resumo.quantidade, itens: linhas.map((a) => ({ nota: a.nota, comentario: a.comentario, cliente: a.cliente, criadoEm: a.criado_em })) };
}

export async function avaliarPedido(banco: Banco, usuarioId: string, pedidoId: string, nota: unknown, comentario: unknown) {
  exigir(ehUuid(pedidoId), 'Pedido inválido.');
  exigir(Number.isInteger(nota) && Number(nota) >= 1 && Number(nota) <= 5, 'Escolha uma nota de 1 a 5.');
  const texto = typeof comentario === 'string' ? comentario.trim() : '';
  exigir(texto.length <= 1000, 'O comentário pode ter até 1.000 caracteres.');
  const [pedido] = await banco.query(`select id, loja_id, status, tipo_entrega from pedidos where id=$1 and cliente_id=$2`, [pedidoId, usuarioId]);
  if (!pedido) throw naoEncontrado('Pedido não encontrado.');
  exigir(pedido.status === 'ENTREGUE', 'Você poderá avaliar depois de confirmar a entrega ou retirada.');
  try {
    const [r] = await banco.query(`insert into avaliacoes (pedido_id, loja_id, cliente_id, nota, comentario) values ($1,$2,$3,$4,$5) returning id`, [pedidoId, pedido.loja_id, usuarioId, nota, texto]);
    return { id: r.id, nota, comentario: texto };
  } catch (e: any) {
    if (e?.code === '23505') throw conflito('Este pedido já foi avaliado.');
    throw e;
  }
}

export async function avaliacaoDoPedido(banco: Banco, usuarioId: string, pedidoId: string) {
  if (!ehUuid(pedidoId)) throw naoEncontrado('Pedido não encontrado.');
  const [r] = await banco.query(`select a.nota,a.comentario,a.criado_em from avaliacoes a join pedidos p on p.id=a.pedido_id where a.pedido_id=$1 and p.cliente_id=$2`, [pedidoId, usuarioId]);
  return r ? { nota: r.nota, comentario: r.comentario, criadoEm: r.criado_em } : null;
}

export async function enderecos(banco: Banco, usuarioId: string) {
  const linhas = await banco.query('select * from enderecos_salvos where usuario_id=$1 order by principal desc, criado_em', [usuarioId]);
  return linhas.map((e) => ({ id: e.id, apelido: e.apelido, endereco: JSON.parse(String(decifrar(e.endereco_cifrado))), principal: !!e.principal }));
}

export async function salvarEndereco(banco: Banco, usuarioId: string, corpo: any) {
  const apelido = String(corpo?.apelido ?? '').trim();
  exigir(apelido.length >= 1 && apelido.length <= 40, 'Dê um nome ao endereço (até 40 caracteres).');
  const e = corpo?.endereco;
  exigir(e && ['cep','logradouro','numero','bairro','cidade','uf'].every((k) => typeof e[k] === 'string' && e[k].trim()), 'Preencha o endereço completo.');
  exigir(String(e.cep).replace(/\D/g, '').length === 8 && String(e.uf).trim().length === 2, 'Confira o CEP e o estado.');
  const id = ehUuid(corpo?.id) ? corpo.id : null;
  return banco.transacao(async (tx) => {
    const [contagem] = await tx.query('select count(*)::int as total from enderecos_salvos where usuario_id=$1', [usuarioId]);
    if (!id && contagem.total >= 20) throw conflito('Você pode salvar até 20 endereços.');
    if (corpo.principal === true) await tx.query('update enderecos_salvos set principal=false where usuario_id=$1', [usuarioId]);
    if (id) {
      const [r] = await tx.query(`update enderecos_salvos set apelido=$3,endereco_cifrado=$4,principal=$5 where id=$1 and usuario_id=$2 returning id`, [id, usuarioId, apelido, cifrar(JSON.stringify(e)), corpo.principal === true]);
      if (!r) throw naoEncontrado('Endereço não encontrado.');
      return { id, apelido, endereco: e, principal: corpo.principal === true };
    }
    const [r] = await tx.query(`insert into enderecos_salvos (usuario_id,apelido,endereco_cifrado,principal) values ($1,$2,$3,$4) returning id`, [usuarioId, apelido, cifrar(JSON.stringify(e)), corpo.principal === true || contagem.total === 0]);
    return { id: r.id, apelido, endereco: e, principal: corpo.principal === true || contagem.total === 0 };
  });
}

export async function apagarEndereco(banco: Banco, usuarioId: string, id: string) {
  if (!ehUuid(id)) throw naoEncontrado('Endereço não encontrado.');
  const [r] = await banco.query('delete from enderecos_salvos where id=$1 and usuario_id=$2 returning id', [id, usuarioId]);
  if (!r) throw naoEncontrado('Endereço não encontrado.');
}

export async function criarSolicitacao(banco: Banco, usuarioId: string, pedidoId: string, corpo: any) {
  exigir(ehUuid(pedidoId), 'Pedido inválido.');
  exigir(corpo?.tipo === 'TROCA' || corpo?.tipo === 'DEVOLUCAO', 'Escolha troca ou devolução.');
  const motivo = String(corpo?.motivo ?? '').trim();
  exigir(motivo.length >= 5 && motivo.length <= 1000, 'Conte o que aconteceu (5 a 1.000 caracteres).');
  const [p] = await banco.query('select id, loja_id, status from pedidos where id=$1 and cliente_id=$2', [pedidoId, usuarioId]);
  if (!p) throw naoEncontrado('Pedido não encontrado.');
  exigir(p.status === 'ENTREGUE', 'Trocas e devoluções podem ser solicitadas depois da entrega.');
  const [janela] = await banco.query(`select entregue_em from pedidos where id=$1`, [pedidoId]);
  exigir(janela.entregue_em && Date.now() - new Date(janela.entregue_em).getTime() < 7 * 86400000, 'O prazo para abrir uma solicitação pelo app é de 7 dias após a entrega.');
  // O índice parcial arbitra solicitações simultâneas sem uma janela entre consulta e inserção.
  const [r] = await banco.query(`insert into solicitacoes_pos_venda (pedido_id,cliente_id,loja_id,tipo,motivo)
    values ($1,$2,$3,$4,$5) on conflict (pedido_id) where status in ('ABERTA','APROVADA') do nothing returning *`,
    [pedidoId, usuarioId, p.loja_id, corpo.tipo, motivo]);
  if (!r) throw conflito('Já existe uma solicitação aberta para este pedido.');
  return { id: r.id, pedidoId, tipo: r.tipo, motivo, status: r.status, criadoEm: r.criado_em };
}

export async function solicitacoesLoja(banco: Banco, lojaId: string) {
  const linhas = await banco.query(`select s.*, split_part(u.nome,' ',1) as cliente, p.numero from solicitacoes_pos_venda s join usuarios u on u.id=s.cliente_id join pedidos p on p.id=s.pedido_id where s.loja_id=$1 order by s.criado_em desc limit 100`, [lojaId]);
  return linhas;
}

export async function responderSolicitacao(banco: Banco, lojaId: string, id: string, status: unknown, resposta: unknown) {
  exigir(ehUuid(id) && ['APROVADA','REJEITADA','CONCLUIDA'].includes(String(status)), 'Resposta inválida.');
  const texto = typeof resposta === 'string' ? resposta.trim().slice(0, 1000) : '';
  return banco.transacao(async tx => {
    const [r] = await tx.query(`update solicitacoes_pos_venda set status=$3,resposta_loja=$4,atualizado_em=now() where id=$1 and loja_id=$2 and status in ('ABERTA','APROVADA') returning *`, [id, lojaId, status, texto || null]);
    if (!r) throw naoEncontrado('Solicitação não encontrada ou já encerrada.');
    // Só pontos. O reembolso segue o fluxo financeiro autorizado.
    if (r.tipo === 'DEVOLUCAO' && r.status === 'CONCLUIDA') await reverterRewards(tx, r.pedido_id, 'Devolução concluída');
    return r;
  });
}

export async function criarCupom(banco: Banco, lojaId: string, corpo: any) {
  const codigo = String(corpo?.codigo ?? '').trim().toUpperCase();
  exigir(/^[A-Z0-9_-]{3,24}$/.test(codigo), 'Use um código de 3 a 24 letras, números, hífen ou sublinhado.');
  exigir(corpo?.tipo === 'PERCENTUAL' || corpo?.tipo === 'FIXO', 'Escolha desconto percentual ou fixo.');
  const valor = Number(corpo.valor);
  exigir(Number.isInteger(valor) && valor > 0 && (corpo.tipo !== 'PERCENTUAL' || valor <= 100), 'Valor de desconto inválido.');
  const minimo = Number(corpo.minimoCentavos ?? 0);
  exigir(Number.isInteger(minimo) && minimo >= 0 && minimo <= 100_000_000, 'Valor mínimo inválido.');
  const maximo = corpo.limiteUsos == null || corpo.limiteUsos === '' ? null : Number(corpo.limiteUsos);
  exigir(maximo == null || (Number.isInteger(maximo) && maximo > 0), 'Limite de usos inválido.');
  const maxPessoa = corpo.limitePorCliente == null || corpo.limitePorCliente === '' ? 1 : Number(corpo.limitePorCliente);
  exigir(Number.isInteger(maxPessoa) && maxPessoa >= 1 && maxPessoa <= 100, 'Limite por cliente inválido.');
  try {
    const [r] = await banco.query(`insert into cupons (loja_id,codigo,tipo,valor,minimo_centavos,limite_usos,limite_por_cliente,inicia_em,termina_em)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`, [lojaId, codigo, corpo.tipo, valor, minimo, maximo, maxPessoa, corpo.iniciaEm || null, corpo.terminaEm || null]);
    return r;
  } catch (e: any) {
    if (e?.code === '23505') throw conflito('Este código já está em uso nesta loja.');
    throw e;
  }
}

export async function cuponsDaLoja(banco: Banco, lojaId: string) {
  return banco.query(`select c.*, (select count(*)::int from usos_cupom u where u.cupom_id=c.id) as usos from cupons c where c.loja_id=$1 order by c.criado_em desc`, [lojaId]);
}

export async function ativarCupom(banco: Banco, lojaId: string, id: string, ativo: unknown) {
  exigir(ehUuid(id) && typeof ativo === 'boolean', 'Alteração inválida.');
  const [r] = await banco.query('update cupons set ativo=$3 where id=$1 and loja_id=$2 returning *', [id, lojaId, ativo]);
  if (!r) throw naoEncontrado('Cupom não encontrado.');
  return r;
}

export async function cuponsPublicos(banco: Banco, lojaId: string) {
  return banco.query(`select codigo,tipo,valor,minimo_centavos as "minimoCentavos",termina_em as "terminaEm" from cupons
    where ativo and rewards_nivel is null and (loja_id=$1 or loja_id is null) and (inicia_em is null or inicia_em<=now()) and (termina_em is null or termina_em>now())
      and (limite_usos is null or (select count(*) from usos_cupom u where u.cupom_id=cupons.id)<limite_usos)
    order by loja_id nulls last,criado_em desc`, [lojaId]);
}

export async function validarCupom(banco: Banco, lojaId: string, clienteId: string, codigoBruto: unknown, subtotal: unknown, rewards = false) {
  const codigo = typeof codigoBruto === 'string' ? codigoBruto.trim().toUpperCase() : '';
  exigir(/^[A-Z0-9_-]{3,24}$/.test(codigo), 'Digite um código de cupom válido.');
  exigir(Number.isInteger(subtotal) && Number(subtotal) > 0, 'Carrinho inválido.');
  const [c] = await banco.query(`select * from cupons where upper(codigo)=$1 and ativo and (loja_id=$2 or loja_id is null)
    and (inicia_em is null or inicia_em<=now()) and (termina_em is null or termina_em>now()) order by (loja_id is null),criado_em desc limit 1`, [codigo, lojaId]);
  if (!c) throw naoEncontrado('Cupom inválido ou fora do prazo.');
  await validarBeneficio(banco, c, clienteId, rewards);
  if (Number(subtotal) < Number(c.minimo_centavos)) throw conflito('O valor mínimo deste cupom ainda não foi atingido.');
  const [usos] = await banco.query('select count(*)::int as n from usos_cupom where cupom_id=$1', [c.id]);
  const [usoCliente] = await banco.query('select count(*)::int as n from usos_cupom where cupom_id=$1 and cliente_id=$2', [c.id, clienteId]);
  if (c.limite_usos != null && usos.n >= c.limite_usos) throw conflito('Este cupom já atingiu o limite de usos.');
  if (c.limite_por_cliente != null && usoCliente.n >= c.limite_por_cliente) throw conflito('Você já usou este cupom o máximo permitido.');
  const descontoCentavos = c.tipo === 'PERCENTUAL' ? Math.floor(Number(subtotal) * Number(c.valor) / 100) : Math.min(Number(subtotal), Number(c.valor));
  return { codigo: c.codigo, descontoCentavos, tipo: c.tipo, valor: c.valor };
}

/** Autorização para funcionário: por padrão o dono conserva os poderes; áreas financeiras continuam fora daqui. */
export async function lojaComPermissao(banco: Banco, usuarioId: string, permitidas: string[]) {
  const [loja] = await banco.query('select * from lojas where dono_id=$1', [usuarioId]);
  if (loja) return loja;
  const membro = await lojaDoColaborador(banco,usuarioId);
  if (!membro || !permitidas.includes(membro.acesso_permissao)) throw proibido('Sua conta não tem permissão para esta área da loja.');
  return membro;
}

/** Loja em formato sem documentos, telefone privado, dados bancários, chave Pix ou informação financeira. */
export function lojaMembroDTO(l: Linha) {
  return {
    ...lojaPublicaDTO(l),
    tipoDocumento: 'CNPJ' as const,
    documento: '',
    razaoSocial: l.nome_fantasia,
    telefone: '',
    endereco: l.endereco,
    plano: l.plano,
    recebimento: { tipo: 'PIX' as const, chave: '', tipoChave: 'ALEATORIA' as const },
    situacao: l.situacao,
    assinaturaStatus: l.assinatura_status ?? 'ATIVA',
    assinaturaGraceAte: null,
    assinaturaTemRecorrencia: false,
    pixValidado: true,
    motivoReprovacao: null,
    ativada: !!l.ativada_em,
    acrescimoMaximoEntregadorCentavos: 0,
    localizacaoDefinida: l.lat != null && l.lng != null,
    retiradaHabilitada: !!l.retirada_habilitada,
    horarios: l.horarios ?? {},
    membro: true,
    permissao: l.acesso_permissao,
  };
}

export async function listarEquipe(banco: Banco, lojaId: string) {
  return banco.query(`select u.id,u.nome,u.email,m.permissao,m.criado_em from loja_membros m join usuarios u on u.id=m.usuario_id where m.loja_id=$1 order by u.nome`, [lojaId]);
}

export async function adicionarMembro(banco: Banco, lojaId: string, corpo: any) {
  const email = String(corpo?.email ?? '').trim().toLowerCase();
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Informe o e-mail de uma conta Ilook existente.');
  exigir(['PEDIDOS','PRODUTOS','PEDIDOS_E_PRODUTOS'].includes(String(corpo?.permissao)), 'Escolha o acesso aos pedidos, produtos ou ambos.');
  const [u] = await banco.query('select id,email from usuarios where lower(email)=lower($1)', [email]);
  if (!u) throw naoEncontrado('Essa pessoa precisa criar uma conta Ilook antes de ser adicionada à equipe.');
  const [loja] = await banco.query('select dono_id from lojas where id=$1', [lojaId]);
  if (loja?.dono_id === u.id) throw conflito('O dono já tem acesso completo à loja.');
  const [r] = await banco.query(`insert into loja_membros (loja_id,usuario_id,permissao) values ($1,$2,$3) on conflict (loja_id,usuario_id) do update set permissao=excluded.permissao returning permissao`, [lojaId, u.id, corpo.permissao]);
  return { id: u.id, email: u.email, permissao: r.permissao };
}

export async function removerMembro(banco: Banco, lojaId: string, id: string) {
  if (!ehUuid(id)) throw naoEncontrado('Funcionário não encontrado.');
  const [r] = await banco.query('delete from loja_membros where loja_id=$1 and usuario_id=$2 returning usuario_id', [lojaId, id]);
  if (!r) throw naoEncontrado('Funcionário não encontrado.');
}

export async function relatorioLoja(banco: Banco, lojaId: string, inicio?: string, fim?: string) {
  const data = (s?: string) => s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
  const de = data(inicio) ?? new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const ate = data(fim) ?? new Date().toISOString().slice(0, 10);
  exigir(de <= ate, 'O início do período deve ser antes do fim.');
  const args = [lojaId, de, ate];
  const [totais] = await banco.query(`select count(*)::int as pedidos, coalesce(sum(subtotal_centavos-desconto_centavos),0)::bigint as produtos_centavos,
    coalesce(sum(desconto_centavos),0)::bigint as descontos_centavos, coalesce(sum(taxa_entrega_centavos),0)::bigint as entregas_centavos, coalesce(sum(total_centavos),0)::bigint as total_centavos
    from pedidos where not teste and loja_id=$1 and status='ENTREGUE' and entregue_em >= $2::date and entregue_em < ($3::date + interval '1 day')`, args);
  const dias = await banco.query(`select to_char(entregue_em at time zone 'America/Sao_Paulo','YYYY-MM-DD') as dia,count(*)::int as pedidos,
    sum(total_centavos)::bigint as total_centavos from pedidos where not teste and loja_id=$1 and status='ENTREGUE' and entregue_em >= $2::date and entregue_em < ($3::date + interval '1 day')
    group by 1 order by 1`, args);
  const ps = await banco.query(`select itens,subtotal_centavos,desconto_centavos from pedidos where not teste and loja_id=$1 and status='ENTREGUE' and entregue_em >= $2::date and entregue_em < ($3::date + interval '1 day')`, args);
  const produtos = new Map<string,{ nome:string; quantidade:number; vendasCentavos:number }>();
  for (const p of ps) {
    const itens: any[] = Array.isArray(p.itens) ? p.itens : [];
    const valores = itens.map((i) => (Number(i.precoCentavos) || 0) * (Number(i.quantidade) || 0));
    const bruto = valores.reduce((s, v) => s + v, 0);
    let descontoRestante = Math.min(bruto, Number(p.desconto_centavos) || 0);
    for (let indice=0; indice<itens.length; indice++) {
      const i=itens[indice];
      const descontoItem = indice===itens.length-1 ? descontoRestante : (bruto ? Math.min(descontoRestante, Math.floor((Number(p.desconto_centavos)||0)*valores[indice]/bruto)) : 0);
      descontoRestante -= descontoItem;
      const atual = produtos.get(i.produtoId) ?? { nome: i.nome, quantidade: 0, vendasCentavos: 0 };
      atual.quantidade += Number(i.quantidade) || 0;
      atual.vendasCentavos += valores[indice] - descontoItem;
      produtos.set(i.produtoId, atual);
    }
  }
  return { inicio: de, fim: ate, totais, dias, produtos: [...produtos.values()].sort((a,b) => b.quantidade-a.quantidade).slice(0,20) };
}

export async function resumoAdmin(banco: Banco) {
  const [lojas] = await banco.query(`select count(*) filter (where situacao='EM_ANALISE')::int as lojas_em_analise, count(*) filter (where situacao='APROVADA')::int as lojas_ativas from lojas`);
  const [pedidos] = await banco.query(`select count(*) filter (where criado_em >= current_date)::int as pedidos_hoje,
    coalesce(sum(total_centavos) filter (where status='ENTREGUE' and entregue_em >= current_date),0)::bigint as vendas_hoje,
    count(*) filter (where status='PROBLEMA_NA_ENTREGA')::int as pedidos_com_problema from pedidos where not teste`);
  const [financeiro] = await banco.query(`select count(*) filter (where status='A_PAGAR')::int as repasses_pendentes,
    coalesce(sum(valor_centavos) filter (where status='A_PAGAR'),0)::bigint as repasses_centavos from repasses`);
  const [suporte] = await banco.query(`select count(*)::int as pos_venda_abertas from solicitacoes_pos_venda where status='ABERTA'`);
  return { ...lojas, ...pedidos, ...financeiro, ...suporte };
}
