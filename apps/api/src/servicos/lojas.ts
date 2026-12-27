import { CATEGORIAS_LOJA, coordenadaValida, identificarChavePix, lerReais, LIMITE_IMPORTACAO, validarChavePix, validarTitularidadeChavePix } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { conflito, ErroHttp, exigir, naoEncontrado, pedidoInvalido, proibido } from '../erros';
import { cifrar, decifrar, decifrarRecebimento } from '../cofre';
import { lojaPropriaDTO, lojaPublicaDTO, produtoDTO } from './formatos';
import { horarioAberto, validarAgenda } from './horarios';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ehUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Só aparecem para os clientes as lojas aprovadas que já fizeram o pedido teste. */
const VISIVEL = `situacao = 'APROVADA' and ativada_em is not null`;

export async function listarLojas(banco: Banco, categoria?: string, filtros: { abertas?: boolean; retirada?: boolean; freteGratis?: boolean; municipioIbge?: string; modoBusca?: 'LOCAL' | 'NACIONAL'; uf?: string } = {}) {
  if (filtros.municipioIbge && !/^\d{7}$/.test(filtros.municipioIbge)) throw pedidoInvalido('Código de município inválido.');
  const params: unknown[] = [];
  const where = [VISIVEL];
  const filtro = categoria && (CATEGORIAS_LOJA as readonly string[]).includes(categoria);
  if (filtro) { params.push(categoria); where.push(`categoria = $${params.length}`); }
  if (filtros.modoBusca !== 'NACIONAL' && filtros.municipioIbge) {
    params.push(filtros.municipioIbge); where.push(`municipio_ibge = $${params.length}`);
  } else if (filtros.modoBusca === 'NACIONAL' && filtros.uf) {
    params.push(filtros.uf.toUpperCase()); where.push(`upper(endereco->>'uf') = $${params.length}`);
  }
  const linhas = await banco.query(`select * from lojas where ${where.join(' and ')} order by aberta desc, (plano = 'PROFISSIONAL') desc, nome_fantasia`, params);
  const resultado = linhas.map((l) => ({ ...lojaPublicaDTO(l), abertaAgora: horarioAberto(l), entregaNaCidade: filtros.municipioIbge ? l.municipio_ibge === filtros.municipioIbge : null }))
    .filter((l) => !filtros.abertas || l.abertaAgora)
    .filter((l) => !filtros.retirada || l.retiradaHabilitada)
    .filter((l) => !filtros.freteGratis || l.taxaEntregaCentavos === 0);
  if (filtros.modoBusca === 'NACIONAL' && filtros.municipioIbge) {
    resultado.sort((a, b) => Number(b.entregaNaCidade === true) - Number(a.entregaNaCidade === true));
  }
  return resultado;
}

/** Loja aprovada e ativada (que aparece para os clientes), com todos os campos (uso interno). */
export async function lojaVisivel(banco: Banco, id: string): Promise<Linha> {
  if (!ehUuid(id)) throw naoEncontrado('Loja não encontrada.');
  const [l] = await banco.query(`select * from lojas where id = $1 and ${VISIVEL}`, [id]);
  if (!l) throw naoEncontrado('Loja não encontrada.');
  return l;
}

export async function obterLojaPublica(banco: Banco, id: string) {
  if (!ehUuid(id)) throw naoEncontrado('Loja não encontrada.');
  const [l] = await banco.query(`select * from lojas where id = $1 and ${VISIVEL}`, [id]);
  if (!l) throw naoEncontrado('Loja não encontrada.');
  const produtos = await banco.query('select * from produtos where loja_id = $1 order by disponivel desc, nome', [id]);
  const [avaliacao] = await banco.query('select coalesce(round(avg(nota)::numeric,1),0) as media,count(*)::int as total from avaliacoes where loja_id=$1', [id]);
  return { loja: { ...lojaPublicaDTO(l), abertaAgora: horarioAberto(l), notaMedia: Number(avaliacao.media), totalAvaliacoes: avaliacao.total }, produtos: produtos.map(produtoDTO) };
}

export async function obterProdutoPublico(banco: Banco, id: string) {
  if (!ehUuid(id)) throw naoEncontrado('Produto não encontrado.');
  const [p] = await banco.query(
    `select p.* from produtos p join lojas l on l.id = p.loja_id where p.id = $1 and l.${VISIVEL.replace(' and ', ' and l.')}`,
    [id],
  );
  if (!p) throw naoEncontrado('Produto não encontrado.');
  const [l] = await banco.query('select * from lojas where id = $1', [p.loja_id]);
  return { produto: produtoDTO(p), loja: { ...lojaPublicaDTO(l), abertaAgora: horarioAberto(l) } };
}

