import pg from 'pg';

const globalForPool = globalThis as unknown as { nzPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!globalForPool.nzPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL ontbreekt');
    globalForPool.nzPool = new pg.Pool({ connectionString, max: 6, connectionTimeoutMillis: 3000, statement_timeout: 5000, lock_timeout: 1500, idle_in_transaction_session_timeout: 10000, application_name: 'newszoom-web' });
  }
  return globalForPool.nzPool;
}

/**
 * Voert queries uit namens één lezer: de RLS-policies (nz_eigen) laten dan alleen diens eigen rijen zien,
 * ook als een query per ongeluk zonder WHERE gebruiker = … geschreven is. Tweede verdedigingslinie naast de
 * expliciete filters; de worker en beheerqueries draaien zonder deze instelling.
 */
export async function alsGebruiker<T>(gebruiker: string, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('nz.gebruiker', $1, true)`, [gebruiker]);
    const uit = await fn(c);
    await c.query('COMMIT');
    return uit;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
