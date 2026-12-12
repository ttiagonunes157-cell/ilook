/**
 * Fotos de produtos e da loja. Ficam no próprio PostgreSQL (simples e sem outro serviço para contratar).
 * O app já manda a foto reduzida (800 px, JPEG). Aqui só conferimos se é mesmo uma imagem e o tamanho.
 */
import type { Banco } from '../banco';
import { naoEncontrado, pedidoInvalido } from '../erros';
import { produtoDTO, lojaPropriaDTO } from './formatos';
import { ehUuid, lojaDoUsuario } from './lojas';

export const TAMANHO_MAXIMO = 1_500_000;

export type Imagem = { tipo: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Buffer };

/** Descobre o tipo pelos primeiros bytes do arquivo (não confia no nome nem no que o aparelho diz). */
export function tipoDaImagem(b: Buffer): Imagem['tipo'] | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

export function lerImagem(corpo: any): Imagem {
  const texto = typeof corpo?.imagemBase64 === 'string' ? corpo.imagemBase64 : '';
  const base64 = texto.replace(/^data:image\/[a-z+]+;base64,/i, '').replace(/\s/g, '');
  if (!base64) throw pedidoInvalido('Escolha uma foto.');
  if (!/^[A-Za-z0-9+/]+=*$/.test(base64)) throw pedidoInvalido('Arquivo de foto inválido.');
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > TAMANHO_MAXIMO) throw pedidoInvalido('A foto ficou grande demais. Use uma foto menor.');
  const tipo = tipoDaImagem(bytes);
  if (!tipo) throw pedidoInvalido('Use uma foto em JPG, PNG ou WebP.');
  return { tipo, bytes };
}

async function salvar(tx: Banco, lojaId: string, img: Imagem): Promise<string> {
  const [r] = await tx.query('insert into imagens (loja_id, tipo, bytes, tamanho) values ($1, $2, $3, $4) returning id', [
    lojaId,
    img.tipo,
    img.bytes,
    img.bytes.length,
  ]);
  return r.id;
}

async function apagar(tx: Banco, id: string | null) {
  if (id) await tx.query('delete from imagens where id = $1', [id]);
}

export async function definirFotoDoProduto(banco: Banco, usuarioId: string, produtoId: string, corpo: unknown) {
  const loja = await lojaDoUsuario(banco, usuarioId);
  return definirFotoProdutoDaLoja(banco, loja.id, produtoId, corpo);
}

export async function definirFotoProdutoDaLoja(banco: Banco, lojaId: string, produtoId: string, corpo: unknown) {
  if (!ehUuid(produtoId)) throw naoEncontrado('Produto não encontrado.');
  const img = corpo === null ? null : lerImagem(corpo);
  return banco.transacao(async (tx) => {
    const [p] = await tx.query('select * from produtos where id = $1 and loja_id = $2 for update', [produtoId, lojaId]);
    if (!p) throw naoEncontrado('Produto não encontrado.');
    const novaId = img ? await salvar(tx, lojaId, img) : null;
    const [atual] = await tx.query('update produtos set foto_id = $2, atualizado_em = now() where id = $1 returning *', [produtoId, novaId]);
    await apagar(tx, p.foto_id);
    return produtoDTO(atual);
  });
}

export async function definirFotoDaLoja(banco: Banco, usuarioId: string, qual: 'logo' | 'capa', corpo: unknown) {
  const { id: lojaId } = await lojaDoUsuario(banco, usuarioId);
  const img = corpo === null ? null : lerImagem(corpo);
  return banco.transacao(async (tx) => {
    const [loja] = await tx.query('select * from lojas where id = $1 for update', [lojaId]);
    const coluna = qual === 'logo' ? 'logo_id' : 'capa_id';
    const novaId = img ? await salvar(tx, loja.id, img) : null;
    const [atual] = await tx.query(`update lojas set ${coluna} = $2 where id = $1 returning *`, [loja.id, novaId]);
    await apagar(tx, loja[coluna]);
    return lojaPropriaDTO(atual);
  });
}

export async function obterImagem(banco: Banco, id: string): Promise<Imagem> {
  if (!ehUuid(id)) throw naoEncontrado('Imagem não encontrada.');
  const [r] = await banco.query('select tipo, bytes from imagens where id = $1', [id]);
  if (!r) throw naoEncontrado('Imagem não encontrada.');
  return { tipo: r.tipo, bytes: Buffer.from(r.bytes) };
}
