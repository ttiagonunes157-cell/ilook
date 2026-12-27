import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

export type Linha = Record<string, any>;

/** Acesso ao PostgreSQL. Em produção é um PostgreSQL de verdade; no computador pode ser o PGlite (embutido). */
export interface Banco {
  query<T extends Linha = Linha>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Roda um script com vários comandos (migrações). */
  executar(sql: string): Promise<void>;
  /** Tudo dentro da função é gravado junto, ou nada é gravado. */
  transacao<R>(fn: (tx: Banco) => Promise<R>): Promise<R>;
  fechar(): Promise<void>;
}

export type OpcoesTls = { certificado?: string; semConferirCertificado?: boolean; obrigatorio?: boolean };

/**
 * Conexão com TLS que CONFERE o certificado do servidor do banco (sem isso, alguém no caminho
 * poderia se passar pelo banco e ler tudo). Só no próprio computador (localhost) vai sem TLS.
 */
export function opcoesSsl(url: string, tls: OpcoesTls = {}) {
  if (tls.obrigatorio) return { rejectUnauthorized: true, ...(tls.certificado ? { ca: tls.certificado } : {}) };
  if (/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) || /sslmode=disable/.test(url)) return undefined;
  if (tls.semConferirCertificado) return { rejectUnauthorized: false };
  return { rejectUnauthorized: true, ...(tls.certificado ? { ca: tls.certificado } : {}) };
}

export function conectarPostgres(url: string, tls: OpcoesTls = {}): Banco {
  const pool = new pg.Pool({
    // O "sslmode" da URL não manda: quem decide é opcoesSsl (conferindo o certificado).
    connectionString: url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, ''),
    ssl: opcoesSsl(url, tls),
    max: 10,
  });
  const sobre = (cliente: pg.Pool | pg.PoolClient): Omit<Banco, 'transacao' | 'fechar'> => ({
    async query(sql, params) {
      const r = await cliente.query(sql, params as unknown[]);
      return r.rows;
    },
    async executar(sql) {
      await cliente.query(sql);
    },
  });
  const banco: Banco = {
    ...sobre(pool),
    async transacao(fn) {
      const cliente = await pool.connect();
      try {
        await cliente.query('begin');
        const tx: Banco = {
          ...sobre(cliente),
          transacao: (f) => f(tx),
          fechar: async () => {},
        };
        const r = await fn(tx);
        await cliente.query('commit');
        return r;
      } catch (e) {
        await cliente.query('rollback');
        throw e;
      } finally {
        cliente.release();
      }
    },
    fechar: () => pool.end(),
  };
  return banco;
}

/** PostgreSQL embutido (PGlite). pasta = onde gravar; sem pasta = só na memória (testes). */
export async function conectarPGlite(pasta?: string): Promise<Banco> {
  const db = pasta ? new PGlite(pasta) : new PGlite();
  await db.waitReady;
  type Consulta = Pick<PGlite, 'query' | 'exec'>;
  const sobre = (c: Consulta): Omit<Banco, 'transacao' | 'fechar'> => ({
    async query(sql, params) {
      const r = await c.query(sql, params as any[]);
      return r.rows as any[];
    },
    async executar(sql) {
      await c.exec(sql);
    },
  });
  const banco: Banco = {
    ...sobre(db),
    transacao: (fn) =>
      db.transaction(async (t) => {
        const tx: Banco = { ...sobre(t as unknown as Consulta), transacao: (f) => f(tx), fechar: async () => {} };
        return fn(tx);
      }),
    fechar: () => db.close(),
  };
  return banco;
}

/** Banco de acordo com a configuração: PostgreSQL (DATABASE_URL) ou o embutido do computador. */
export async function conectarBanco(config: {
  ambiente?: string;
  databaseUrl: string;
  pastaDadosLocais: string;
  bancoCertificado: string;
  bancoSemConferirCertificado: boolean;
}): Promise<Banco> {
  if (!config.databaseUrl) return conectarPGlite(config.pastaDadosLocais);
  return conectarPostgres(config.databaseUrl, { certificado: config.bancoCertificado || undefined, semConferirCertificado: config.bancoSemConferirCertificado, obrigatorio: config.ambiente === 'production' });
}
