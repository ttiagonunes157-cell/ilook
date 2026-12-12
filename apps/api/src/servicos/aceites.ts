/**
 * ACEITES dos termos e da política de privacidade (LGPD): o cadastro só passa com o aceite da versão atual,
 * e cada aceite fica guardado (documento, versão, data e de onde veio). Quando um texto muda de versão,
 * a conta passa a ter "aceites pendentes" e o app pede o aceite da nova versão.
 */
import { aceitesFaltando, DOCUMENTOS, DOCUMENTOS_POR_PAPEL, ehDocumento, type Aceites, type IdDocumento, type PapelAceite } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { pedidoInvalido } from '../erros';

const origemDe = (corpo: any) => (corpo?.origem === 'painel' ? 'painel' : 'app');

/** Lê `aceites` do corpo, só com documentos conhecidos e versões em texto. */
export function lerAceites(corpo: any): Aceites {
  const bruto = corpo?.aceites;
  const r: Aceites = {};
  if (bruto && typeof bruto === 'object' && !Array.isArray(bruto)) {
    for (const [id, versao] of Object.entries(bruto)) if (ehDocumento(id) && typeof versao === 'string') r[id] = versao;
  }
  return r;
}

/** Confere se o corpo traz o aceite da versão atual de tudo o que os papéis exigem. */
export function exigirAceites(corpo: any, papeis: PapelAceite[], campo = 'aceite'): IdDocumento[] {
  const faltam = aceitesFaltando(papeis, lerAceites(corpo));
  if (faltam.length) {
    const nomes = faltam.map((id) => DOCUMENTOS[id].titulo).join(', ');
    throw pedidoInvalido(`Para continuar, aceite: ${nomes}.`, { [campo]: `Aceite: ${nomes}.` });
  }
  return [...new Set(papeis.flatMap((p) => DOCUMENTOS_POR_PAPEL[p]))];
}

export async function registrarAceites(tx: Banco, usuarioId: string, ids: IdDocumento[], corpo: any) {
  for (const id of ids) {
    await tx.query(
      `insert into aceites (usuario_id, documento, versao, origem) values ($1, $2, $3, $4)
       on conflict (usuario_id, documento, versao) do nothing`,
      [usuarioId, id, DOCUMENTOS[id].versao, origemDe(corpo)],
    );
  }
}

export function papeisDe(loja?: Linha | null, entregador?: Linha | null): PapelAceite[] {
  const p: PapelAceite[] = ['CLIENTE'];
  if (loja) p.push('LOJISTA');
  if (entregador) p.push('ENTREGADOR');
  return p;
}

/** O que esta conta ainda precisa aceitar (texto novo ou conta antiga, de antes dos aceites). */
export async function pendentes(banco: Banco, usuarioId: string, papeis: PapelAceite[]): Promise<IdDocumento[]> {
  const linhas = await banco.query<{ documento: IdDocumento; versao: string }>('select documento, versao from aceites where usuario_id = $1', [usuarioId]);
  const aceitos: Aceites = {};
  for (const l of linhas) if (l.versao === DOCUMENTOS[l.documento]?.versao) aceitos[l.documento] = l.versao;
  return aceitesFaltando(papeis, aceitos);
}

/** POST /contas/aceites: aceita as versões atuais (o app manda o que a pessoa marcou). */
export async function aceitar(banco: Banco, usuarioId: string, papeis: PapelAceite[], corpo: any) {
  const enviados = lerAceites(corpo);
  const ids = (Object.keys(enviados) as IdDocumento[]).filter((id) => enviados[id] === DOCUMENTOS[id].versao);
  if (!ids.length) throw pedidoInvalido('Marque os documentos que você aceita, na versão atual.');
  await registrarAceites(banco, usuarioId, ids, corpo);
  return pendentes(banco, usuarioId, papeis);
}
