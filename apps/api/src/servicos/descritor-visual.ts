import sharp from 'sharp';
import { pedidoInvalido } from '../erros';

// Vetor compacto de visão computacional. Mudar os pesos da extração exige reindexar.
export const VERSAO_VISUAL = 1;
const LADO = 96;
const N = LADO * LADO;
const CORES = ['Preto', 'Cinza escuro', 'Cinza claro', 'Branco', 'Vermelho', 'Laranja', 'Amarelo', 'Verde-limão',
  'Verde', 'Verde-água', 'Turquesa', 'Azul-claro', 'Azul', 'Roxo', 'Magenta', 'Rosa'];
type Caixa = { x: number; y: number; largura: number; altura: number; cor: string };
export type AnaliseVisual = {
  vetor: Buffer;
  cor: string;
  textura: string;
  formato: string;
  regioes: Caixa[];
};

// 4 tons neutros + 12 matizes com duas luminosidades.
function cor(r: number, g: number, b: number) {
  const alto = Math.max(r, g, b);
  const delta = alto - Math.min(r, g, b);
  if (alto < 34 || delta < Math.max(16, alto * 0.16)) return alto < 56 ? 0 : alto < 134 ? 1 : alto < 209 ? 2 : 3;
  const h = alto === r ? (g - b) / delta : alto === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return 4 + ((Math.round(h * 2) + 12) % 12) + (alto < 145 ? 12 : 0);
}
const grupo = (c: number) => c < 16 ? c : c - 12;
const maior = (v: number[]) => v.indexOf(Math.max(...v));
const byte = (n: number) => Math.round(255 * Math.max(0, Math.min(1, n)));

// Só desconta o fundo se houver concordância entre as bordas. Uma peça sem
// contraste, ou um recorte inteiramente de tecido, deve manter todos os pixels.
function mascara(pixels: Buffer, classes: Uint8Array) {
  const borda = new Array<number>(28).fill(0);
  const media = [0, 0, 0];
  const cantos: number[] = [];
  for (let i = 0; i < N; i++) {
    const x = i % LADO, y = Math.floor(i / LADO);
    if (x === 0 || y === 0 || x === LADO - 1 || y === LADO - 1) {
      borda[classes[i]]++;
      cantos.push(i);
    }
  }
  const fundo = maior(borda);
  const m = new Uint8Array(N).fill(1);
  if (borda[fundo] < 0.55 * cantos.length) return m;
  for (const i of cantos) {
    if (classes[i] !== fundo) continue;
    for (let c = 0; c < 3; c++) media[c] += pixels[3 * i + c] / borda[fundo];
  }
  let area = 0;
  for (let i = 0; i < N; i++) {
    const j = 3 * i;
    const d = Math.abs(pixels[j] - media[0]) + Math.abs(pixels[j + 1] - media[1]) + Math.abs(pixels[j + 2] - media[2]);
    m[i] = Number(d > 82);
    area += m[i];
  }
  return area < 0.035 * N ? m.fill(1) : m;
}

// Componentes conexos de cor sugerem recortes. São sugestões editáveis, sem
// afirmar que cada região seja uma peça ou reconhecer pessoas na fotografia.
function regioes(classes: Uint8Array, m: Uint8Array): Caixa[] {
  const marcado = new Uint8Array(N);
  const fila = new Uint16Array(N);
  const caixas: (Caixa & { area: number })[] = [];
  for (let i = 0; i < N; i++) {
    if (!m[i] || marcado[i]) continue;
    const c = grupo(classes[i]);
    let inicio = 0, fim = 1, esquerda = LADO, direita = 0, topo = LADO, base = 0;
    fila[0] = i;
    marcado[i] = 1;
    while (inicio < fim) {
      const atual = fila[inicio++], x = atual % LADO, y = Math.floor(atual / LADO);
      esquerda = Math.min(esquerda, x); direita = Math.max(direita, x);
      topo = Math.min(topo, y); base = Math.max(base, y);
      for (const vizinho of [atual - LADO, atual + LADO, x > 0 ? atual - 1 : -1, x + 1 < LADO ? atual + 1 : -1]) {
        if (m[vizinho] && !marcado[vizinho] && grupo(classes[vizinho]) === c) {
          marcado[vizinho] = 1;
          fila[fim++] = vizinho;
        }
      }
    }
    const largura = direita - esquerda + 1, altura = base - topo + 1;
    if (fim < N * 0.035 || fim < largura * altura * 0.30 || Math.min(largura, altura) < 10 || largura * altura > N * 0.88) continue;
    const x = Math.max(esquerda - 2, 0), y = Math.max(topo - 2, 0);
    caixas.push({ x: x / LADO, y: y / LADO, largura: (Math.min(LADO, direita + 3) - x) / LADO,
      altura: (Math.min(LADO, base + 3) - y) / LADO, cor: CORES[c], area: fim });
  }
  return caixas.sort((a, b) => b.area - a.area).slice(0, 4).map(({ area, ...caixa }) => caixa);
}

