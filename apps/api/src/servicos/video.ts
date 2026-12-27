import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ErroHttp, exigir, pedidoInvalido } from '../erros';

const executar = promisify(execFile);
export const limiteVideo = 12 * 1024 * 1024;
let ocupado = false;

function caixa(buf: Buffer, tipo: string) {
  for (let i = 0; i + 8 <= buf.length;) {
    const tam = buf.readUInt32BE(i);
    if (tam < 8 || i + tam > buf.length) break;
    if (buf.toString('ascii',i+4,i+8) === tipo) return buf.subarray(i+8,i+tam);
    i += tam;
  }
  throw pedidoInvalido('O vídeo não tem uma duração legível.');
}

// Somente no MP4 produzido pelo nosso codificador.
function duracaoFilme(buf: Buffer) {
  const mvhd = caixa(caixa(buf, 'moov'), 'mvhd');
  const longo = mvhd[0] === 1;
  const escala = mvhd.readUInt32BE(longo ? 20 : 12);
  const tempo = longo ? Number(mvhd.readBigUInt64BE(24)) : mvhd.readUInt32BE(16);
  return Math.round(1000 * tempo / escala);
}

export async function converterVideo(base64: unknown, capaEm: unknown) {
  exigir(typeof base64 === 'string' && base64.length <= 4*limiteVideo/3 && /^[A-Za-z0-9+/]+={0,2}$/.test(base64), 'Envie um vídeo de até 12 MB.');
  const entrada = Buffer.from(base64,'base64');
  exigir(entrada.length > 24 && entrada.length <= limiteVideo && entrada.toString('ascii',4,8) === 'ftyp','Escolha um vídeo MP4 ou MOV.');
  const segundo = Number(capaEm ?? 0);
  exigir(Number.isFinite(segundo) && segundo>=0 && segundo<30, 'Escolha um instante válido para a capa.');
  if (ocupado) throw new ErroHttp(503, 'Outro vídeo está sendo processado. Tente em instantes.');
  ocupado = true;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(join(tmpdir(),'ilook-feed-'));
    const original = join(dir,'original.mov'), saida = join(dir,'filme.mp4'), poster = join(dir,'capa.jpg');
    await writeFile(original, entrada,{mode:0o600});
    const ff = (args: string[]) => executar(process.env.FFMPEG_PATH || 'ffmpeg',
      ['-v','error','-nostdin','-threads','1','-filter_threads','1','-max_alloc','67108864',
        '-protocol_whitelist','file','-f','mov','-enable_drefs','0', ...args],
      {timeout:50_000,killSignal:'SIGKILL',windowsHide:true,maxBuffer:65536});
    // Recodificar elimina metadados, anexos e trilhas que não sejam vídeo e áudio.
    // O limite extra de um segundo serve para rejeitar arquivos longos sem processá-los por inteiro.
    await ff(['-i',original,'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1',
      '-t','31','-vf','scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=25',
      '-c:v','libx264','-threads','1','-preset','veryfast','-crf','25','-maxrate','1400k','-bufsize','2800k',
      '-pix_fmt','yuv420p','-c:a','aac','-ac','2','-b:a','96k','-movflags','+faststart',saida]);
    exigir((await stat(saida)).size <= limiteVideo,'Vídeo muito grande.');
    const filme = await readFile(saida);
    const duracao = duracaoFilme(filme);
    exigir(duracao >= 500 && duracao <= 30_100, 'Use um vídeo de meio segundo a 30 segundos.');
    exigir(segundo * 1000 < duracao, 'Escolha a capa dentro do vídeo.');
    await ff(['-ss',String(Math.min(segundo,(duracao-250)/1000)),'-i',saida,'-frames:v','1','-vf','scale=360:640','-q:v','4',poster]);
    const capa = await readFile(poster);
    return { filme, capa, duracao };
  } catch(e:any) {
    if(e instanceof ErroHttp) throw e;
    if(e?.code==='ENOENT' && e?.syscall?.startsWith('spawn')) throw new ErroHttp(503,'Processador de vídeo indisponível.');
    throw pedidoInvalido('Não foi possível ler o vídeo. Exporte como MP4 e tente novamente.');
  } finally {
    try { if(dir) await rm(dir,{recursive:true,force:true}); } finally { ocupado = false; }
  }
}

export function intervalo(header: string | undefined, tamanho: number) {
  if (!header) return {inicio:0,fim:tamanho-1};
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if(!m || (!m[1] && !m[2])) return null;
  const inicio = m[1] ? Number(m[1]) : Math.max(0,tamanho-Number(m[2]));
  const fim = m[1] && m[2] ? Math.min(tamanho-1,Number(m[2])) : tamanho-1;
  if (!Number.isSafeInteger(inicio) || !Number.isSafeInteger(fim) || inicio>fim || inicio>=tamanho) return null;
  return {inicio,fim};
}
