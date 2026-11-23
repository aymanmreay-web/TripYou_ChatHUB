/**
 * تجمع اتصالات Postgres مشترك (singleton) لكل عمليات السيرفر الثقيلة
 * (الويب هوك، المؤشرات، محرك الحملات) — بدل فتح اتصال جديد لكل طلب.
 * ملاحظة: استيراد pg ديناميكي (نفس نمط api/contacts/stats) لتفادي مشاكل تجميع Next.
 */
const globalForPg = globalThis as any;

const DB_URL = process.env.DATABASE_URL;

function requireDbUrl(): string {
  if (!DB_URL) {
    const message =
      'DATABASE_URL is not set — database connection is unavailable. Set DATABASE_URL in the server environment.';
    console.error('[pg] ' + message);
    throw new Error(message);
  }
  return DB_URL;
}

export async function getPool(): Promise<any> {
  requireDbUrl();
  if (!globalForPg.__hubPgPool) {
    // @ts-ignore — pg بدون أنواع (نفس نمط api/contacts/stats)
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: requireDbUrl(),
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
    pool.on('error', (err: Error) => {
      console.error('[pg pool] idle client error:', err.message);
    });
    globalForPg.__hubPgPool = pool;
  }
  return globalForPg.__hubPgPool;
}

/** استعلام سريع باتصال من التجمع */
export async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const pool = await getPool();
  const res = await pool.query(sql, params);
  return res.rows as T[];
}

/** تنفيذ عمليات معقدة أو معاملات (Transactions) عبر عميل مخصص */
export async function withClient<T>(fn: (client: any) => Promise<T>): Promise<T> {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}