export async function extrairVisual(bytes: Buffer, sugerir = false): Promise<AnaliseVisual> {
  let pixels: Buffer, proporcao: number;
  try {
    const img = sharp(bytes, { limitInputPixels: 12_000_000, failOn: 'warning', sequentialRead: true });
    const meta = await img.metadata();
    if (!['jpeg', 'webp', 'png'].includes(meta.format) || (meta.pages ?? 1) !== 1 ||
        Math.min(meta.width, meta.height) < 16 || Math.max(meta.width, meta.height) > 8192) throw new Error();
    proporcao = meta.orientation && meta.orientation >= 5 ? meta.height / meta.width : meta.width / meta.height;
    pixels = await img.rotate().flatten({ background: '#fff' }).resize(LADO, LADO, { fit: 'fill' })
      .toColourspace('srgb').removeAlpha().raw().toBuffer();
  } catch {
    throw pedidoInvalido('Não foi possível ler a imagem. Use uma foto estática em JPG, PNG ou WebP com até 12 megapixels.');
  }
  const classes = new Uint8Array(N), luz = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const j = 3 * i, r = pixels[j], g = pixels[j + 1], b = pixels[j + 2];
    classes[i] = cor(r, g, b);
    luz[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  const m = mascara(pixels, classes);
  let x1 = LADO, x2 = 0, y1 = LADO, y2 = 0, total = 0, brilho = 0;
  const hist = new Array<number>(28).fill(0);
  for (let i = 0; i < N; i++) {
    if (!m[i]) continue;
    const x = i % LADO, y = Math.floor(i / LADO);
    x1 = Math.min(x, x1); x2 = Math.max(x, x2);
    y1 = Math.min(y, y1); y2 = Math.max(y, y2);
    hist[classes[i]]++; total++; brilho += luz[i];
  }
  const w = x2 - x1 + 1, h = y2 - y1 + 1;
  const celulas = new Uint16Array(25), preenchidas = new Uint16Array(25);
  const grad = new Array<number>(8).fill(0);
  let energia = 0;
  for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) {
    const i = y * LADO + x, celula = Math.floor(5 * (y - y1) / h) * 5 + Math.floor(5 * (x - x1) / w);
    celulas[celula]++;
    if (!m[i]) continue;
    preenchidas[celula]++;
    if (x === 0 || y === 0 || x + 1 === LADO || y + 1 === LADO) continue;
    const dx = luz[i + 1] - luz[i - 1], dy = luz[i + LADO] - luz[i - LADO];
    const e = Math.hypot(dx, dy);
    if (e < 12) continue;
    grad[(Math.round(Math.atan2(dy, dx) * 8 / Math.PI) + 8) % 8] += e;
    energia += e;
  }
  const vetor = Buffer.alloc(64);
  hist.forEach((n, i) => { vetor[i] = byte(Math.sqrt(n / total)); });
  preenchidas.forEach((n, i) => { vetor[28 + i] = byte(n / (celulas[i] || 1)); });
  grad.forEach((n, i) => { vetor[53 + i] = byte(Math.sqrt(n / (energia || 1))); });
  const aspecto = proporcao * w / h;
  vetor[61] = byte(brilho / total / 255);
  vetor[62] = byte(aspecto / (1 + aspecto));
  vetor[63] = byte(energia / total / 70);
  const textura = vetor[63] < 32 ? 'Superfície lisa' : grad[0] > 0.53 * energia ? 'Linhas verticais'
    : grad[4] > 0.53 * energia ? 'Linhas horizontais' : 'Textura marcada';
  return { vetor, cor: CORES[grupo(maior(hist))], textura, formato: aspecto < 0.76 ? 'Alongado' : aspecto > 1.28 ? 'Largo' : 'Compacto',
    regioes: sugerir ? regioes(classes, m) : [] };
}

// A afinidade é usada para ordenar, não é uma probabilidade calibrada.
// Os quatro primeiros bins são neutros. O histograma armazena a raiz das
// proporções, então a soma de quadrados recupera sua fração aproximada.
function quaseSemCor(v: Uint8Array) {
  return v[0]*v[0]+v[1]*v[1]+v[2]*v[2]+v[3]*v[3] >= 0.96 * 65025;
}

export function afinidade(a: Uint8Array, b: Uint8Array) {
  const projecao = (inicio: number, fim: number) => {
    let s = 0;
    for (let i = inicio; i < fim; i++) s += a[i] * b[i];
    return Math.min(1, s / 65025);
  };
  const proximidade = (i: number) => 1 - Math.abs(a[i] - b[i]) / 255;
  let forma = 0;
  for (let i = 28; i < 53; i++) forma += proximidade(i) / 25;
  const direcao = a[63] < 5 && b[63] < 5 ? 1 : projecao(53, 61);
  if (quaseSemCor(a) && quaseSemCor(b)) {
    // Cinzas parecidos podem esconder peças de cortes muito distintos.
    // Damos prioridade à silhueta e exigimos proximidade bruta de 0,90
    // para ultrapassar o limiar comum de 0,73. Não muda o formato do índice.
    const silhueta = 0.10 * projecao(0, 4) + 0.57 * forma + 0.10 * direcao
      + 0.02 * proximidade(61) + 0.16 * proximidade(62) + 0.05 * proximidade(63);
    return Math.max(0, Math.min(1, 1 - 2.7 * (1 - silhueta)));
  }
  return 0.52 * projecao(0, 28) + 0.18 * forma + 0.10 * direcao + 0.06 * proximidade(61)
    + 0.07 * proximidade(62) + 0.07 * proximidade(63);
}
