import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSource, Migrator } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource } from '../helpers/ds.js';
import { connectionOptions } from '../helpers/env.js';
import {
  ensureMigrationHistory,
  runMigrations,
} from '../../src/migrate.js';

const SUITE = 'G. Migrations';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectMigrations = path.join(root, 'migrations');

describe(SUITE, () => {
  let ds: DataSource | null = null;
  const tempDirs: string[] = [];

  afterEach(async () => {
    if (ds?.isInitialized) {
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  function writeTempMigration(dir: string, id: string): void {
    fs.mkdirSync(dir, { recursive: true });
    const table = `mig_${id.replace(/[^a-z0-9_]/gi, '_').slice(-20)}`;
    fs.writeFileSync(
      path.join(dir, `${id}.ts`),
      `import type { MigrationContext } from 'nobugdb-orm';
export const id = '${id}';
export async function up(ctx: MigrationContext): Promise<void> {
  await ctx.schema.createTable('${table}', (t) => {
    t.uuid('id').primary();
    t.string('name').notNull();
  });
}
export async function down(ctx: MigrationContext): Promise<void> {
  await ctx.schema.dropTable('${table}');
}
`,
      'utf8',
    );
  }

  it('bootstrap orm_migrations + Migrator.up works', async () => {
    await must(SUITE, 'bootstrap + Migrator.up', async () => {
      ds = await createTestDataSource();
      const applied = await runMigrations(ds, projectMigrations);
      expect(Array.isArray(applied)).toBe(true);
      const status = await new Migrator(ds, {
        migrationsDir: projectMigrations,
      }).status();
      expect(status.every((s) => s.applied)).toBe(true);
    });
  });

  it('Migrator.up is idempotent', async () => {
    await must(SUITE, 'Migrator.up idempotent', async () => {
      ds = await createTestDataSource();
      await runMigrations(ds, projectMigrations);
      const second = await runMigrations(ds, projectMigrations);
      expect(second).toEqual([]);
      const pending = await new Migrator(ds, {
        migrationsDir: projectMigrations,
      }).pending();
      expect(pending).toEqual([]);
    });
  });

  it('Migrator.down(1) then re-up on isolated history', async () => {
    await must(SUITE, 'down then re-up', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nobug-mig-'));
      tempDirs.push(dir);
      const id = `20260728150000_temp_${Date.now()}`;
      writeTempMigration(dir, id);

      const history = `orm_mig_${Date.now()}`;
      ds = await createTestDataSource();
      await ensureMigrationHistory(ds, history);
      const migrator = new Migrator(ds, {
        migrationsDir: dir,
        historyTable: history,
      });

      const up = await migrator.up();
      expect(up).toEqual([id]);
      const down = await migrator.down(1);
      expect(down).toEqual([id]);
      const reup = await migrator.up();
      expect(reup).toEqual([id]);
    });
  });

  it('probe: stock Migrator.up without bootstrap on missing history', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'Migrator without bootstrap history',
        title:
          'ensureHistoryTable throws when SELECT on missing table raises SERVER_ERROR',
        component: 'orm',
        severity: 'High',
        expected:
          'Migrator.up creates orm_migrations automatically when missing',
        repro:
          'Fresh DB without orm_migrations → new Migrator(ds).up() (no bootstrap)',
        notes:
          'Driver throws on ERROR| responses; ensureHistoryTable assumes success:false instead of catch.',
        bugId: 'BUG-MIG-HISTORY',
      },
      async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nobug-mig2-'));
        tempDirs.push(dir);
        const id = `20260728160000_probe_${Date.now()}`;
        writeTempMigration(dir, id);

        // Use a unique history table name that does not exist.
        const history = `missing_history_${Date.now()}`;
        ds = new DataSource({
          ...connectionOptions(),
          max: 2,
        });
        await ds.initialize();
        const migrator = new Migrator(ds, {
          migrationsDir: dir,
          historyTable: history,
        });
        const applied = await migrator.up();
        expect(applied).toEqual([id]);
      },
    );
  });

  it('CLI migration:status smoke', async () => {
    await must(SUITE, 'CLI migration:status', async () => {
      // Ensure history exists so status can succeed after ORM fix-or-workaround.
      ds = await createTestDataSource();
      await ensureMigrationHistory(ds);
      await ds.destroy();
      ds = null;

      const code = await new Promise<number>((resolve, reject) => {
        const child = spawn(
          'npx',
          ['nobugdb-orm', 'migration:status', '--config', 'nobugdb-orm.config.ts'],
          {
            cwd: root,
            env: process.env,
            stdio: 'pipe',
            shell: process.platform === 'win32',
          },
        );
        child.on('error', reject);
        child.on('exit', (c) => resolve(c ?? 1));
      });
      expect(code).toBe(0);
    });
  });

  it('probe: CLI migration:up without bootstrap on missing custom history', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'CLI migration:up without history bootstrap',
        title: 'CLI migration:up fails when history table is missing',
        component: 'orm',
        severity: 'High',
        expected: 'CLI creates history table and applies migrations',
        repro: 'npx nobugdb-orm migration:up on DB without orm_migrations',
        bugId: 'BUG-MIG-CLI',
        notes: 'Same root cause as BUG-MIG-HISTORY.',
      },
      async () => {
        // Documented failure mode: call Migrator path used by CLI without bootstrap.
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nobug-cli-'));
        tempDirs.push(dir);
        writeTempMigration(dir, `20260728170000_cli_${Date.now()}`);

        ds = new DataSource({ ...connectionOptions(), max: 2 });
        await ds.initialize();
        const history = `cli_missing_${Date.now()}`;
        await new Migrator(ds, {
          migrationsDir: dir,
          historyTable: history,
        }).up();
      },
    );
  });

  it('status after up reports applied', async () => {
    await must(SUITE, 'status after up', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nobug-status-'));
      tempDirs.push(dir);
      const id = `20260728180000_status_${Date.now()}`;
      writeTempMigration(dir, id);
      const history = `orm_status_${Date.now()}`;
      ds = await createTestDataSource();
      await ensureMigrationHistory(ds, history);
      const migrator = new Migrator(ds, {
        migrationsDir: dir,
        historyTable: history,
      });
      await migrator.up();
      const status = await migrator.status();
      expect(status).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id, applied: true }),
        ]),
      );
    });
  });

  it('double down is safe when nothing left', async () => {
    await must(SUITE, 'double-down safety', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nobug-ddown-'));
      tempDirs.push(dir);
      const id = `20260728181000_ddown_${Date.now()}`;
      writeTempMigration(dir, id);
      const history = `orm_ddown_${Date.now()}`;
      ds = await createTestDataSource();
      await ensureMigrationHistory(ds, history);
      const migrator = new Migrator(ds, {
        migrationsDir: dir,
        historyTable: history,
      });
      await migrator.up();
      expect(await migrator.down(1)).toEqual([id]);
      const second = await migrator.down(1);
      expect(second).toEqual([]);
    });
  });
});
