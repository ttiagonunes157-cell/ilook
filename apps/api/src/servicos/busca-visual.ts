import type { FastifyInstance, FastifyRequest } from 'fastify';
import { coordenadaValida, distanciaMetros, type Coordenada } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { ErroHttp, exigir } from '../erros';
import { Limitador } from '../limites';
import { afinidade, extrairVisual, VERSAO_VISUAL } from './descritor-visual';
import { produtoDTO } from './formatos';
import { municipioPorCodigo } from './geografia';
import { horarioAberto } from './horarios';
import { lerImagem } from './imagens';

export const LIMIAR_VISUAL = 0.73;
const LIMITE = 36;
const TIPOS: [string, RegExp][] = [
  ['Camisetas e blusas', /\b(camisetas?|camisas?|blusas?|tops?|croppeds?|regatas?|polos?|t-shirts?)\b/],
  ['Calças', /\b(calcas?|pantalonas?|leggings?|joggers?)\b/],
  ['Shorts e bermudas', /\b(shorts?|bermudas?|shorts-saia)\b/],
  ['Vestidos e saias', /\b(vestidos?|saias?|macacoes|macacao)\b/],
  ['Casacos', /\b(jaquetas?|moletons?|casacos?|blazers?|coletes?|cardigas?|sobretudos?|sueter(?:es)?|pulover(?:es)?|pullover(?:s)?)\b/],
  ['Calçados', /\b(tenis|botas?|sapatos?|sandalias?|sapatilhas?|chinelos?|mocassins?|rasteiras?|scarpins?)\b/],
  ['Acessórios', /\b(bolsas?|mochilas?|cintos?|bones?|chapeus?|oculos|brincos?|colares?|relogios?|carteiras?|aneis|anel)\b/],
];
const categorias = [...TIPOS.map(([c]) => c), 'Outras peças'];
const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
function rotulo(p: Linha) {
  const titulo = normalizar(p.nome);
  const tipo = TIPOS.find(([, padrao]) => padrao.test(titulo));
  const categoria = tipo?.[0] ?? (p.setor === 'Calçados' ? 'Calçados' : p.setor === 'Ótica' ? 'Acessórios' : 'Outras peças');
  const estilo = titulo.match(/\b(casual|social|esportiv[ao]|oversized?|vintage|streetwear|alfaiataria|fitness|boho|jeans|cargo)\b/)?.[0];
  return { categoria, estilo, tipo: tipo?.[1].exec(titulo)?.[0] };
}

async function indexar(banco: Banco, limite: number, municipio?: string) {
  // Nunca importar fotos pessoais, logos, documentos ou capas. Primeiro busca só IDs,
  // depois processa uma imagem de cada vez para limitar memória em hospedagem pequena.
  const pendentes = await banco.query(
    `select p.foto_id from produtos p join lojas l on l.id=p.loja_id
      left join indice_visual v on v.foto_id=p.foto_id and v.versao=$1
      where p.foto_id is not null and v.foto_id is null and not l.ficticia
        and l.situacao='APROVADA' and l.ativada_em is not null
        and ($2::text is null or l.municipio_ibge=$2)
      order by p.atualizado_em desc, p.id limit $3`,
    [VERSAO_VISUAL, municipio ?? null, limite + 1],
  );
  for (const { foto_id } of pendentes.slice(0, limite)) {
    const [img] = await banco.query(
      'select i.bytes from imagens i join produtos p on p.foto_id=i.id and p.loja_id=i.loja_id where i.id=$1', [foto_id]);
    if (!img) continue;
    let vetor: Buffer | null = null;
    try {
      vetor = (await extrairVisual(Buffer.from(img.bytes))).vetor;
    } catch (erro) {
      if (!(erro instanceof ErroHttp && erro.status === 400)) throw erro;
      // Um item antigo inválido não deve bloquear o restante da fila.
    }
    await banco.query(
      `insert into indice_visual (foto_id, versao, vetor)
       select id, $2, $3 from imagens where id=$1
       on conflict (foto_id) do update set versao=excluded.versao, vetor=excluded.vetor, indexada_em=now()
       where indice_visual.versao < excluded.versao`, [foto_id, VERSAO_VISUAL, vetor]);
  }
  return pendentes.length > limite;
}

const indexando = new WeakSet<Banco>();
export async function rotinaBuscaVisual(banco: Banco) {
  if (indexando.has(banco)) return;
  indexando.add(banco);
  try {
    await indexar(banco, 24);
    await banco.query("delete from buscas_visuais_diarias where dia < current_date - 90");
  } finally {
    indexando.delete(banco);
  }
}

