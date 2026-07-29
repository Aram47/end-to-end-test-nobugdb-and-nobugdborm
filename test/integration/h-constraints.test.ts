import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryBuilder } from 'nobugdb-orm';
import type { DataSource } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'H. Constraints';

describe(SUITE, () => {
  let ds: DataSource | null = null;
  const tables: string[] = [];

  afterEach(async () => {
    if (ds?.isInitialized) {
      for (const t of [...tables].reverse()) {
        await dropTable(ds, t);
      }
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    tables.length = 0;
  });

  async function setupUsers(): Promise<{ ds: DataSource; table: string }> {
    ds = await createTestDataSource();
    const table = uniqueTable('c_users');
    tables.push(table);
    await ds.pool.query(
      `CREATE TABLE ${table} (
        id UUID PRIMARY KEY,
        email STRING UNIQUE NOT NULL,
        name STRING NOT NULL
      )`,
    );
    return { ds, table };
  }

  it('UNIQUE violation on duplicate email', async () => {
    await must(SUITE, 'UNIQUE violation', async () => {
      const { ds: db, table } = await setupUsers();
      const email = `dup-${randomUUID().slice(0, 8)}@ex.com`;
      const a = randomUUID();
      const b = randomUUID();
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(table)
          .values({ id: a, email, name: 'A' })
          .toSql().sql,
      );
      await expect(
        db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(table)
            .values({ id: b, email, name: 'B' })
            .toSql().sql,
        ),
      ).rejects.toThrow();
    });
  });

  it('NOT NULL violation', async () => {
    await must(SUITE, 'NOT NULL violation', async () => {
      const { ds: db, table } = await setupUsers();
      await expect(
        db.pool.query(
          `INSERT INTO ${table} (id, email, name) VALUES ('${randomUUID()}', 'x@ex.com', NULL)`,
        ),
      ).rejects.toThrow();
    });
  });

  it('PRIMARY KEY violation', async () => {
    await must(SUITE, 'PRIMARY KEY violation', async () => {
      const { ds: db, table } = await setupUsers();
      const id = randomUUID();
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(table)
          .values({ id, email: `pk1-${id.slice(0, 8)}@ex.com`, name: 'A' })
          .toSql().sql,
      );
      await expect(
        db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(table)
            .values({
              id,
              email: `pk2-${id.slice(0, 8)}@ex.com`,
              name: 'B',
            })
            .toSql().sql,
        ),
      ).rejects.toThrow();
    });
  });

  it('CREATE/DROP INDEX', async () => {
    await must(SUITE, 'CREATE DROP INDEX', async () => {
      const { ds: db, table } = await setupUsers();
      const idx = `idx_${table}`;
      const create = await db.pool.query(
        `CREATE INDEX ${idx} ON ${table} (email)`,
      );
      expect(create.success).toBe(true);
      const drop = await db.pool.query(`DROP INDEX ${idx}`);
      expect(drop.success).toBe(true);
    });
  });

  it('probe: FOREIGN KEY constraint', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'FOREIGN KEY enforcement',
        title: 'FOREIGN KEY DDL or enforcement unsupported/broken in Docker image',
        component: 'db',
        severity: 'Medium',
        expected: 'FK prevents orphan insert / cascades as declared',
        repro: 'CREATE TABLE child (... REFERENCES parent(id)); INSERT orphan',
        bugId: 'BUG-FK',
      },
      async () => {
        ds = await createTestDataSource();
        const parent = uniqueTable('fk_parent');
        const child = uniqueTable('fk_child');
        tables.push(parent, child);
        await ds.pool.query(
          `CREATE TABLE ${parent} (id UUID PRIMARY KEY, name STRING)`,
        );
        const fk = await ds.pool.query(
          `CREATE TABLE ${child} (
            id UUID PRIMARY KEY,
            parentId UUID,
            FOREIGN KEY (parentId) REFERENCES ${parent}(id)
          )`,
        );
        expect(fk.success).toBe(true);
        await expect(
          ds.pool.query(
            `INSERT INTO ${child} (id, parentId) VALUES ('${randomUUID()}', '${randomUUID()}')`,
          ),
        ).rejects.toThrow();
      },
    );
  });

  it('UNIQUE + UUID PK enforcement', async () => {
    await must(SUITE, 'unique email and UUID PK', async () => {
      const { ds: db, table } = await setupUsers();
      const email = `ascii-${randomUUID().slice(0, 6)}@ex.com`;
      const id = randomUUID();
      const first = await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(table)
          .values({ id, email, name: 'Plain' })
          .toSql().sql,
      );
      expect(first.success).toBe(true);

      await expect(
        db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(table)
            .values({ id: randomUUID(), email, name: 'Dup' })
            .toSql().sql,
        ),
      ).rejects.toThrow();

      await expect(
        db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(table)
            .values({
              id,
              email: `other-${randomUUID().slice(0, 6)}@ex.com`,
              name: 'PK',
            })
            .toSql().sql,
        ),
      ).rejects.toThrow();
    });
  });

  it('probe: UNIQUE unicode email', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'unicode email unique',
        title: 'Unicode email INSERT rejected by constraints/parser',
        component: 'db',
        severity: 'Low',
        expected: 'Unicode local-part email inserts and UNIQUE enforces',
        repro: "INSERT email with ユニーク-...@ex.com",
        bugId: 'BUG-UNICODE-EMAIL',
      },
      async () => {
        const { ds: db, table } = await setupUsers();
        const email = `ユニーク-${randomUUID().slice(0, 6)}@ex.com`;
        const insert = await db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(table)
            .values({ id: randomUUID(), email, name: 'Unicode' })
            .toSql().sql,
        );
        expect(insert.success).toBe(true);
      },
    );
  });
});