export async function buscar(banco: Banco, termo: string, filtros: { municipioIbge?: string; modoBusca?: 'LOCAL' | 'NACIONAL' } = {}) {
  const t = (termo ?? '').trim();
  if (t.length < 2) return { lojas: [], produtos: [] };
  if (filtros.municipioIbge && !/^\d{7}$/.test(filtros.municipioIbge)) throw pedidoInvalido('Código de município inválido.');
  const padrao = `%${t.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const args: unknown[] = [padrao];
  const municipio = filtros.municipioIbge;
  const local = filtros.modoBusca !== 'NACIONAL' && !!municipio;
  const ordenarLocal = !!municipio;
  const addMunicipio = () => { args.push(municipio); return `$${args.length}`; };
  const parametroLoja = local || ordenarLocal ? addMunicipio() : '';
  const lojas = await banco.query(
    `select * from lojas where ${VISIVEL} and (nome_fantasia ilike $1 or categoria ilike $1 or descricao ilike $1)
     ${local ? `and municipio_ibge=${parametroLoja}` : ''}
     order by ${ordenarLocal ? `case when municipio_ibge=${parametroLoja} then 0 else 1 end,` : ''} aberta desc, (plano = 'PROFISSIONAL') desc, nome_fantasia limit 20`,
    args,
  );
  const argsProdutos: unknown[] = [padrao];
  if (local || ordenarLocal) argsProdutos.push(municipio);
  const parametroProduto = local || ordenarLocal ? '$2' : '';
  const produtos = await banco.query(
    `select p.*, l.nome_fantasia as loja_nome, l.municipio_ibge as loja_municipio_ibge, l.endereco as loja_endereco from produtos p join lojas l on l.id = p.loja_id
     where l.situacao = 'APROVADA' and l.ativada_em is not null and (p.nome ilike $1 or p.descricao ilike $1)
     ${local ? 'and l.municipio_ibge=$2' : ''}
     order by ${ordenarLocal ? `case when l.municipio_ibge=${parametroProduto} then 0 else 1 end,` : ''} p.disponivel desc, p.nome limit 30`,
    argsProdutos,
  );
  return {
    lojas: lojas.map((l) => ({ ...lojaPublicaDTO(l), abertaAgora: horarioAberto(l), entregaNaCidade: municipio ? l.municipio_ibge === municipio : null })),
    produtos: produtos.map((p) => ({
      ...produtoDTO(p), lojaNome: p.loja_nome, lojaMunicipioIbge: p.loja_municipio_ibge ?? null,
      lojaCidade: p.loja_endereco?.cidade ?? '', lojaUf: p.loja_endereco?.uf ?? '',
      entregaNaCidade: municipio ? p.loja_municipio_ibge === municipio : null,
    })),
  };
}

// ---------------------------------------------------------------- Lojista (só a própria loja)

/** Até existir seleção explícita de filial, a mesma associação deve valer em todas as rotas. */
export async function lojaDoColaborador(banco: Banco, usuarioId: string) {
  const [membro] = await banco.query(
    `select l.*,m.permissao as acesso_permissao,m.usuario_id as acesso_usuario_id
     from loja_membros m join lojas l on l.id=m.loja_id
     where m.usuario_id=$1 order by m.criado_em,m.loja_id limit 1`, [usuarioId]);
  return membro;
}

export async function lojaDoUsuario(banco: Banco, usuarioId: string): Promise<Linha> {
  const [l] = await banco.query('select * from lojas where dono_id = $1', [usuarioId]);
  if (!l) throw proibido('Esta conta não tem loja.');
  return l;
}

async function lojaComEstadoAssinatura(banco: Banco, loja: Linha) {
  const [assinatura] = await banco.query(
    `select id from assinaturas_loja where loja_id = $1 and status <> 'CANCELADA' order by criado_em desc limit 1`,
    [loja.id],
  );
  return { ...lojaPropriaDTO(loja), abertaAgora: horarioAberto(loja), assinaturaTemRecorrencia: !!assinatura };
}

export async function minhaLoja(banco: Banco, usuarioId: string) {
  return lojaComEstadoAssinatura(banco, await lojaDoUsuario(banco, usuarioId));
}

export async function atualizarMinhaLoja(banco: Banco, usuarioId: string, corpo: any) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  const campos: string[] = [];
  const valores: unknown[] = [];
  const definir = (coluna: string, valor: unknown) => {
    valores.push(valor);
    campos.push(`${coluna} = $${valores.length}`);
  };

  if (corpo?.aberta !== undefined) {
    exigir(typeof corpo.aberta === 'boolean', 'Valor inválido para loja aberta.');
    if (corpo.aberta) {
      if (loja.situacao !== 'APROVADA') throw conflito('A loja ainda não foi aprovada.');
      if (loja.assinatura_status !== 'ATIVA') throw conflito('Ative a mensalidade do plano antes de abrir a loja.');
      if (!loja.ativada_em) throw conflito('Faça o pedido teste antes de abrir a loja.');
      const [{ n }] = await banco.query('select count(*)::int as n from produtos where loja_id = $1 and disponivel', [loja.id]);
      if (n === 0) throw conflito('Ative pelo menos um produto antes de abrir a loja.');
    }
    definir('aberta', corpo.aberta);
  }
  if (corpo?.taxaEntregaCentavos !== undefined) {
    const v = corpo.taxaEntregaCentavos;
    exigir(Number.isInteger(v) && v >= 0 && v <= 10000, 'Taxa de entrega entre R$ 0,00 e R$ 100,00.');
    definir('taxa_entrega_centavos', v);
  }
  if (corpo?.acrescimoMaximoEntregadorCentavos !== undefined) {
    const v = corpo.acrescimoMaximoEntregadorCentavos;
    exigir(Number.isInteger(v) && v >= 0 && v <= 1000, 'Acréscimo para o entregador entre R$ 0,00 e R$ 10,00.');
    definir('acrescimo_maximo_entregador_centavos', v);
  }
  if (corpo?.modoTaxa !== undefined) {
    exigir(corpo.modoTaxa === 'FIXA' || corpo.modoTaxa === 'DISTANCIA', 'Escolha taxa fixa ou por distância.');
    definir('modo_taxa', corpo.modoTaxa);
  }
  const numeroEntre = (campo: string, coluna: string, min: number, max: number, inteiro: boolean, msg: string) => {
    if (corpo?.[campo] === undefined) return;
    const v = corpo[campo];
    exigir(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!inteiro || Number.isInteger(v)), msg);
    definir(coluna, inteiro ? v : Math.round(v * 100) / 100);
  };
  numeroEntre('freteBaseCentavos', 'frete_base_centavos', 0, 10000, true, 'Valor base da entrega entre R$ 0,00 e R$ 100,00.');
  numeroEntre('freteKmIncluidos', 'frete_km_incluidos', 0, 50, false, 'Km incluídos entre 0 e 50.');
  numeroEntre('fretePorKmCentavos', 'frete_por_km_centavos', 0, 2000, true, 'Valor por km entre R$ 0,00 e R$ 20,00.');
  numeroEntre('raioEntregaKm', 'raio_entrega_km', 0.5, 50, false, 'Raio de entrega entre 0,5 e 50 km.');
  if (corpo?.localizacao !== undefined) {
    exigir(coordenadaValida(corpo.localizacao), 'Localização inválida.');
    definir('lat', corpo.localizacao.lat);
    definir('lng', corpo.localizacao.lng);
  }
  if (corpo?.ufsAtendidas !== undefined) {
    const ufs = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
    exigir(Array.isArray(corpo.ufsAtendidas) && corpo.ufsAtendidas.length <= 27 && corpo.ufsAtendidas.every((uf: unknown) => typeof uf === 'string' && ufs.includes(uf.toUpperCase())), 'Confira os estados atendidos.');
    definir('ufs_atendidas', [...new Set(corpo.ufsAtendidas.map((uf: string) => uf.toUpperCase()))]);
  }
  if (corpo?.prazoPreparacaoDias !== undefined) {
    exigir(Number.isInteger(corpo.prazoPreparacaoDias) && corpo.prazoPreparacaoDias >= 0 && corpo.prazoPreparacaoDias <= 30, 'O prazo de preparação deve ser de 0 a 30 dias.');
    definir('prazo_preparacao_dias', corpo.prazoPreparacaoDias);
  }
  if (corpo?.entregaPropriaHabilitada !== undefined) {
    exigir(typeof corpo.entregaPropriaHabilitada === 'boolean', 'Escolha se a loja faz entrega própria.');
    definir('entrega_propria_habilitada', corpo.entregaPropriaHabilitada);
  }
  if (corpo?.retiradaHabilitada !== undefined) {
    exigir(typeof corpo.retiradaHabilitada === 'boolean', 'Escolha se a loja aceita retirada.');
    definir('retirada_habilitada', corpo.retiradaHabilitada);
  }
  if (corpo?.horarios !== undefined) {
    exigir(validarAgenda(corpo.horarios), 'Confira os horários de todos os dias da semana.');
    definir('horarios', JSON.stringify(corpo.horarios));
  }
  if (corpo?.tempoMin !== undefined || corpo?.tempoMax !== undefined) {
    const min = corpo.tempoMin ?? loja.tempo_min;
    const max = corpo.tempoMax ?? loja.tempo_max;
    exigir(Number.isInteger(min) && Number.isInteger(max) && min >= 5 && max >= min && max <= 240, 'Tempo de entrega inválido.');
    definir('tempo_min', min);
    definir('tempo_max', max);
  }
  if (!campos.length) return lojaComEstadoAssinatura(banco, loja);
  valores.push(loja.id);
  const [atual] = await banco.query(`update lojas set ${campos.join(', ')} where id = $${valores.length} returning *`, valores);
  return lojaComEstadoAssinatura(banco, atual);
}

function lerProduto(corpo: any, parcial: boolean) {
  const r: Record<string, unknown> = {};
  let variacoesParaEstoque: string[] | undefined;
  if (!parcial || corpo?.variacoes !== undefined) {
    const lista = Array.isArray(corpo?.variacoes) ? corpo.variacoes : [];
    const variacoes: string[] = (lista as unknown[]).map((v: unknown) => String(v).trim()).filter((v: string) => Boolean(v));
    variacoesParaEstoque = variacoes;
    exigir(variacoes.length <= 30 && variacoes.every((v) => v.length <= 20), 'Até 30 opções, com até 20 letras cada.');
    exigir(new Set(variacoes).size === variacoes.length, 'Há opções repetidas.');
    r.variacoes = variacoes;
  }
  if (!parcial || corpo?.nome !== undefined) {
    const nome = String(corpo?.nome ?? '').trim();
    exigir(nome.length >= 2 && nome.length <= 80, 'Informe o nome do produto (2 a 80 letras).');
    r.nome = nome;
  }
  if (!parcial || corpo?.descricao !== undefined) {
    const d = String(corpo?.descricao ?? '').trim();
    exigir(d.length <= 200, 'Descrição com até 200 caracteres.');
    r.descricao = d;
  }
  if (!parcial || corpo?.precoCentavos !== undefined) {
    const v = typeof corpo?.precoCentavos === 'string' ? lerReais(corpo.precoCentavos) : corpo?.precoCentavos;
    exigir(Number.isInteger(v) && v > 0 && v <= 10_000_000, 'Informe o preço.');
    r.preco_centavos = v;
  }
  if (!parcial || corpo?.disponivel !== undefined) {
    r.disponivel = corpo?.disponivel === undefined ? true : corpo.disponivel === true;
  }
  if (!parcial || corpo?.estoqueControlado !== undefined || corpo?.estoque !== undefined) {
    const controlado = corpo?.estoqueControlado === true;
    const mapa = corpo?.estoqueVariacoes && typeof corpo.estoqueVariacoes === 'object' && !Array.isArray(corpo.estoqueVariacoes) ? corpo.estoqueVariacoes : {};
    const porVariacao = controlado && Object.keys(mapa).length > 0;
    const estoque = controlado && !porVariacao ? Number(corpo?.estoque) : null;
    exigir(!controlado || porVariacao || (Number.isInteger(estoque) && Number(estoque) >= 0 && Number(estoque) <= 1_000_000), 'Informe o estoque total ou a quantidade de cada variação.');
    r.estoque_controlado = controlado;
    r.estoque = estoque;
    // Ao voltar ao saldo total, não deixar o checkout consumir um mapa
    // antigo de opções além do novo saldo informado.
    if (!porVariacao) r.estoque_variacoes = '{}';
    if (controlado && (porVariacao ? Object.values(mapa).every((q:any)=>Number(q)===0) : estoque === 0)) r.disponivel = false;
  }
  if (!parcial || corpo?.estoqueVariacoes !== undefined) {
    const orig = corpo?.estoqueVariacoes && typeof corpo.estoqueVariacoes === 'object' && !Array.isArray(corpo.estoqueVariacoes) ? corpo.estoqueVariacoes : {};
    const estoqueVariacoes: Record<string, number> = Object.create(null);
    for (const [nome, quantidade] of Object.entries(orig)) {
      exigir(nome.length <= 20 && Number.isInteger(quantidade) && Number(quantidade) >= 0 && Number(quantidade) <= 1_000_000, 'Confira o estoque de cada variação.');
      estoqueVariacoes[nome] = Number(quantidade);
    }
    if (Object.keys(estoqueVariacoes).length) {
      const opcoes = variacoesParaEstoque ?? [];
      exigir(opcoes.length > 0, 'Cadastre as opções antes de definir o estoque por opção.');
      exigir(opcoes.length === Object.keys(estoqueVariacoes).length && opcoes.every((v) => Object.prototype.hasOwnProperty.call(estoqueVariacoes, v)), 'Informe o estoque de cada opção usando exatamente os mesmos nomes das opções do produto.');
    }
    r.estoque_variacoes = JSON.stringify(estoqueVariacoes);
  }
  if (!parcial || corpo?.codigo !== undefined) {
    const c = String(corpo?.codigo ?? '').trim();
    exigir(c.length <= 40 && /^[\p{L}\p{N} ._\-/]*$/u.test(c), 'Código com até 40 letras, números, espaço, ponto, traço ou barra.');
    r.codigo = c || null;
  }
  const medida = (entrada: string, coluna: string, minimo: number, maximo: number, inteiro: boolean) => {
    if (parcial && corpo?.[entrada] === undefined) return;
    const bruto = corpo?.[entrada];
    if (bruto == null || bruto === '') { r[coluna] = null; return; }
    const valor = typeof bruto === 'string' ? Number(bruto.replace(',', '.')) : bruto;
    const campo = entrada === 'pesoGramas' ? 'o peso em gramas' : `a medida ${entrada.replace('Cm', '')} em centímetros`;
    exigir(typeof valor === 'number' && Number.isFinite(valor) && valor >= minimo && valor <= maximo && (!inteiro || Number.isInteger(valor)), `Confira ${campo}.`);
    r[coluna] = inteiro ? valor : Math.round(valor * 100) / 100;
  };
  medida('pesoGramas', 'peso_gramas', 1, 100000, true);
  medida('alturaCm', 'embalagem_altura_cm', 0.1, 300, false);
  medida('larguraCm', 'embalagem_largura_cm', 0.1, 300, false);
  medida('comprimentoCm', 'embalagem_comprimento_cm', 0.1, 300, false);
  return r;
}

/** Produto da própria loja: com o código interno (SKU), que o cliente não vê. */
const meuProdutoDTO = (p: Linha) => ({ ...produtoDTO(p), codigo: p.codigo ?? '' });

const codigoRepetido = (e: any) => e?.code === '23505' && String(e?.detail ?? e?.message ?? '').includes('codigo');

export async function meusProdutos(banco: Banco, usuarioId: string) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return meusProdutosDaLoja(banco, loja.id);
}

export async function meusProdutosDaLoja(banco: Banco, lojaId: string) {
  return (await banco.query('select * from produtos where loja_id=$1 order by criado_em', [lojaId])).map(meuProdutoDTO);
}

/**
 * IMPORTAÇÃO EM LOTE (planilha). `simular: true` só mostra o que vai acontecer. Cada produto é conferido
 * com as mesmas regras do cadastro um a um; os que têm erro ficam de fora e voltam na lista de erros.
 * Produto com o mesmo código (ou, sem código, com o mesmo nome) é atualizado em vez de duplicado.
 */
export async function importarProdutos(banco: Banco, usuarioId: string, corpo: any) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return importarProdutosDaLoja(banco, loja.id, corpo);
}

export async function importarProdutosDaLoja(banco: Banco, lojaId: string, corpo: any) {
  const lista = Array.isArray(corpo?.produtos) ? corpo.produtos : null;
  exigir(!!lista && lista.length > 0, 'Mande a lista de produtos.');
  exigir(lista!.length <= LIMITE_IMPORTACAO, `Importe até ${LIMITE_IMPORTACAO} produtos de cada vez.`);
  // Caminho frequente do ERP. Não transportar o catálogo inteiro a cada lote.
  const codigos = lista!.map((p:any)=>String(p?.codigo ?? '').trim().toLowerCase());
  const porSku = codigos.every((c:string)=>/^[a-z0-9 ._/-]+$/.test(c));
  const existentes = await banco.query(`select id,nome,codigo,estoque_variacoes from produtos where loja_id=$1
    ${porSku ? 'and codigo is not null and lower(codigo)=any($2::text[])' : ''}`, porSku ? [lojaId,codigos] : [lojaId]);
  const grades = new Map(existentes.map(p=>[p.id,Object.keys(p.estoque_variacoes)]));
  const porCodigo = new Map(existentes.filter((p) => p.codigo).map((p) => [String(p.codigo).toLowerCase(), p.id as string]));
  const porNome = new Map<string, string | null>();
  for (const produto of existentes) {
    const nome = String(produto.nome).toLowerCase();
    porNome.set(nome, porNome.has(nome) ? null : produto.id);
  }

  const vistos = new Set<string>();
  const itens = lista!.map((bruto: any, indice: number) => {
    try {
      const p = lerProduto(bruto, false);
      exigir(bruto.estoqueControlado === undefined || typeof bruto.estoqueControlado === 'boolean', 'Confira o controle de estoque.');
      exigir(bruto.estoqueControlado === true || (bruto.estoque == null && !Object.keys(bruto.estoqueVariacoes ?? {}).length), 'Confirme o controle de estoque antes de importar quantidades.');
      if (!p.codigo) exigir(porNome.get(String(p.nome).toLowerCase()) !== null, 'Mais de um produto com esse nome. Informe o código.');
      const chave = p.codigo ? `c:${String(p.codigo).toLowerCase()}` : `n:${String(p.nome).toLowerCase()}`;
      exigir(!vistos.has(chave), p.codigo ? `Código ${p.codigo} repetido na planilha.` : 'Produto repetido na planilha.');
      vistos.add(chave);
      const id = (p.codigo && porCodigo.get(String(p.codigo).toLowerCase())) || (!p.codigo ? porNome.get(String(p.nome).toLowerCase()) : undefined);
      if (id) {
        exigir(!p.estoque_controlado || grades.get(id)!.every(k=>Object.hasOwn(bruto.estoqueVariacoes ?? {},k)), 'Importe a quantidade de cada opção. Um saldo total ou incompleto apagaria a grade.');
        exigir(!vistos.has('id:'+id), 'Duas linhas alterariam o mesmo produto. Confira nome e código.');
        vistos.add('id:'+id);
      }
      return { indice, p, id: id ?? null, acao: id ? ('ATUALIZAR' as const) : ('CRIAR' as const) };
    } catch (e) {
      return { indice, erro: e instanceof ErroHttp ? e.message : 'Linha inválida.', acao: 'ERRO' as const };
    }
  });
  const resumo = {
    criar: itens.filter((i: any) => i.acao === 'CRIAR').length,
    atualizar: itens.filter((i: any) => i.acao === 'ATUALIZAR').length,
    erros: itens.filter((i: any) => i.acao === 'ERRO').map((i: any) => ({ indice: i.indice, erro: i.erro })),
    acoes: itens.map((i: any) => i.acao),
  };
  if (corpo?.simular === true) return { simulado: true, ...resumo };

  try {
    await banco.transacao(async (tx) => {
      const alterados = itens.flatMap((i: any) => i.id && (i.p.estoque_controlado || lista![i.indice].variacoes !== undefined) ? [i.id] : []);
      if (alterados.length) await protegerReservas(tx, lojaId, ...alterados);
      for (const i of itens as any[]) {
        if (i.acao === 'CRIAR') {
          await tx.query(
            `insert into produtos (loja_id, nome, descricao, preco_centavos, disponivel, variacoes, codigo, estoque_controlado, estoque, estoque_variacoes,peso_gramas,embalagem_altura_cm,embalagem_largura_cm,embalagem_comprimento_cm)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
            [lojaId, i.p.nome, i.p.descricao, i.p.preco_centavos, i.p.disponivel, i.p.variacoes, i.p.codigo, i.p.estoque_controlado, i.p.estoque, i.p.estoque_variacoes, i.p.peso_gramas, i.p.embalagem_altura_cm, i.p.embalagem_largura_cm, i.p.embalagem_comprimento_cm],
          );
        } else if (i.acao === 'ATUALIZAR') {
          // A planilha antiga mandava false, null e {} até quando não havia coluna de saldo.
          // Somente uma reposição explícita pode substituir um inventário controlado.
          const linha = lista![i.indice];
          const repor = i.p.estoque_controlado === true;
          const [alterado] = await tx.query(
            `update produtos set nome=$3, descricao=coalesce($4,descricao), preco_centavos=$5,
               variacoes=case when estoque_controlado and not $9 then variacoes else coalesce($7,variacoes) end,
               codigo=coalesce($8,codigo), estoque_controlado=estoque_controlado or $9,
               estoque=case when $9 then $10 else estoque end,
               estoque_variacoes=case when $9 then $11::jsonb else estoque_variacoes end,
               peso_gramas=coalesce($12,peso_gramas), embalagem_altura_cm=coalesce($13,embalagem_altura_cm),
               embalagem_largura_cm=coalesce($14,embalagem_largura_cm), embalagem_comprimento_cm=coalesce($15,embalagem_comprimento_cm),
               disponivel=case when estoque_controlado and not $9 then disponivel else coalesce($6,disponivel) end,
               pausado_por_estoque=case when $9 then false else pausado_por_estoque end,
               atualizado_em=now() where id=$1 and loja_id=$2
               and (not $9 or $11::jsonb ?& array(select jsonb_object_keys(estoque_variacoes)))
               returning id`,
            [i.id, lojaId, i.p.nome, i.p.descricao || null, i.p.preco_centavos,
              repor || linha.disponivel !== undefined ? i.p.disponivel : null, linha.variacoes?.length ? i.p.variacoes : null,
              i.p.codigo, repor, i.p.estoque, i.p.estoque_variacoes, i.p.peso_gramas, i.p.embalagem_altura_cm,
              i.p.embalagem_largura_cm, i.p.embalagem_comprimento_cm],
          );
          if (!alterado) throw conflito('Este produto tem estoque por opção. Importe as quantidades por opção ou edite o produto individualmente.');
        }
      }
    });
  } catch (e) {
    if (codigoRepetido(e)) throw conflito('Dois produtos ficariam com o mesmo código. Confira a coluna de código.');
    throw e;
  }
  return { simulado: false, ...resumo };
}