type Filtros = {
  municipioIbge: string;
  precoMaximoCentavos?: number;
  tamanho?: string;
  categoria?: string;
  ponto?: Coordenada;
  raioKm?: number;
  modalidade?: 'RETIRADA' | 'ENTREGA_PROPRIA' | 'TRANSPORTADORA';
};
function filtros(corpo: unknown): Filtros {
  exigir(!!corpo && typeof corpo === 'object' && !Array.isArray(corpo), 'Confira os dados da pesquisa.');
  const f = corpo as Filtros;
  exigir(!!municipioPorCodigo(f.municipioIbge), 'Escolha uma cidade válida para procurar fotos.');
  if (f.precoMaximoCentavos !== undefined) exigir(Number.isInteger(f.precoMaximoCentavos) && f.precoMaximoCentavos > 0 &&
    f.precoMaximoCentavos <= 2_147_483_647, 'Confira o preço máximo.');
  if (f.categoria !== undefined) exigir(categorias.includes(f.categoria), 'Escolha uma categoria válida.');
  if (f.tamanho !== undefined) exigir(typeof f.tamanho === 'string' && f.tamanho.trim().length > 0 && f.tamanho.length <= 60, 'Tamanho inválido.');
  if (f.ponto !== undefined) exigir(coordenadaValida(f.ponto), 'Posição inválida.');
  if (f.raioKm !== undefined) exigir(!!f.ponto && Number.isFinite(f.raioKm) && f.raioKm > 0 && f.raioKm <= 100, 'Escolha uma distância usando o GPS.');
  if (f.modalidade !== undefined) exigir(['RETIRADA', 'ENTREGA_PROPRIA', 'TRANSPORTADORA'].includes(f.modalidade), 'Modalidade inválida.');
  return f;
}

function opcoesEmEstoque(p: Linha) {
  const opcoes: string[] = p.variacoes;
  if (!p.estoque_controlado) return opcoes;
  return opcoes.filter((v) => Number(Object.hasOwn(p.estoque_variacoes, v) ? p.estoque_variacoes[v] : p.estoque) > 0);
}

// O catálogo aceita tamanhos isolados e variações compostas, como "M • Preto".
// Evita aceitar "M" só por ser uma das letras de "Vermelho".
function correspondeOpcao(rotulo: string, tamanho: string) {
  const opcao = normalizar(rotulo);
  return opcao === tamanho || opcao.split(/\s*[•·/|,–—-]\s*/).includes(tamanho);
}

function candidato(p: Linha, f: Filtros, vetor: Buffer, horarios: Map<string,boolean>) {
  const info = rotulo(p);
  if (f.categoria && info.categoria !== f.categoria) return null;
  const disponiveis = opcoesEmEstoque(p);
  const opcoes = f.tamanho ? disponiveis.filter(v => correspondeOpcao(v,f.tamanho!)) : disponiveis;
  if (p.estoque_controlado && (p.variacoes.length ? !opcoes.length : !(Number(p.estoque) > 0))) return null;
  if (f.tamanho && !opcoes.length) return null;
  const metros = f.ponto && coordenadaValida(p) ? distanciaMetros(f.ponto, p) : null;
  if (f.raioKm && (metros === null || metros > f.raioKm * 1000)) return null;
  const modalidades: string[] = [];
  if (p.retirada_habilitada) modalidades.push('RETIRADA');
  if (p.entrega_propria_habilitada) modalidades.push('ENTREGA_PROPRIA');
  if (p.envio && p.peso_gramas && p.embalagem_altura_cm && p.embalagem_largura_cm && p.embalagem_comprimento_cm) modalidades.push('TRANSPORTADORA');
  if (f.modalidade && !modalidades.includes(f.modalidade)) return null;
  const visual = afinidade(vetor, p.vetor);
  const aberta = horarios.get(p.loja_id) ?? horarioAberto(p);
  horarios.set(p.loja_id,aberta);
  // Preferências comerciais só desempatarão peças visualmente próximas.
  const nota = visual + (aberta ? 0.015 : 0) + (modalidades.length ? 0.005 : 0) + (metros !== null ? 0.015 / (1 + metros / 1500) : 0);
  return { nota, visual, info, item: {
    produto: produtoDTO(p), lojaNome: p.loja_nome as string, aberta, opcoes, categoria: info.categoria,
    distanciaMetros: metros, modalidades,
  } };
}
type Candidato = NonNullable<ReturnType<typeof candidato>>;

