import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import { Migrator, QueryBuilder } from 'nobugdb-orm';
import type { DataSource } from 'nobugdb-orm';
import { must, probe, recordProbePass } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';
import { connectionOptions } from '../helpers/env.js';
import { ensureMigrationHistory } from '../../src/migrate.js';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = 'N. Persistence';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function composeRestart(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn('docker', ['compose', 'restart', 'nobugdb'], {
      cwd: root,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`restart exit ${code}`)),
    );
  });
}

function tcpReady(timeoutMs = 2000): Promise<boolean> {
  const { host, port } = connectionOptions();
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}

async function waitForQuery(
  sql: string,
  deadlineMs = 90_000,
): Promise<{ ds: DataSource; rows: unknown[][] }> {
  const started = Date.now();
  let ds: DataSource | null = null;
  for (;;) {
    if (!(await tcpReady())) {
      if (Date.now() - started > deadlineMs) {
        throw new Error('DB TCP not ready after restart');
      }
      await new Promise((r) => setTimeout(r, 500));
      continue;
    }
    try {
      ds = await createTestDataSource();
      const ping = await ds.pool.query(sql);
      if (ping.success) {
        return { ds, rows: ping.rows as unknown[][] };
      }
    } catch {
      // retry
    }
    if (Date.now() - started > deadlineMs) {
      throw new Error('DB not ready after restart');
    }
    await new Promise((r) => setTimeout(r, 500));
    if (ds?.isInitialized) {
      await ds.destroy().catch(() => undefined);
      ds = null;
    }
  }
}

describe(SUITE, () => {
  let ds: DataSource | null = null;
  let table = '';
  const tempDirs: string[] = [];

  afterEach(async () => {
    if (ds?.isInitialized) {
      if (table) await dropTable(ds, table);
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    table = '';
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('data survives DataSource destroy and reconnect', async () => {
    await must(SUITE, 'persist across DS reconnect', async () => {
      table = uniqueTable('persist');
      const ds1 = await createTestDataSource();
      await ds1.pool.query(
        `CREATE TABLE ${table} (id UUID PRIMARY KEY, label STRING)`,
      );
      const id = randomUUID();
      await ds1.pool.query(
        new QueryBuilder(ds1.pool)
          .insertInto(table)
          .values({ id, label: 'alive' })
          .toSql().sql,
      );
      await ds1.destroy();

      ds = await createTestDataSource();
      const result = await ds.pool.query(
        `SELECT label FROM ${table} WHERE id = '${id}'`,
      );
      expect(result.success).toBe(true);
      expect(result.rows[0]?.[0]).toBe('alive');
    });
  });

  it(
    'container restart: non-tx data persists; probe Migrator history durability',
    async () => {
      const enabled = process.env.TEST_DB_RESTART === '1';
      if (!enabled) {
        recordProbePass(
          SUITE,
          'container restart persistence skipped',
          'Not tested: set TEST_DB_RESTART=1 to exercise docker compose restart',
        );
        recordProbePass(
          SUITE,
          'Migrator history after restart skipped',
          'Not tested: set TEST_DB_RESTART=1',
        );
        return;
      }

      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nobug-persist-mig-'));
      tempDirs.push(dir);
      const migId = `20260729190000_persist_${Date.now()}`;
      const migTable = `mig_p_${Date.now().toString(36)}`;
      fs.writeFileSync(
        path.join(dir, `${migId}.ts`),
        `import type { MigrationContext } from 'nobugdb-orm';
export const id = '${migId}';
export async function up(ctx: MigrationContext): Promise<void> {
  await ctx.schema.createTable('${migTable}', (t) => {
    t.uuid('id').primary();
  });
}
export async function down(ctx: MigrationContext): Promise<void> {
  await ctx.schema.dropTable('${migTable}');
}
`,
        'utf8',
      );

      table = uniqueTable('persist_rst');
      const history = `orm_hist_${Date.now()}`;
      ds = await createTestDataSource();
      await ds.pool.query(
        `CREATE TABLE ${table} (id UUID PRIMARY KEY, label STRING)`,
      );
      const rowId = randomUUID();
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(table)
          .values({ id: rowId, label: 'after-restart' })
          .toSql().sql,
      );

      await ensureMigrationHistory(ds, history);
      const migrator = new Migrator(ds, {
        migrationsDir: dir,
        historyTable: history,
      });
      expect(await migrator.up()).toEqual([migId]);
      await ds.destroy();
      ds = null;

      await composeRestart();

      await must(SUITE, 'container restart persistence', async () => {
        const ready = await waitForQuery(
          `SELECT label FROM ${table} WHERE id = '${rowId}'`,
        );
        ds = ready.ds;
        expect(ready.rows[0]?.[0]).toBe('after-restart');
      });

      await probe(
        {
          suite: SUITE,
          name: 'Migrator transactional history after restart',
          title:
            'Migrator history rows written inside pool.transaction are lost after container restart',
          component: 'db',
          severity: 'Critical',
          expected:
            'history rows from Migrator.up remain after docker compose restart',
          repro:
            'Migrator.up (transactional DDL+history) → compose restart → SELECT id FROM history',
          bugId: 'BUG-MIG-TX-DURABILITY',
          notes:
            'CREATE TABLE from the same transaction remains; non-transactional INSERTs persist. Stand syncs history on already-exists in runMigrations.',
        },
        async () => {
          if (!ds?.isInitialized) {
            ds = await createTestDataSource();
          }
          const after = await ds.pool.query(
            `SELECT id FROM ${history} WHERE id = '${migId}'`,
          );
          expect(after.rows[0]?.[0]).toBe(migId);
        },
      );

      if (ds?.isInitialized) {
        await dropTable(ds, history);
        await dropTable(ds, migTable);
      }
    },
    120_000,
  );
});