export async function criarProduto(banco: Banco, usuarioId: string, corpo: unknown) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return criarProdutoNaLoja(banco, loja.id, corpo);
}

export async function criarProdutoNaLoja(banco: Banco, lojaId: string, corpo: unknown) {
  const p = lerProduto(corpo, false);
  try {
    const [novo] = await banco.query(
      `insert into produtos (loja_id,nome,descricao,preco_centavos,disponivel,variacoes,codigo,estoque_controlado,estoque,estoque_variacoes,peso_gramas,embalagem_altura_cm,embalagem_largura_cm,embalagem_comprimento_cm)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning *`,
      [lojaId, p.nome, p.descricao, p.preco_centavos, p.disponivel, p.variacoes, p.codigo, p.estoque_controlado, p.estoque, p.estoque_variacoes, p.peso_gramas, p.embalagem_altura_cm, p.embalagem_largura_cm, p.embalagem_comprimento_cm],
    );
    return meuProdutoDTO(novo);
  } catch (e) {
    if (codigoRepetido(e)) throw conflito('Já existe um produto com este código.');
    throw e;
  }
}

// Mesma ordem de trava da reserva. Substituir o saldo absoluto enquanto uma
// unidade está retida permitiria revendê-la e depois devolvê-la em dobro.
async function protegerReservas(tx: Banco, lojaId: string, ...ids: string[]) {
  const bloqueados = await tx.query('select id from produtos where id=any($1::uuid[]) and loja_id=$2 order by id for update', [ids, lojaId]);
  if (bloqueados.length !== new Set(ids).size) throw naoEncontrado('Produto não encontrado.');
  const [r] = await tx.query('select 1 from reservas where produto_id=any($1::uuid[]) and ativa limit 1', [ids]);
  if (r) throw conflito('Há peças reservadas para experimentar. Conclua as reservas antes de alterar o estoque, as opções ou remover este produto.');
  const [pedido] = await tx.query(`select 1 from pedidos p where p.loja_id=$1 and not p.teste
    and p.status not in ('CANCELADO','RECUSADO','PAGAMENTO_RECUSADO','ENTREGUE')
    and exists(select 1 from jsonb_array_elements(p.itens) item where item->>'produtoId'=any($2::text[])) limit 1`,[lojaId,ids]);
  if (pedido) throw conflito('Há unidades comprometidas em pedido aberto. Finalize o pedido antes de substituir o saldo ou a grade.');
}

