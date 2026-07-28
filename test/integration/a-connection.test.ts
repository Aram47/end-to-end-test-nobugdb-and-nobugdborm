import { afterEach, describe, expect, it } from 'vitest';
import { Connection } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import {
  createTestClient,
  createTestConnection,
  createTestDataSource,
  createTestPool,
  dropTable,
} from '../helpers/ds.js';
import { connectionOptions } from '../helpers/env.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'A. Connection / Driver / Pool';

describe(SUITE, () => {
  const cleanup: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanup.length > 0) {
      const fn = cleanup.pop();
      if (fn) {
        await fn().catch(() => undefined);
      }
    }
  });

  it('connects via Connection and runs CREATE/INSERT/SELECT/DROP', async () => {
    await must(SUITE, 'Connection CRUD smoke', async () => {
      const conn = await createTestConnection();
      cleanup.push(async () => {
        await conn.close();
      });
      const table = uniqueTable('conn');
      const create = await conn.query(
        `CREATE TABLE ${table} (id UUID PRIMARY KEY, name STRING)`,
      );
      expect(create.success).toBe(true);
      const insert = await conn.query(
        `INSERT INTO ${table} (id, name) VALUES ('11111111-1111-1111-1111-111111111111', 'alice')`,
      );
      expect(insert.success).toBe(true);
      const select = await conn.query(`SELECT name FROM ${table}`);
      expect(select.success).toBe(true);
      expect(select.rows.length).toBe(1);
      expect(select.rows[0]?.[0]).toBe('alice');
      await conn.query(`DROP TABLE ${table}`);
    });
  });

  it('connects via Client and pings', async () => {
    await must(SUITE, 'Client connect + ping', async () => {
      const client = await createTestClient();
      cleanup.push(async () => {
        await client.end();
      });
      await client.ping();
      const result = await client.query(
        `CREATE TABLE ${uniqueTable('cli')} (id INT PRIMARY KEY)`,
      );
      expect(result.success).toBe(true);
    });
  });

  it('runs Pool.query and supports max concurrent queries', async () => {
    await must(SUITE, 'Pool concurrent queries', async () => {
      const pool = await createTestPool(4);
      cleanup.push(async () => {
        await pool.end();
      });
      const table = uniqueTable('pool');
      await pool.query(
        `CREATE TABLE ${table} (id INT PRIMARY KEY, label STRING)`,
      );
      await Promise.all(
        [1, 2, 3, 4].map((n) =>
          pool.query(
            `INSERT INTO ${table} (id, label) VALUES (${n}, 'n${n}')`,
          ),
        ),
      );
      const select = await pool.query(`SELECT id FROM ${table} ORDER BY id`);
      expect(select.success).toBe(true);
      expect(select.rows.length).toBe(4);
      await pool.query(`DROP TABLE ${table}`);
    });
  });

  it('DataSource initialize/destroy works', async () => {
    await must(SUITE, 'DataSource initialize/destroy', async () => {
      const ds = await createTestDataSource();
      cleanup.push(async () => {
        await ds.destroy();
      });
      expect(ds.isInitialized).toBe(true);
      const table = uniqueTable('ds');
      const result = await ds.pool.query(
        `CREATE TABLE ${table} (id UUID PRIMARY KEY)`,
      );
      expect(result.success).toBe(true);
      await dropTable(ds, table);
      await ds.destroy();
      expect(ds.isInitialized).toBe(false);
    });
  });

  it('connection refused on bad port', async () => {
    await must(SUITE, 'connection refused on bad port', async () => {
      await expect(
        Connection.connect({
          host: connectionOptions().host,
          port: 1,
          connectTimeoutMs: 1_000,
        }),
      ).rejects.toThrow();
    });
  });

  it('probe: Client remains usable after simple query errors', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'Client recovers after bad SQL',
        title: 'Client/connection stays usable after SERVER_ERROR',
        component: 'orm',
        severity: 'Medium',
        expected: 'Subsequent valid query succeeds after a failed query',
        repro: 'client.query(bad); client.query(CREATE TABLE...)',
        bugId: 'BUG-CONN-RECOVER',
      },
      async () => {
        const client = await createTestClient();
        cleanup.push(async () => {
          await client.end();
        });
        await expect(
          client.query('SELECT * FROM __no_such_table_xyz__'),
        ).rejects.toThrow();
        const table = uniqueTable('recover');
        const ok = await client.query(
          `CREATE TABLE ${table} (id INT PRIMARY KEY)`,
        );
        expect(ok.success).toBe(true);
        await client.query(`DROP TABLE ${table}`);
      },
    );
  });
});
