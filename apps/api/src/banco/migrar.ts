import { readdir, readFile } from 'node:fs/promises';
import type { Banco } from './index';
import { cifrarDadosAntigos } from './cifrar-antigos';

const PASTA = new URL('./migracoes/', import.meta.url);

/** Aplica, em ordem, os arquivos .sql de migracoes/ que ainda não foram aplicados. */
export async function migrar(banco: Banco): Promise<string[]> {
  await banco.executar('create table if not exists migracoes (nome text primary key, aplicada_em timestamptz not null default now())');
  const feitas = new Set((await banco.query<{ nome: string }>('select nome from migracoes')).map((m) => m.nome));
  const arquivos = (await readdir(PASTA)).filter((a) => a.endsWith('.sql')).sort();
  const aplicadas: string[] = [];
  for (const nome of arquivos) {
    if (feitas.has(nome)) continue;
    const sql = await readFile(new URL(nome, PASTA), 'utf8');
    await banco.transacao(async (tx) => {
      await tx.executar(sql);
      await tx.query('insert into migracoes (nome) values ($1)', [nome]);
    });
    aplicadas.push(nome);
  }
  // Dados antigos ainda em texto puro: cifra agora (precisa do cofre configurado).
  await cifrarDadosAntigos(banco);
  return aplicadas;
}