export async function atualizarProduto(banco: Banco, usuarioId: string, produtoId: string, corpo: unknown) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return atualizarProdutoNaLoja(banco, loja.id, produtoId, corpo);
}

export async function atualizarProdutoNaLoja(banco: Banco, lojaId: string, produtoId: string, corpo: unknown) {
  if (!ehUuid(produtoId)) throw naoEncontrado('Produto não encontrado.');
  const p = lerProduto(corpo, true);
  const colunas = Object.keys(p);
  if (!colunas.length) throw pedidoInvalido('Nada para mudar.');
  const sets = colunas.map((c, i) => `${c} = $${i + 3}`).join(', ');
  let atual: Linha | undefined;
  try {
    atual = await banco.transacao(async (tx) => {
      if (colunas.some(c => c === 'variacoes' || c.startsWith('estoque'))) await protegerReservas(tx, lojaId, produtoId);
      const [alterado] = await tx.query(`update produtos set ${sets}, atualizado_em = now() where id = $1 and loja_id = $2 returning *`, [
        produtoId, lojaId, ...colunas.map((c) => p[c]),
      ]);
      if (!alterado) throw naoEncontrado('Produto não encontrado.');
      const quantidades = Object.values(alterado.estoque_variacoes ?? {});
      const comSaldo = !alterado.estoque_controlado ||
        (quantidades.length ? quantidades.some(q=>Number(q)>0) : Number(alterado.estoque)>0);
      // A decisão manual de ocultar a peça continua valendo na devolução.
      // A reativação por reposição precisa ocorrer antes de soltar a trava.
      const ocultar = p.disponivel === false && p.estoque_controlado === undefined;
      if (alterado.pausado_por_estoque && (comSaldo || ocultar)) {
        const [ajustado] = await tx.query('update produtos set disponivel=$2,pausado_por_estoque=false where id=$1 returning *',[alterado.id,!ocultar]);
        return ajustado;
      }
      if (!comSaldo && alterado.disponivel) throw conflito('Reponha o estoque antes de ativar o produto.');
      return alterado;
    });
  } catch (e) {
    if (codigoRepetido(e)) throw conflito('Já existe um produto com este código.');
    throw e;
  }
  return meuProdutoDTO(atual);
}

