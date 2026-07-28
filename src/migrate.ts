import path from 'node:path';
import { DataSource, Migrator } from 'nobugdb-orm';

/**
 * nobugdb-orm 0.1.x probes the history table with SELECT and throws when missing.
 * Bootstrap CREATE so Migrator.up() can proceed on a fresh database.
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

export async function runMigrations(
  ds: DataSource,
  migrationsDir = './migrations',
): Promise<string[]> {
  await ensureMigrationHistory(ds);
  const absoluteDir = path.resolve(migrationsDir);
  const migrator = new Migrator(ds, { migrationsDir: absoluteDir });
  return migrator.up();
}
