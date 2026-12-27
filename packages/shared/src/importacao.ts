/**
 * IMPORTAÇÃO DE PRODUTOS por planilha, para lojas grandes: a loja copia as colunas do Excel ou do Google
 * Planilhas e cola (vira texto separado por tabulação), ou manda um arquivo CSV (com ; ou ,).
 * Aceita cabeçalhos com nomes diferentes ("Produto", "Preço de venda", "SKU"...) e junta numa peça só
 * as linhas do mesmo produto em tamanhos ou cores diferentes (a "grade"): uma foto vale para todas.
 */

export type ProdutoImportado = {
  /** Linhas da planilha que formaram este produto (1 = primeira linha de dados). */
  linhas: number[];
  codigo: string;
  nome: string;
  precoCentavos: number | null;
  descricao: string;
  variacoes: string[];
  disponivel: boolean;
  estoqueControlado?: boolean;
  estoque?: number | null;
  estoqueVariacoes?: Record<string, number>;
  /** Problema que impede importar este produto. */
  erro?: string;
};

export type ResultadoPlanilha = {
  produtos: ProdutoImportado[];
  /** Qual coluna da planilha virou cada campo (para mostrar à loja). */
  colunas: Partial<Record<Campo, string>>;
  avisos: string[];
};

export type CampoPlanilha = 'codigo' | 'nome' | 'preco' | 'descricao' | 'opcoes' | 'cor' | 'disponivel';
type Campo=CampoPlanilha;

export const LIMITE_IMPORTACAO = 1000;