export async function removerProduto(banco: Banco, usuarioId: string, produtoId: string) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return removerProdutoDaLoja(banco, loja.id, produtoId);
}

export async function removerProdutoDaLoja(banco: Banco, lojaId: string, produtoId: string) {
  if (!ehUuid(produtoId)) throw naoEncontrado('Produto não encontrado.');
  const r = await banco.transacao(async (tx) => {
    await protegerReservas(tx, lojaId, produtoId);
    return tx.query('delete from produtos where id = $1 and loja_id = $2 returning id, foto_id', [produtoId, lojaId]);
  });
  if (!r.length) throw naoEncontrado('Produto não encontrado.');
  // A foto do produto apagado não é usada em mais nada.
  if (r[0].foto_id) await banco.query('delete from imagens where id = $1', [r[0].foto_id]);
}

// ---------------------------------------------------------------- Administração

export async function listarLojasAdmin(banco: Banco, situacao?: string) {
  const ok = ['EM_ANALISE', 'APROVADA', 'REPROVADA'].includes(situacao ?? '');
  const linhas = await banco.query(`select * from lojas ${ok ? 'where situacao = $1' : ''} order by criado_em`, ok ? [situacao] : []);
  return linhas.map(lojaPropriaDTO);
}

export async function decidirLoja(banco: Banco, lojaId: string, aprovar: boolean, motivo?: string) {
  if (!ehUuid(lojaId)) throw naoEncontrado('Loja não encontrada.');
  if (!aprovar) exigir(motivo && motivo.trim().length >= 5, 'Escreva o motivo da reprovação.');
  if (aprovar) {
    const [atual] = await banco.query('select documento, recebimento from lojas where id = $1', [lojaId]);
    if (!atual) throw naoEncontrado('Loja não encontrada.');
    const destino = decifrarRecebimento<{ tipo?: string; chave?: string }>(atual.recebimento);
    if (destino.tipo === 'PIX') {
      const validacao = validarTitularidadeChavePix(destino.chave ?? '', String(decifrar(atual.documento)));
      if (!validacao.ok) throw conflito(validacao.erro ?? 'Confira a chave Pix e o titular antes de aprovar a loja.');
    }
  }
  const [l] = await banco.query(
    `update lojas set situacao = $2, motivo_reprovacao = $3,
       pix_validado_em = case when $2 = 'APROVADA' and recebimento->>'tipo' = 'PIX' then now() else pix_validado_em end
     where id = $1 returning *`,
    [lojaId, aprovar ? 'APROVADA' : 'REPROVADA', aprovar ? null : motivo!.trim()],
  );
  if (!l) throw naoEncontrado('Loja não encontrada.');
  return lojaPropriaDTO(l);
}

