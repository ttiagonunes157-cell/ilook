import { normalizarDocumento, somenteDigitos } from '@ilook/shared';
import { cifrar, cifrarJson, cifrarRecebimento, decifrar, estaCifrado, indiceCego } from '../cofre';
import type { Banco } from './index';

const manter = (v: unknown) => (estaCifrado(v) ? v : cifrar(String(v ?? '')));

/**
 * Cifra os dados que foram gravados antes da criptografia (ou por scripts antigos).
 * Pode rodar quantas vezes for preciso: o que já está cifrado fica como está.
 */
export async function cifrarDadosAntigos(banco: Banco) {
  await banco.transacao(async (tx) => {
    const usuarios = await tx.query(
      `select id, cpf, celular, nascimento from usuarios
       where cpf_indice is null or cpf not like 'v1.%' or celular not like 'v1.%' or nascimento not like 'v1.%'`,
    );
    for (const u of usuarios) {
      const cpf = somenteDigitos(String(decifrar(u.cpf)));
      await tx.query('update usuarios set cpf = $2, cpf_indice = $3, celular = $4, nascimento = $5 where id = $1', [
        u.id, manter(u.cpf), indiceCego(cpf), manter(u.celular), manter(u.nascimento),
      ]);
    }
    const lojas = await tx.query(
      `select id, documento, recebimento from lojas
       where documento_indice is null or documento not like 'v1.%'
          or coalesce(recebimento->>'chave', recebimento->>'conta', 'v1.') not like 'v1.%'`,
    );
    for (const l of lojas) {
      const documento = normalizarDocumento(String(decifrar(l.documento)));
      await tx.query('update lojas set documento = $2, documento_indice = $3, recebimento = $4 where id = $1', [
        l.id, manter(l.documento), indiceCego(documento), JSON.stringify(cifrarRecebimento(l.recebimento ?? {})),
      ]);
    }
    const pedidos = await tx.query(`select id, endereco, codigo_entrega from pedidos where not (endereco ? 'c') or codigo_entrega not like 'v1.%'`);
    for (const p of pedidos) {
      const endereco = p.endereco && typeof p.endereco === 'object' && 'c' in p.endereco ? p.endereco : cifrarJson(p.endereco);
      await tx.query('update pedidos set endereco = $2, codigo_entrega = $3 where id = $1', [p.id, JSON.stringify(endereco), manter(p.codigo_entrega)]);
    }
  });
}