async function ordenar(banco: Banco, f: Filtros, vetor: Buffer) {
  const melhores: Candidato[] = [];
  const horarios = new Map<string,boolean>();
  if (f.tamanho) f = {...f,tamanho:normalizar(f.tamanho)};
  let cursor: string | null = null;
  const uf = municipioPorCodigo(f.municipioIbge)!.uf;
  // São lidos apenas os descritores e dados comerciais, em lotes com memória limitada.
  // O cursor evita pular um item se outro produto deixar de estar disponível.
  for (;;) {
    const linhas: Linha[] = await banco.query(
      `select p.*, l.nome_fantasia as loja_nome, l.aberta, l.horarios, l.lat, l.lng, l.categoria as setor,
          l.retirada_habilitada, l.entrega_propria_habilitada,
          (l.melhor_envio_conectado and $5=any(l.ufs_atendidas)) as envio, v.vetor
         from produtos p join lojas l on l.id=p.loja_id
         join indice_visual v on v.foto_id=p.foto_id and v.versao=$1 and v.vetor is not null
         where l.municipio_ibge=$2 and l.situacao='APROVADA' and l.ativada_em is not null
           and l.assinatura_status='ATIVA' and not l.ficticia and p.disponivel
           and ($3::integer is null or p.preco_centavos <= $3) and ($4::uuid is null or p.id>$4)
         order by p.id limit 192`, [VERSAO_VISUAL, f.municipioIbge, f.precoMaximoCentavos ?? null, cursor, uf]);
    for (const p of linhas) {
      const c = candidato(p, f, vetor, horarios);
      if (c) melhores.push(c);
    }
    melhores.sort((a, b) => Number(b.visual >= LIMIAR_VISUAL) - Number(a.visual >= LIMIAR_VISUAL) ||
      b.nota - a.nota || a.item.produto.precoCentavos - b.item.produto.precoCentavos);
    melhores.splice(LIMITE);
    if (linhas.length < 192) break;
    cursor = linhas.at(-1)!.id;
  }
  return melhores;
}

export async function buscarPorFoto(banco: Banco, corpo: unknown, motor = extrairVisual) {
  const f = filtros(corpo);
  const { bytes } = lerImagem(corpo);
  let analise;
  try {
    analise = await motor(bytes, true);
  } catch (erro) {
    if (erro instanceof ErroHttp) throw erro;
    throw new ErroHttp(503, 'A busca por imagem está indisponível agora. Tente de novo ou busque pelo nome.');
  } finally {
    bytes.fill(0);
  }
  const indexacaoPendente = await indexar(banco, 6, f.municipioIbge);
  const itens = await ordenar(banco, f, analise.vetor);
  const semelhantes = itens.filter((c) => c.visual >= LIMIAR_VISUAL);
  const alternativas = semelhantes.length ? [] : itens.slice(0, 6);
  const melhor = semelhantes[0];
  // O rótulo é uma inferência pelo vizinho mais parecido do catálogo, sempre opcional.
  const pista = melhor?.visual >= 0.84 && melhor.info.categoria !== 'Outras peças' ? melhor.info : null;
  await banco.query(
    `insert into buscas_visuais_diarias (dia, consultas, sem_semelhantes) values (current_date,1,$1)
       on conflict (dia) do update set consultas=buscas_visuais_diarias.consultas+1,
       sem_semelhantes=buscas_visuais_diarias.sem_semelhantes+excluded.sem_semelhantes`, [semelhantes.length ? 0 : 1]);
  return {
    caracteristicas: { cor: analise.cor, textura: analise.textura, formato: analise.formato, pista },
    regioes: analise.regioes, categorias, indexacaoPendente,
    resultados: semelhantes.map((c) => c.item), alternativas: alternativas.map((c) => c.item),
  };
}

export function registrarBuscaVisual(app: FastifyInstance, { banco, logado }: {
  banco: Banco; logado: (req: FastifyRequest) => Linha;
}) {
  const porIp = new Limitador(60, 60_000), porConta = new Limitador(20, 60_000);
  let emCurso = 0;
  app.post('/busca/foto', {
    bodyLimit: 2_100_000,
    onRequest: async (req) => {
      if (!porIp.tentar(req.ip)) throw new ErroHttp(429, 'Muitas pesquisas. Aguarde um minuto.');
    },
  }, async (req) => {
    const conta = logado(req);
    if (!porConta.tentar(conta.id)) throw new ErroHttp(429, 'Aguarde um minuto para pesquisar outra foto.');
    if (emCurso >= 3) throw new ErroHttp(503, 'A busca está ocupada. Tente novamente em alguns segundos.');
    emCurso++;
    try {
      return await buscarPorFoto(banco, req.body);
    } finally {
      req.rawBody = null;
      req.body = null;
      emCurso--;
    }
  });
}
