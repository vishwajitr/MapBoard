import { Pool, type PoolClient } from 'pg';

declare global {
  // Reuse the pool across hot reloads in development.
  var __mapboardPool: Pool | undefined;
}

export function pool(): Pool {
  if (!globalThis.__mapboardPool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    globalThis.__mapboardPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return globalThis.__mapboardPool;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
