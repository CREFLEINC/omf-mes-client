
export interface SqlDatabase {
  run(sql: string, params?: unknown[]): void;
  exec(sql: string, params?: unknown[]): Array<{ columns: string[]; values: unknown[][] }>;
  export(): Uint8Array;
  close(): void;
}

export interface QueuedRequest {
  id: number;
  endpoint: string;
  payload: string;
  createdAt: string;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS cache (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint   TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

export class LocalDb {
  constructor(private readonly db: SqlDatabase) {
    this.db.run(SCHEMA);
  }

  putCache(key: string, value: string, fetchedAt: string): void {
    this.db.run(
      'INSERT INTO cache (key, value, fetched_at) VALUES (?, ?, ?) ' +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at',
      [key, value, fetchedAt],
    );
  }

  getCache(key: string): string | undefined {
    const rows = this.db.exec('SELECT value FROM cache WHERE key = ?', [key]);
    return firstCell(rows) as string | undefined;
  }

  enqueue(endpoint: string, payload: string, createdAt: string): void {
    this.db.run('INSERT INTO outbox (endpoint, payload, created_at) VALUES (?, ?, ?)', [
      endpoint,
      payload,
      createdAt,
    ]);
  }

  peekQueue(limit = 10): QueuedRequest[] {
    const rows = this.db.exec(
      'SELECT id, endpoint, payload, created_at FROM outbox ORDER BY id ASC LIMIT ?',
      [limit],
    );
    const table = rows[0];
    if (table === undefined) return [];
    return table.values.map((row) => ({
      id: Number(row[0]),
      endpoint: String(row[1]),
      payload: String(row[2]),
      createdAt: String(row[3]),
    }));
  }

  dequeue(id: number): void {
    this.db.run('DELETE FROM outbox WHERE id = ?', [id]);
  }

  queueSize(): number {
    const rows = this.db.exec('SELECT COUNT(*) FROM outbox');
    return Number(firstCell(rows) ?? 0);
  }

  export(): Uint8Array {
    return this.db.export();
  }

  close(): void {
    this.db.close();
  }
}

function firstCell(rows: Array<{ values: unknown[][] }>): unknown {
  return rows[0]?.values[0]?.[0];
}
