import path from 'node:path';
import { DataSource, Migrator } from 'nobugdb-orm';

/**
 * Bootstrap CREATE so Migrator.up() can proceed when the history table is missing.
 * ORM 0.1.3+ also auto-creates history; this remains a defensive fallback for the app.
 */
export async function ensureMigrationHistory(
  ds: DataSource,
  tableName = 'orm_migrations',
): Promise<void> {
  try {
    await ds.pool.query(`SELECT id FROM ${tableName} LIMIT 1`);
  } catch {
    const created = await ds.pool.query(
      `CREATE TABLE ${tableName} (id STRING PRIMARY KEY, applied_at STRING NOT NULL)`,
    );
    if (!created.success) {
      throw new Error(
        created.message || `Failed to create history table ${tableName}`,
      );
    }
  }
}

function sqlStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * When tables already exist but history rows are missing/out of sync (observed after
 * some container restarts), mark pending migration ids as applied without re-running DDL.
 */
async function syncHistoryForPending(
  ds: DataSource,
  migrator: Migrator,
): Promise<string[]> {
  const pending = await migrator.pending();
  const appliedAt = sqlStringLiteral(new Date().toISOString());
  for (const id of pending) {
    const result = await ds.pool.query(
      `INSERT INTO orm_migrations (id, applied_at) VALUES (${sqlStringLiteral(id)}, ${appliedAt})`,
    );
    if (!result.success) {
      throw new Error(
        result.message || `Failed to sync migration history for ${id}`,
      );
    }
  }
  return pending;
}

export async function runMigrations(
  ds: DataSource,
  migrationsDir = './migrations',
): Promise<string[]> {
  await ensureMigrationHistory(ds);
  const absoluteDir = path.resolve(migrationsDir);
  const migrator = new Migrator(ds, { migrationsDir: absoluteDir });
  try {
    return await migrator.up();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/already exists/i.test(message)) {
      throw err;
    }
    return syncHistoryForPending(ds, migrator);
  }
}
