import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import { defineEntity } from 'nobugdb-orm';
import { nobugdbMiddleware } from 'nobugdb-orm/express';
import type { DataSource, EntityManager } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'E. Transactions';

interface TxRow {
  id: string;
  label: string;
}

describe(SUITE, () => {
  let ds: DataSource | null = null;
  let table = '';
  let server: Server | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => {
        server!.close(() => resolve());
      });
      server = null;
    }
    if (ds?.isInitialized && table) {
      await dropTable(ds, table);
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    table = '';
  });

  async function setup(): Promise<DataSource> {
    table = uniqueTable('tx');
    const Entity = defineEntity<TxRow>({
      name: `Tx_${table}`,
      tableName: table,
      columns: {
        id: { type: 'UUID', primary: true },
        label: { type: 'STRING' },
      },
    });
    ds = await createTestDataSource([Entity]);
    await ds.pool.query(
      `CREATE TABLE ${table} (id UUID PRIMARY KEY, label STRING)`,
    );
    return ds;
  }

  it('raw BEGIN/COMMIT persists rows', async () => {
    await must(SUITE, 'raw BEGIN COMMIT', async () => {
      const db = await setup();
      const id1 = randomUUID();
      const id2 = randomUUID();
      await db.pool.transaction(async (conn) => {
        await conn.query(
          `INSERT INTO ${table} (id, label) VALUES ('${id1}', 'a')`,
        );
        await conn.query(
          `INSERT INTO ${table} (id, label) VALUES ('${id2}', 'b')`,
        );
      });
      const result = await db.pool.query(`SELECT id FROM ${table}`);
      expect(result.rows.length).toBe(2);
    });
  });

  it('raw transaction rolls back on throw', async () => {
    await must(SUITE, 'raw ROLLBACK on throw', async () => {
      const db = await setup();
      const id = randomUUID();
      await expect(
        db.pool.transaction(async (conn) => {
          await conn.query(
            `INSERT INTO ${table} (id, label) VALUES ('${id}', 'x')`,
          );
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      const result = await db.pool.query(
        `SELECT id FROM ${table} WHERE id = '${id}'`,
      );
      expect(result.rows.length).toBe(0);
    });
  });

  it('DataSource.transaction with raw SQL commits', async () => {
    await must(SUITE, 'DataSource.transaction raw SQL', async () => {
      const db = await setup();
      const id = randomUUID();
      await db.transaction(async (em: EntityManager) => {
        await em.query(
          `INSERT INTO ${table} (id, label) VALUES ('${id}', 'ds-tx')`,
        );
      });
      const result = await db.pool.query(
        `SELECT label FROM ${table} WHERE id = '${id}'`,
      );
      expect(result.rows[0]?.[0]).toBe('ds-tx');
    });
  });

  it('probe: nested BEGIN is rejected or handled', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'nested BEGIN behavior',
        title: 'Nested transactions unsupported or mis-handled',
        component: 'orm',
        severity: 'Medium',
        expected:
          'Nested BEGIN throws NESTED_TX_UNSUPPORTED (or equivalent clear error)',
        repro: 'pool.transaction(async c => { await c.query("BEGIN") })',
        bugId: 'BUG-NESTED-TX',
      },
      async () => {
        const db = await setup();
        await expect(
          db.pool.transaction(async (conn) => {
            await conn.query('BEGIN');
            await conn.query(
              `INSERT INTO ${table} (id, label) VALUES ('${randomUUID()}', 'n')`,
            );
          }),
        ).rejects.toThrow();
      },
    );
  });

  it('probe: Express middleware transactionPerRequest commit/rollback', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'Express transaction middleware',
        title: 'Express per-request transaction commit/rollback',
        component: 'integration',
        severity: 'Medium',
        expected: 'Failed request rolls back inserts; success commits',
        repro: 'nobugdbMiddleware({ transaction: true }) + insert in handler',
        bugId: 'BUG-EXPRESS-TX',
      },
      async () => {
        const db = await setup();
        const app = express();
        app.use(express.json());
        app.use(
          nobugdbMiddleware({
            dataSource: db,
            perRequestTransaction: true,
          }),
        );

        app.post('/ok', async (req, res) => {
          const id = randomUUID();
          await req.em.query(
            `INSERT INTO ${table} (id, label) VALUES ('${id}', 'ok')`,
          );
          res.json({ id });
        });

        app.post('/fail', async (req, _res, next) => {
          const id = randomUUID();
          await req.em.query(
            `INSERT INTO ${table} (id, label) VALUES ('${id}', 'fail')`,
          );
          next(new Error('handler failed'));
        });

        app.use(
          (
            err: unknown,
            _req: express.Request,
            res: express.Response,
            _next: express.NextFunction,
          ) => {
            res.status(500).json({
              error: err instanceof Error ? err.message : 'error',
            });
          },
        );

        const port = 3100 + Math.floor(Math.random() * 200);
        await new Promise<void>((resolve) => {
          server = app.listen(port, '127.0.0.1', () => resolve());
        });

        const okRes = await fetch(`http://127.0.0.1:${port}/ok`, {
          method: 'POST',
        });
        expect(okRes.status).toBe(200);

        const failRes = await fetch(`http://127.0.0.1:${port}/fail`, {
          method: 'POST',
        });
        expect(failRes.status).toBe(500);

        const all = await db.pool.query(`SELECT label FROM ${table}`);
        const labels = all.rows.map((r) => r[0]);
        expect(labels).toContain('ok');
        expect(labels).not.toContain('fail');
      },
    );
  });

  it('concurrent two transactions', async () => {
    await must(SUITE, 'concurrent two-tx updates', async () => {
      const db = await setup();
      const id1 = randomUUID();
      const id2 = randomUUID();
      await Promise.all([
        db.pool.transaction(async (conn) => {
          await conn.query(
            `INSERT INTO ${table} (id, label) VALUES ('${id1}', 't1')`,
          );
        }),
        db.pool.transaction(async (conn) => {
          await conn.query(
            `INSERT INTO ${table} (id, label) VALUES ('${id2}', 't2')`,
          );
        }),
      ]);
      const all = await db.pool.query(`SELECT id FROM ${table}`);
      expect(all.rows.length).toBe(2);
    });
  });

  it('connection usable after rolled-back throw', async () => {
    await must(SUITE, 'sticky connection after throw', async () => {
      const db = await setup();
      const failId = randomUUID();
      await expect(
        db.pool.transaction(async (conn) => {
          await conn.query(
            `INSERT INTO ${table} (id, label) VALUES ('${failId}', 'x')`,
          );
          throw new Error('rollback-me');
        }),
      ).rejects.toThrow('rollback-me');

      const okId = randomUUID();
      await db.pool.transaction(async (conn) => {
        await conn.query(
          `INSERT INTO ${table} (id, label) VALUES ('${okId}', 'ok')`,
        );
      });
      const result = await db.pool.query(
        `SELECT label FROM ${table} WHERE id = '${okId}'`,
      );
      expect(result.rows[0]?.[0]).toBe('ok');
    });
  });
});
