/**
 * Gerador de QR Code (padrão ISO/IEC 18004), sem dependências, para o Pix copia e cola.
 * Modo byte (UTF-8), correção de erro M por padrão (o nível usado nos QR de Pix dos bancos),
 * versões 1 a 40 e escolha da melhor máscara. Devolve a matriz de módulos; quem desenha é o app.
 *
 * Baseado no algoritmo público do "QR Code generator library" de Project Nayuki (licença MIT).
 */

export type NivelCorrecao = 'L' | 'M' | 'Q' | 'H';

export type QrCode = {
  /** Lado da matriz em módulos (21 a 177), sem a margem branca. */
  tamanho: number;
  versao: number;
  /** modulos[linha][coluna]: true = escuro. */
  modulos: boolean[][];
};

const ORDEM: Record<NivelCorrecao, number> = { L: 0, M: 1, Q: 2, H: 3 };
const BITS_FORMATO: Record<NivelCorrecao, number> = { L: 1, M: 0, Q: 3, H: 2 };

// Por versão (índice 0 não é usado), para cada nível L, M, Q, H.
const ECC_POR_BLOCO: number[][] = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const BLOCOS: number[][] = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

/** Módulos que guardam dados + correção (tudo menos os padrões fixos), em bits. */
function modulosDeDados(versao: number): number {
  let n = (16 * versao + 128) * versao + 64;
  if (versao >= 2) {
    const alinhamentos = Math.floor(versao / 7) + 2;
    n -= (25 * alinhamentos - 10) * alinhamentos - 55;
    if (versao >= 7) n -= 36;
  }
  return n;
}

const bytesDeDados = (versao: number, nivel: NivelCorrecao) =>
  Math.floor(modulosDeDados(versao) / 8) - ECC_POR_BLOCO[ORDEM[nivel]][versao] * BLOCOS[ORDEM[nivel]][versao];

// ---------------------------------------------------------------- Reed-Solomon em GF(2^8)

