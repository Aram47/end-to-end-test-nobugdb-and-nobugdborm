import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryBuilder, defineEntity } from 'nobugdb-orm';
import type { DataSource } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'D. Repository / EntityManager / UoW';

interface UserRow {
  id: string;
  email: string;
  name: string;
}

describe(SUITE, () => {
  let ds: DataSource | null = null;
  let table = '';

  afterEach(async () => {
    if (ds?.isInitialized && table) {
      await dropTable(ds, table);
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    table = '';
  });

  async function setup(): Promise<{
    ds: DataSource;
    User: ReturnType<typeof defineEntity<UserRow>>;
  }> {
    table = uniqueTable('repo_users');
    const User = defineEntity<UserRow>({
      name: `RepoUser_${table}`,
      tableName: table,
      columns: {
        id: { type: 'UUID', primary: true },
        email: { type: 'STRING', unique: true },
        name: { type: 'STRING' },
      },
    });
    ds = await createTestDataSource([User]);
    await ds.pool.query(
      `CREATE TABLE ${table} (id UUID PRIMARY KEY, email STRING UNIQUE, name STRING)`,
    );
    return { ds, User };
  }

  it('probe: Repository insert/find/update/delete/save/count', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'Repository CRUD',
        title: 'Repository CRUD fails on INSERT PREPARE ($n) against Docker image',
        component: 'db',
        severity: 'High',
        expected: 'insert/find/update/delete/save/count succeed',
        repro: 'ds.getRepository(User).insert(...); findById; update; delete; count',
        notes:
          'Repository.insert uses QueryBuilder.executeCommand → PREPARE INSERT with $n. SELECT PREPARE may work.',
        bugId: 'BUG-PREPARE-REPO',
      },
      async () => {
        const { ds: db, User } = await setup();
        const repo = db.getRepository(User);
        const id = randomUUID();
        const created = await repo.insert({
          id,
          email: `r-${id.slice(0, 8)}@ex.com`,
          name: 'Repo',
        });
        expect(created.id).toBe(id);

        const found = await repo.findById(id);
        expect(found?.email).toBe(created.email);

        await repo.update({ id }, { name: 'Updated' });
        const updated = await repo.findById(id);
        expect(updated?.name).toBe('Updated');

        expect(await repo.count()).toBeGreaterThanOrEqual(1);
        await repo.save({ id, email: created.email, name: 'Saved' });
        await repo.delete({ id });
        expect(await repo.findById(id)).toBeNull();
      },
    );
  });

  it('probe: EntityManager persist/flush/remove + Identity Map', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'EM UnitOfWork + IdentityMap',
        title: 'EntityManager flush fails on INSERT PREPARE against Docker image',
        component: 'db',
        severity: 'High',
        expected: 'persist+flush inserts; identity map returns same object',
        repro: 'em.persist(user); await em.flush(); em.findById twice',
        notes: 'Same root cause as BUG-PREPARE-INSERT / BUG-PREPARE-REPO.',
        bugId: 'BUG-PREPARE-UOW',
      },
      async () => {
        const { ds: db, User } = await setup();
        const em = db.manager;
        const id = randomUUID();
        const user = em.create(User, {
          id,
          email: `uow-${id.slice(0, 8)}@ex.com`,
          name: 'UoW',
        });
        em.persist(user);
        await em.flush();

        const a = await em.getRepository(User).findById(id);
        const b = await em.getRepository(User).findById(id);
        expect(a).not.toBeNull();
        expect(a).toBe(b);

        if (a) {
          a.name = 'Dirty';
          await em.flush();
        }
        em.remove(a!);
        await em.flush();
        expect(await em.getRepository(User).findById(id)).toBeNull();
      },
    );
  });

  it('raw SQL CRUD on entity table still works (must-pass baseline)', async () => {
    await must(SUITE, 'raw SQL baseline without Repository', async () => {
      const { ds: db } = await setup();
      const id = randomUUID();
      const email = `raw-${id.slice(0, 8)}@ex.com`;
      const insert = await db.pool.query(
        `INSERT INTO ${table} (id, email, name) VALUES ('${id}', '${email}', 'Raw')`,
      );
      expect(insert.success).toBe(true);
      const select = await db.pool.query(
        `SELECT name FROM ${table} WHERE id = '${id}'`,
      );
      expect(select.rows[0]?.[0]).toBe('Raw');
    });
  });

  it('toSql insert then count/find baseline', async () => {
    await must(SUITE, 'toSql count find baseline', async () => {
      const { ds: db } = await setup();
      const id = randomUUID();
      const email = `tosql-${id.slice(0, 8)}@ex.com`;
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(table)
          .values({ id, email, name: 'CountMe' })
          .toSql().sql,
      );
      const { sql: countSql } = new QueryBuilder(db.pool)
        .select('id')
        .from(table)
        .where({ email })
        .toSql();
      const found = await db.pool.query(countSql);
      expect(found.rows.length).toBe(1);
      expect(found.rows[0]?.[0]).toBe(id);
    });
  });
});