/** O lojista informa ou troca a chave Pix. Toda alteração invalida a conferência anterior. */
export async function atualizarChavePix(banco: Banco, usuarioId: string, chave: unknown) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  exigir(typeof chave === 'string', 'Informe uma chave Pix.');
  const valor = chave.trim();
  const formato = validarChavePix(valor);
  if (!formato.ok) throw pedidoInvalido(formato.erro);
  const titular = validarTitularidadeChavePix(valor, String(decifrar(loja.documento)));
  if (!titular.ok) throw pedidoInvalido(titular.erro);
  const tipoChave = identificarChavePix(valor)!;
  const [atual] = await banco.query(
    `update lojas set recebimento = jsonb_build_object('tipo', 'PIX', 'chave', $2, 'tipoChave', $3), pix_validado_em = null
     where id = $1 returning *`,
    [loja.id, cifrar(valor), tipoChave],
  );
  return lojaPropriaDTO(atual);
}

export async function lojasComPixPendente(banco: Banco) {
  const linhas = await banco.query(`select * from lojas where recebimento->>'tipo' = 'PIX' and pix_validado_em is null order by criado_em`);
  return linhas.map(lojaPropriaDTO);
}

export async function validarPixDaLoja(banco: Banco, lojaId: string) {
  if (!ehUuid(lojaId)) throw naoEncontrado('Loja não encontrada.');
  const [loja] = await banco.query('select * from lojas where id = $1', [lojaId]);
  if (!loja) throw naoEncontrado('Loja não encontrada.');
  const destino = decifrarRecebimento<{ tipo?: string; chave?: string }>(loja.recebimento);
  if (destino.tipo !== 'PIX') throw conflito('A loja ainda não informou uma chave Pix.');
  const validacao = validarTitularidadeChavePix(destino.chave ?? '', String(decifrar(loja.documento)));
  if (!validacao.ok) throw conflito(validacao.erro);
  const [atual] = await banco.query('update lojas set pix_validado_em = now() where id = $1 returning *', [lojaId]);
  return lojaPropriaDTO(atual);
}