const SINONIMOS: Record<Campo, string[]> = {
  codigo: ['codigo', 'cod', 'sku', 'ref', 'referencia', 'codigo de barras', 'ean', 'gtin', 'codigo do produto', 'id'],
  nome: ['nome', 'produto', 'nome do produto', 'item', 'titulo', 'descricao do produto'],
  preco: ['preco', 'valor', 'preco de venda', 'preco venda', 'valor de venda', 'pv', 'preco unitario', 'valor unitario'],
  descricao: ['descricao', 'detalhes', 'observacao', 'obs', 'descricao curta'],
  opcoes: ['opcoes', 'tamanho', 'tamanhos', 'variacao', 'variacoes', 'grade', 'numeracao', 'numero'],
  cor: ['cor','cores','color'],
  disponivel: ['estoque', 'qtd', 'quantidade', 'saldo','disponivel', 'ativo', 'situacao', 'status'],
};

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Divide o texto em linhas e colunas, respeitando aspas ("Camiseta; azul"). */
function celulas(texto: string): string[][] {
  const limpo = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const primeira = limpo.split('\n').find((l) => l.trim()) ?? '';
  const fora = primeira.replace(/"(?:[^"]|"")*"/g,'');
  const sep = fora.includes('\t') ? '\t' : (fora.match(/;/g)?.length ?? 0) >= (fora.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i];
    if (aspas) {
      if (c === '"' && limpo[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"' && campo === '') aspas = true;
    else if (c === sep) {
      linha.push(campo);
      campo = '';
    } else if (c === '\n') {
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  if (aspas) throw new Error('A planilha contém aspas sem fechamento.');
  if (campo !== '' || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.map((l) => l.map((c) => c.trim())).filter((l) => l.some((c) => c !== ''));
}

/** "R$ 1.234,56", "49,90", "49.90", "1234" → centavos. Vazio ou texto → null. */
export function lerPreco(texto: string): number | null {
  let t = (texto ?? '').replace(/R\$|\s/gi, '');
  if (!t) return null;
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (t.includes(',')) {
    t = t.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, ''); // "1.234" é mil duzentos e trinta e quatro
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

function lerDisponivel(texto: string): boolean {
  const t = normalizar(texto);
  if (!t) return true;
  if (/^-?\d+([.,]\d+)?$/.test(texto.trim())) return Number(texto.replace(',', '.')) > 0; // estoque
  return !['nao', 'n', 'inativo', 'indisponivel', 'esgotado', 'false', 'pausado', 'sem estoque'].includes(t);
}

const separarOpcoes = (texto: string) =>
  texto
    .split(/[,;/|]/)
    .map((o) => o.trim())
    .filter(Boolean);

/** Lê a planilha colada ou o CSV. Não confere preço mínimo etc.: isso o servidor faz, linha a linha. */
export function cabecalhoPlanilha(texto:string):string[]{
  try {return celulas(texto)[0]??[];}catch{return [];}
}

export function lerPlanilhaProdutos(texto: string, mapa:Partial<Record<Campo,number>>={}): ResultadoPlanilha {
  const invalida=(motivo:string):ResultadoPlanilha=>({produtos:[],colunas:{},avisos:[motivo]});
  if(texto?.length>2_000_000)return invalida('Divida a planilha em lotes menores.');
  let tabela:string[][];
  try { tabela = celulas(texto ?? ''); }
  catch {return invalida('Confira as aspas da planilha. Há um campo sem fechamento.');}
  const avisos: string[] = [];
  if (!tabela.length) return { produtos: [], colunas: {}, avisos: ['A planilha está vazia.'] };

  // Cabeçalho: acha cada campo pelo nome da coluna (o primeiro sinônimo que bater).
  const cabecalho = tabela[0].map(normalizar);
  const indice: Partial<Record<Campo, number>> = {};
  for (const campo of Object.keys(SINONIMOS) as Campo[]) {
    for (const s of SINONIMOS[campo]) {
      const i = cabecalho.findIndex((h, j) => h === s && !Object.values(indice).includes(j));
      if (i >= 0) {
        indice[campo] = i;
        break;
      }
    }
  }
  for(const campo of Object.keys(SINONIMOS) as Campo[]){
    const pos=mapa[campo];
    if(pos===undefined)continue;
    if(pos===-1)delete indice[campo];
    else if(Number.isInteger(pos)&&pos>=0&&pos<cabecalho.length)indice[campo]=pos;
    else return invalida('Selecione uma coluna válida.');
  }
  if(new Set(Object.values(indice)).size!==Object.keys(indice).length)return invalida('Uma coluna não pode ser usada para dois campos. Ajuste o mapeamento.');
  if(Object.keys(mapa).length && (indice.nome===undefined||indice.preco===undefined))return invalida('Selecione as colunas de nome e preço.');
  let dados = tabela.slice(1);
  if (indice.nome === undefined) {
    // Sem cabeçalho conhecido: entende como "nome, preço" (e o resto ignora).
    if (tabela[0].length >= 2 && lerPreco(tabela[0][1]) !== null) dados = tabela;
    indice.nome = 0;
    indice.preco = 1;
    avisos.push('Não achei o cabeçalho. Usei a 1ª coluna como nome e a 2ª como preço.');
  }
  const colunas: Partial<Record<Campo, string>> = {};
  for (const [campo, i] of Object.entries(indice)) colunas[campo as Campo] = dados === tabela ? `${i! + 1}ª coluna` : (tabela[0][i!] ?? `${i! + 1}ª coluna`);

  const pega = (l: string[], campo: Campo) => (indice[campo] === undefined ? '' : (l[indice[campo]!] ?? ''));
  const brutos: ProdutoImportado[] = dados.map((l, n) => {
    const nome = pega(l, 'nome').replace(/\s+/g, ' ');
    const precoTexto = pega(l, 'preco');
    const precoCentavos = lerPreco(precoTexto);
    const p: ProdutoImportado = {
      linhas: [n + 1],
      codigo: pega(l, 'codigo'),
      nome,
      precoCentavos,
      descricao: pega(l, 'descricao'),
      variacoes: pega(l,'cor') && pega(l,'opcoes') ? [pega(l,'cor')+' / '+pega(l,'opcoes')] : separarOpcoes(pega(l, 'opcoes')||pega(l,'cor')),
      disponivel: lerDisponivel(pega(l, 'disponivel')),
    };
    const saldo = pega(l,'disponivel').trim();
    const qtd = Number(saldo.replace(',', '.'));
    if (/^\d+([.,]0+)?$/.test(saldo) && Number.isInteger(qtd) && qtd <= 1_000_000) {
      p.estoqueControlado = true;
      p.estoque = qtd;
    } else if (saldo && !['sim','s','ativo','disponivel','true','nao','n','inativo','indisponivel','esgotado','false','pausado','sem estoque'].includes(normalizar(saldo))) {
      p.erro = 'Quantidade inválida. Informe um número inteiro de 0 a 1.000.000.';
    }
    if (dados!==tabela && l.length>cabecalho.length) p.erro='Mais células que o cabeçalho. Confira separadores e casas decimais.';
    else if (!nome) p.erro = 'Sem nome.';
    else if (precoCentavos === null || precoCentavos <= 0) p.erro = precoTexto ? `Preço não entendido: "${precoTexto}".` : 'Sem preço.';
    return p;
  });

  // Grade: mesmo nome e mesmo preço em linhas diferentes (uma por tamanho ou cor) viram um produto só.
  // Tamanho sem estoque fica de fora das opções; se nenhum tiver estoque, o produto entra pausado.
  const produtos: ProdutoImportado[] = [];
  const grupos = new Map<string, ProdutoImportado[]>();
  for (const p of brutos) {
    const chave = JSON.stringify([p.codigo.trim().toLowerCase(), normalizar(p.nome), p.precoCentavos]);
    const grupo = !p.erro && p.variacoes.length ? grupos.get(chave) : undefined;
    if (grupo) grupo.push(p);
    else {
      produtos.push(p);
      if (!p.erro && p.variacoes.length) grupos.set(chave, [p]);
    }
  }
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue;
    const [primeiro] = grupo;
    const comEstoque = grupo.filter((g) => g.disponivel);
    const fonte = comEstoque.length ? comEstoque : grupo;
    primeiro.linhas = grupo.flatMap((g) => g.linhas);
    const opcoes = [...new Set(fonte.flatMap((g) => g.variacoes))];
    primeiro.disponivel = comEstoque.length > 0;
    primeiro.codigo = grupo.find((g) => g.codigo)?.codigo ?? '';
    if (grupo.some((g) => g.estoqueControlado)) {
      const mapa: Record<string,number> = Object.create(null);
      for (const g of grupo) {
        const variacao = g.variacoes[0];
        if (g.variacoes.length !== 1 || g.estoque == null || Object.hasOwn(mapa,variacao)) {
          primeiro.erro = 'Use uma linha por opção, sem repetir, e informe cada quantidade.';
          break;
        }
        mapa[variacao] = g.estoque;
      }
      primeiro.estoqueControlado = true;
      primeiro.estoqueVariacoes = mapa;
      primeiro.estoque = null;
      primeiro.variacoes = Object.entries(mapa).filter(([,q])=>q>0).map(([v])=>v);
      primeiro.disponivel = primeiro.variacoes.length > 0;
    } else primeiro.variacoes = opcoes;
  }
  // Se uma opção falhou, não substituir a grade inteira pelas outras linhas do mesmo SKU.
  const invalidos = new Set(brutos.filter(p=>p.erro && p.codigo).map(p=>p.codigo.toLowerCase()));
  for (const p of produtos) {
    if (!p.erro && invalidos.has(p.codigo.toLowerCase())) p.erro='Corrija todas as linhas deste código antes de importar.';
  }
  const juntados = brutos.length - produtos.length;
  if (juntados > 0) avisos.push(`${juntados} linha(s) eram tamanhos ou cores de outro produto e foram juntadas: uma foto vale para a grade toda.`);
  if (produtos.length > LIMITE_IMPORTACAO) {
    avisos.push(`A planilha tem ${produtos.length} produtos; importe até ${LIMITE_IMPORTACAO} de cada vez.`);
  }
  return { produtos, colunas, avisos };
}

/** Na prévia aparecem opções disponíveis. O inventário enviado inclui também as esgotadas. */
export function prepararImportacao(planilha: ResultadoPlanilha) {
  return planilha.produtos.filter(p=>!p.erro).map(p=>({
    codigo:p.codigo, nome:p.nome, precoCentavos:p.precoCentavos,
    descricao:planilha.colunas.descricao ? p.descricao : undefined,
    variacoes:p.estoqueVariacoes ? Object.keys(p.estoqueVariacoes) : planilha.colunas.opcoes || planilha.colunas.cor ? p.variacoes : undefined,
    disponivel:planilha.colunas.disponivel ? p.disponivel : undefined,
    estoqueControlado:p.estoqueControlado, estoque:p.estoque, estoqueVariacoes:p.estoqueVariacoes,
  }));
}

/** Modelo para baixar e preencher (CSV com ; que o Excel brasileiro abre direto). */
export function modeloPlanilhaProdutos(): string {
  return [
    'Código;Nome;Preço;Descrição;Tamanhos;Estoque',
    'CAM-001;Camiseta básica azul;49,90;Algodão;P;10',
    'CAM-001;Camiseta básica azul;49,90;Algodão;M;8',
    'CAM-001;Camiseta básica azul;49,90;Algodão;G;0',
    'TEN-010;Tênis casual branco;199,90;Couro sintético;38, 39, 40, 41;5',
  ].join('\n');
}

/** Para casar fotos com produtos pelo nome do arquivo: "CAM-001.jpg", "camiseta basica azul (1).png". */
export function chaveDeArquivo(nomeArquivo: string): string {
  return normalizar(nomeArquivo.replace(/\.[a-z0-9]+$/i, '').replace(/\(\d+\)$/, '').replace(/[_-]\d$/, ''));
}
export const chaveDeProduto = (texto: string) => normalizar(texto);