function multiplicar(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function divisorRS(grau: number): number[] {
  const r = new Array<number>(grau).fill(0);
  r[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = multiplicar(r[j], raiz);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    raiz = multiplicar(raiz, 0x02);
  }
  return r;
}

function restoRS(dados: number[], divisor: number[]): number[] {
  const r = new Array<number>(divisor.length).fill(0);
  for (const b of dados) {
    const fator = b ^ (r.shift() as number);
    r.push(0);
    divisor.forEach((coef, i) => (r[i] ^= multiplicar(coef, fator)));
  }
  return r;
}

// ---------------------------------------------------------------- Bytes

function utf8(texto: string): number[] {
  const bytes: number[] = [];
  for (const caractere of texto) {
    let c = caractere.codePointAt(0)!;
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else {
      bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return bytes;
}

function codewords(bytes: number[], versao: number, nivel: NivelCorrecao): number[] {
  const bits: number[] = [];
  const por = (valor: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1);
  };
  por(0b0100, 4); // modo byte
  por(bytes.length, versao <= 9 ? 8 : 16);
  for (const b of bytes) por(b, 8);
  const capacidade = bytesDeDados(versao, nivel) * 8;
  por(0, Math.min(4, capacidade - bits.length));
  por(0, (8 - (bits.length % 8)) % 8);
  for (let enchimento = 0xec; bits.length < capacidade; enchimento ^= 0xec ^ 0x11) por(enchimento, 8);
  const dados: number[] = [];
  for (let i = 0; i < bits.length; i += 8) dados.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  return dados;
}

function comCorrecao(dados: number[], versao: number, nivel: NivelCorrecao): number[] {
  const nBlocos = BLOCOS[ORDEM[nivel]][versao];
  const eccPorBloco = ECC_POR_BLOCO[ORDEM[nivel]][versao];
  const brutos = Math.floor(modulosDeDados(versao) / 8);
  const curtos = nBlocos - (brutos % nBlocos);
  const tamanhoCurto = Math.floor(brutos / nBlocos);
  const divisor = divisorRS(eccPorBloco);
  const blocos: number[][] = [];
  for (let i = 0, k = 0; i < nBlocos; i++) {
    const parte = dados.slice(k, k + tamanhoCurto - eccPorBloco + (i < curtos ? 0 : 1));
    k += parte.length;
    const ecc = restoRS(parte, divisor);
    if (i < curtos) parte.push(0);
    blocos.push(parte.concat(ecc));
  }
  const resultado: number[] = [];
  for (let i = 0; i < blocos[0].length; i++) {
    blocos.forEach((bloco, j) => {
      if (i !== tamanhoCurto - eccPorBloco || j >= curtos) resultado.push(bloco[i]);
    });
  }
  return resultado;
}

// ---------------------------------------------------------------- Matriz

function posicoesAlinhamento(versao: number, tamanho: number): number[] {
  if (versao === 1) return [];
  const n = Math.floor(versao / 7) + 2;
  const passo = Math.floor((versao * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
  const r = [6];
  for (let pos = tamanho - 7; r.length < n; pos -= passo) r.splice(1, 0, pos);
  return r;
}

class Matriz {
  readonly m: boolean[][];
  readonly fixo: boolean[][];
  constructor(readonly tamanho: number) {
    this.m = Array.from({ length: tamanho }, () => new Array<boolean>(tamanho).fill(false));
    this.fixo = Array.from({ length: tamanho }, () => new Array<boolean>(tamanho).fill(false));
  }
  /** x = coluna, y = linha. */
  marcar(x: number, y: number, escuro: boolean) {
    this.m[y][x] = escuro;
    this.fixo[y][x] = true;
  }
}

function desenharFixos(q: Matriz, versao: number, nivel: NivelCorrecao) {
  const t = q.tamanho;
  for (let i = 0; i < t; i++) {
    q.marcar(6, i, i % 2 === 0);
    q.marcar(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [t - 4, 3],
    [3, t - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < t && y >= 0 && y < t) q.marcar(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const pos = posicoesAlinhamento(versao, t);
  const n = pos.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) q.marcar(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  desenharFormato(q, nivel, 0);
  if (versao >= 7) {
    let resto = versao;
    for (let i = 0; i < 12; i++) resto = (resto << 1) ^ ((resto >>> 11) * 0x1f25);
    const bits = (versao << 12) | resto;
    for (let i = 0; i < 18; i++) {
      const escuro = ((bits >>> i) & 1) !== 0;
      const a = t - 11 + (i % 3);
      const b = Math.floor(i / 3);
      q.marcar(a, b, escuro);
      q.marcar(b, a, escuro);
    }
  }
}

function desenharFormato(q: Matriz, nivel: NivelCorrecao, mascara: number) {
  const t = q.tamanho;
  const dados = (BITS_FORMATO[nivel] << 3) | mascara;
  let resto = dados;
  for (let i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
  const bits = ((dados << 10) | resto) ^ 0x5412;
  const bit = (i: number) => ((bits >>> i) & 1) !== 0;
  for (let i = 0; i <= 5; i++) q.marcar(8, i, bit(i));
  q.marcar(8, 7, bit(6));
  q.marcar(8, 8, bit(7));
  q.marcar(7, 8, bit(8));
  for (let i = 9; i < 15; i++) q.marcar(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) q.marcar(t - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) q.marcar(8, t - 15 + i, bit(i));
  q.marcar(8, t - 8, true);
}

function desenharDados(q: Matriz, dados: number[]) {
  const t = q.tamanho;
  let i = 0;
  for (let direita = t - 1; direita >= 1; direita -= 2) {
    if (direita === 6) direita = 5;
    for (let v = 0; v < t; v++) {
      for (let j = 0; j < 2; j++) {
        const x = direita - j;
        const subindo = ((direita + 1) & 2) === 0;
        const y = subindo ? t - 1 - v : v;
        if (!q.fixo[y][x] && i < dados.length * 8) {
          q.m[y][x] = ((dados[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
          i++;
        }
      }
    }
  }
}

const MASCARAS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function aplicarMascara(q: Matriz, mascara: number) {
  const f = MASCARAS[mascara];
  for (let y = 0; y < q.tamanho; y++) {
    for (let x = 0; x < q.tamanho; x++) if (!q.fixo[y][x] && f(x, y)) q.m[y][x] = !q.m[y][x];
  }
}

/** Pontuação de "feiura" da norma: menos é melhor para a leitura. */
function penalidade(m: boolean[][]): number {
  const t = m.length;
  let p = 0;
  const linha = (get: (i: number, j: number) => boolean) => {
    for (let i = 0; i < t; i++) {
      let corrida = 1;
      for (let j = 1; j <= t; j++) {
        if (j < t && get(i, j) === get(i, j - 1)) corrida++;
        else {
          if (corrida >= 5) p += 3 + (corrida - 5);
          corrida = 1;
        }
      }
      // Parecido com o quadrado do canto (1:1:3:1:1 com 4 claros de um lado).
      for (let j = 0; j + 10 < t; j++) {
        const s = Array.from({ length: 11 }, (_, k) => get(i, j + k));
        const nucleo = s[0] && !s[1] && s[2] && s[3] && s[4] && !s[5] && s[6];
        const a = nucleo && !s[7] && !s[8] && !s[9] && !s[10];
        const b = !s[0] && !s[1] && !s[2] && !s[3] && s[4] && !s[5] && s[6] && s[7] && s[8] && !s[9] && s[10];
        if (a || b) p += 40;
      }
    }
  };
  linha((i, j) => m[i][j]);
  linha((i, j) => m[j][i]);
  for (let y = 0; y + 1 < t; y++) {
    for (let x = 0; x + 1 < t; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
  }
  let escuros = 0;
  for (const l of m) for (const c of l) if (c) escuros++;
  const total = t * t;
  p += (Math.ceil(Math.abs(escuros * 20 - total * 10) / total) - 1) * 10;
  return p;
}

/**
 * Gera o QR Code do texto. Lança erro se o texto não couber (mais de ~2.300 bytes no nível M).
 * `mascaraFixa` (0 a 7) só serve para testes; sem ela, escolhe a máscara mais fácil de ler.
 */
export function gerarQrCode(texto: string, nivel: NivelCorrecao = 'M', mascaraFixa?: number): QrCode {
  const bytes = utf8(texto);
  let versao = 1;
  for (; versao <= 40; versao++) {
    const bitsUsados = 4 + (versao <= 9 ? 8 : 16) + bytes.length * 8;
    if (bitsUsados <= bytesDeDados(versao, nivel) * 8) break;
  }
  if (versao > 40) throw new Error('Texto grande demais para um QR Code.');
  const tamanho = versao * 4 + 17;
  const palavras = comCorrecao(codewords(bytes, versao, nivel), versao, nivel);

  let melhor: boolean[][] | null = null;
  let menor = Infinity;
  for (let mascara = 0; mascara < 8; mascara++) {
    if (mascaraFixa !== undefined && mascara !== mascaraFixa) continue;
    const q = new Matriz(tamanho);
    desenharFixos(q, versao, nivel);
    desenharDados(q, palavras);
    aplicarMascara(q, mascara);
    desenharFormato(q, nivel, mascara);
    const p = penalidade(q.m);
    if (p < menor) {
      menor = p;
      melhor = q.m;
    }
  }
  return { tamanho, versao, modulos: melhor! };
}
