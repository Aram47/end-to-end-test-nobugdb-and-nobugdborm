import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryBuilder, sql } from 'nobugdb-orm';
import type { DataSource } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'C. QueryBuilder';

describe(SUITE, () => {
  let ds: DataSource | null = null;
  let users = '';
  let posts = '';

  afterEach(async () => {
    if (ds?.isInitialized) {
      if (posts) await dropTable(ds, posts);
      if (users) await dropTable(ds, users);
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    users = '';
    posts = '';
  });

  async function setup(): Promise<DataSource> {
    ds = await createTestDataSource();
    users = uniqueTable('qb_users');
    posts = uniqueTable('qb_posts');
    await ds.pool.query(
      `CREATE TABLE ${users} (id UUID PRIMARY KEY, email STRING, name STRING)`,
    );
    await ds.pool.query(
      `CREATE TABLE ${posts} (id UUID PRIMARY KEY, title STRING, authorId UUID)`,
    );
    return ds;
  }

  it('SELECT/WHERE/ORDER/LIMIT/OFFSET via toSql', async () => {
    await must(SUITE, 'select where order limit offset', async () => {
      const db = await setup();
      const ids = [randomUUID(), randomUUID(), randomUUID()];
      for (let i = 0; i < ids.length; i++) {
        const { sql: insertSql } = new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id: ids[i], email: `u${i}@ex.com`, name: `U${i}` })
          .toSql();
        await db.pool.query(insertSql);
      }

      const { sql: selectSql } = new QueryBuilder(db.pool)
        .select('email')
        .from(users)
        .orderBy('email', 'ASC')
        .limit(2)
        .offset(1)
        .toSql();
      const result = await db.pool.query(selectSql);
      expect(result.success).toBe(true);
      expect(result.rows.length).toBe(2);
    });
  });

  it('INSERT/UPDATE/DELETE via toSql', async () => {
    await must(SUITE, 'insert update delete toSql', async () => {
      const db = await setup();
      const id = randomUUID();
      const insert = new QueryBuilder(db.pool)
        .insertInto(users)
        .values({ id, email: 'a@ex.com', name: 'A' })
        .toSql();
      expect((await db.pool.query(insert.sql)).success).toBe(true);

      const update = new QueryBuilder(db.pool)
        .update(users)
        .set({ name: 'B' })
        .where({ id })
        .toSql();
      expect((await db.pool.query(update.sql)).success).toBe(true);

      const select = new QueryBuilder(db.pool)
        .select('name')
        .from(users)
        .where({ id })
        .toSql();
      const row = await db.pool.query(select.sql);
      expect(row.rows[0]?.[0]).toBe('B');

      const del = new QueryBuilder(db.pool)
        .deleteFrom(users)
        .where({ id })
        .toSql();
      expect((await db.pool.query(del.sql)).success).toBe(true);
    });
  });

  it('INNER and LEFT JOIN via toSql', async () => {
    await must(SUITE, 'inner and left join', async () => {
      const db = await setup();
      const uid = randomUUID();
      const orphan = randomUUID();
      const pid = randomUUID();
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id: uid, email: 'j@ex.com', name: 'Joiner' })
          .toSql().sql,
      );
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id: orphan, email: 'o@ex.com', name: 'Orphan' })
          .toSql().sql,
      );
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(posts)
          .values({ id: pid, title: 'Hello', authorId: uid })
          .toSql().sql,
      );

      const inner = new QueryBuilder(db.pool)
        .select(`${users}.name`, `${posts}.title`)
        .from(users)
        .innerJoin(posts, `${posts}.authorId = ${users}.id`)
        .toSql();
      const innerRes = await db.pool.query(inner.sql);
      expect(innerRes.success).toBe(true);
      expect(innerRes.rows.length).toBe(1);

      const left = new QueryBuilder(db.pool)
        .select(`${users}.name`, `${posts}.title`)
        .from(users)
        .leftJoin(posts, `${posts}.authorId = ${users}.id`)
        .orderBy(`${users}.email`, 'ASC')
        .toSql();
      const leftRes = await db.pool.query(left.sql);
      expect(leftRes.success).toBe(true);
      expect(leftRes.rows.length).toBe(2);
    });
  });

  it('aggregates via sql.count toSql', async () => {
    await must(SUITE, 'aggregate count', async () => {
      const db = await setup();
      const id = randomUUID();
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id, email: 'c@ex.com', name: 'C' })
          .toSql().sql,
      );
      const { sql: countSql } = new QueryBuilder(db.pool)
        .select(sql.count('*'))
        .from(users)
        .toSql();
      const result = await db.pool.query(countSql);
      expect(result.success).toBe(true);
      expect(Number(result.rows[0]?.[0])).toBeGreaterThanOrEqual(1);
    });
  });

  it('probe: QueryBuilder.execute SELECT (PREPARE) against Docker', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'QueryBuilder.execute SELECT prepared path',
        title: 'Docker NoBugDB rejects PREPARE for SELECT',
        component: 'db',
        severity: 'High',
        expected: 'execute() runs SELECT via PREPARE/EXECUTE',
        repro:
          'new QueryBuilder(pool).select(...).from(t).where({id}).execute()',
        bugId: 'BUG-PREPARE-SELECT',
      },
      async () => {
        const db = await setup();
        const id = randomUUID();
        await db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(users)
            .values({ id, email: 'p@ex.com', name: 'P' })
            .toSql().sql,
        );
        const rows = await new QueryBuilder(db.pool)
          .select('email')
          .from(users)
          .where({ id })
          .execute();
        expect(rows.length).toBe(1);
        expect(rows[0]?.email).toBe('p@ex.com');
      },
    );
  });

  it('probe: QueryBuilder.executeCommand INSERT (PREPARE $n)', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'QueryBuilder.executeCommand INSERT prepared',
        title: 'Docker NoBugDB rejects PREPARE INSERT with $n placeholders',
        component: 'db',
        severity: 'High',
        expected: 'INSERT via PREPARE/EXECUTE with $1..$n succeeds',
        repro:
          'new QueryBuilder(pool).insertInto(t).values({...}).executeCommand()',
        notes:
          'SELECT PREPARE may work while INSERT PREPARE fails with Parse Error: Expected value in INSERT. Blocks Repository/UoW.',
        bugId: 'BUG-PREPARE-INSERT',
      },
      async () => {
        const db = await setup();
        const id = randomUUID();
        await new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id, email: 'prep@ex.com', name: 'Prep' })
          .executeCommand();
        const { sql } = new QueryBuilder(db.pool)
          .select('email')
          .from(users)
          .where({ id })
          .toSql();
        const result = await db.pool.query(sql);
        expect(result.rows[0]?.[0]).toBe('prep@ex.com');
      },
    );
  });

  it('WHERE multi-field and ORDER DESC via toSql', async () => {
    await must(SUITE, 'where multi-field order desc', async () => {
      const db = await setup();
      const idA = randomUUID();
      const idB = randomUUID();
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id: idA, email: 'a@ex.com', name: 'Alpha' })
          .toSql().sql,
      );
      await db.pool.query(
        new QueryBuilder(db.pool)
          .insertInto(users)
          .values({ id: idB, email: 'b@ex.com', name: 'Beta' })
          .toSql().sql,
      );

      const { sql: multi } = new QueryBuilder(db.pool)
        .select('name')
        .from(users)
        .where({ email: 'a@ex.com', name: 'Alpha' })
        .toSql();
      const multiRes = await db.pool.query(multi);
      expect(multiRes.rows[0]?.[0]).toBe('Alpha');

      const { sql: desc } = new QueryBuilder(db.pool)
        .select('email')
        .from(users)
        .orderBy('email', 'DESC')
        .toSql();
      const descRes = await db.pool.query(desc);
      expect(descRes.rows[0]?.[0]).toBe('b@ex.com');
    });
  });

  it('probe: LIMIT 0 returns empty', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'LIMIT 0 empty result',
        title: 'LIMIT 0 is ignored or returns all rows',
        component: 'db',
        severity: 'Medium',
        expected: 'LIMIT 0 yields zero rows',
        repro: 'QueryBuilder.select(...).limit(0).toSql()',
        bugId: 'BUG-LIMIT-0',
      },
      async () => {
        const db = await setup();
        const id = randomUUID();
        await db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(users)
            .values({ id, email: 'lim0@ex.com', name: 'L0' })
            .toSql().sql,
        );
        const { sql: limit0 } = new QueryBuilder(db.pool)
          .select('email')
          .from(users)
          .limit(0)
          .toSql();
        const limRes = await db.pool.query(limit0);
        expect(limRes.rows.length).toBe(0);
      },
    );
  });

  it('probe: UPDATE/DELETE executeCommand PREPARE', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'UPDATE DELETE executeCommand prepared',
        title: 'Docker NoBugDB rejects PREPARE for UPDATE/DELETE',
        component: 'db',
        severity: 'High',
        expected: 'UPDATE/DELETE via executeCommand succeeds',
        repro: 'QueryBuilder.update(...).executeCommand()',
        bugId: 'BUG-PREPARE-UPDATE',
      },
      async () => {
        const db = await setup();
        const id = randomUUID();
        await db.pool.query(
          new QueryBuilder(db.pool)
            .insertInto(users)
            .values({ id, email: 'upd@ex.com', name: 'Before' })
            .toSql().sql,
        );
        await new QueryBuilder(db.pool)
          .update(users)
          .set({ name: 'After' })
          .where({ id })
          .executeCommand();
        const { sql } = new QueryBuilder(db.pool)
          .select('name')
          .from(users)
          .where({ id })
          .toSql();
        const result = await db.pool.query(sql);
        expect(result.rows[0]?.[0]).toBe('After');
      },
    );
  });
});
