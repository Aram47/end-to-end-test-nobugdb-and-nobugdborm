import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryBuilder, defineEntity, MAX_RELATION_DEPTH } from 'nobugdb-orm';
import type { DataSource } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'F. Relations';

interface RelUser {
  id: string;
  name: string;
}

interface RelPost {
  id: string;
  title: string;
  authorId: string;
}

interface RelProfile {
  id: string;
  bio: string;
  userId: string;
}

describe(SUITE, () => {
  let ds: DataSource | null = null;
  let usersTable = '';
  let postsTable = '';
  let profilesTable = '';

  afterEach(async () => {
    if (ds?.isInitialized) {
      if (profilesTable) await dropTable(ds, profilesTable);
      if (postsTable) await dropTable(ds, postsTable);
      if (usersTable) await dropTable(ds, usersTable);
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    usersTable = '';
    postsTable = '';
    profilesTable = '';
  });

  it('JOIN hydrate via QueryBuilder.toSql (must-pass without Repository)', async () => {
    await must(SUITE, 'M2O join via toSql', async () => {
      ds = await createTestDataSource();
      usersTable = uniqueTable('rel_users');
      postsTable = uniqueTable('rel_posts');
      await ds.pool.query(
        `CREATE TABLE ${usersTable} (id UUID PRIMARY KEY, name STRING)`,
      );
      await ds.pool.query(
        `CREATE TABLE ${postsTable} (id UUID PRIMARY KEY, title STRING, authorId UUID)`,
      );

      const uid = randomUUID();
      const pid = randomUUID();
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(usersTable)
          .values({ id: uid, name: 'Author' })
          .toSql().sql,
      );
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(postsTable)
          .values({ id: pid, title: 'Post', authorId: uid })
          .toSql().sql,
      );

      const { sql } = new QueryBuilder(ds.pool)
        .select(`${postsTable}.title`, `${usersTable}.name`)
        .from(postsTable)
        .innerJoin(
          usersTable,
          `${usersTable}.id = ${postsTable}.authorId`,
        )
        .toSql();
      const result = await ds.pool.query(sql);
      expect(result.success).toBe(true);
      expect(result.rows[0]?.[0]).toBe('Post');
      expect(result.rows[0]?.[1]).toBe('Author');
    });
  });

  it('probe: find with relations (Repository PREPARE path)', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'find with relations M2O/O2M',
        title: 'Relation loading via Repository fails on Docker PREPARE',
        component: 'db',
        severity: 'High',
        expected: 'find({ relations: ["posts"] }) hydrates children',
        repro: 'repo.find({ relations: ["posts"] })',
        bugId: 'BUG-PREPARE-RELATIONS',
      },
      async () => {
        usersTable = uniqueTable('rel_u');
        postsTable = uniqueTable('rel_p');

        const User = defineEntity<RelUser>({
          name: `RelUser_${usersTable}`,
          tableName: usersTable,
          columns: {
            id: { type: 'UUID', primary: true },
            name: { type: 'STRING' },
          },
          relations: {
            posts: {
              type: 'one-to-many',
              target: `RelPost_${postsTable}`,
              inverseSide: 'author',
            },
          },
        });

        const Post = defineEntity<RelPost>({
          name: `RelPost_${postsTable}`,
          tableName: postsTable,
          columns: {
            id: { type: 'UUID', primary: true },
            title: { type: 'STRING' },
            authorId: { type: 'UUID' },
          },
          relations: {
            author: {
              type: 'many-to-one',
              target: `RelUser_${usersTable}`,
              joinColumn: 'authorId',
              inverseSide: 'posts',
            },
          },
        });

        ds = await createTestDataSource([User, Post]);
        await ds.pool.query(
          `CREATE TABLE ${usersTable} (id UUID PRIMARY KEY, name STRING)`,
        );
        await ds.pool.query(
          `CREATE TABLE ${postsTable} (id UUID PRIMARY KEY, title STRING, authorId UUID)`,
        );

        const uid = randomUUID();
        const pid = randomUUID();
        const users = ds.getRepository(User);
        const posts = ds.getRepository(Post);
        await users.insert({ id: uid, name: 'A' });
        await posts.insert({ id: pid, title: 'T', authorId: uid });

        const loaded = await users.find({
          where: { id: uid },
          relations: ['posts'],
        });
        expect(loaded.length).toBe(1);
        expect((loaded[0] as RelUser & { posts?: RelPost[] }).posts?.length).toBe(
          1,
        );
      },
    );
  });

  it('probe: one-to-one Profile relation', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'one-to-one profile',
        title: 'One-to-one inverse side requires missing joinColumn (SchemaRegistry)',
        component: 'orm',
        severity: 'Medium',
        expected: 'Owning side with joinColumn is enough; inverse O2O loads',
        repro: 'defineEntity one-to-one + find({ relations: ["profile"] })',
        notes:
          'SchemaRegistry expects joinColumn profileId on the inverse User.profile relation even when Profile.user owns userId.',
        bugId: 'BUG-O2O-PROFILE',
      },
      async () => {
        usersTable = uniqueTable('o2o_u');
        profilesTable = uniqueTable('o2o_p');

        const User = defineEntity<RelUser>({
          name: `O2OUser_${usersTable}`,
          tableName: usersTable,
          columns: {
            id: { type: 'UUID', primary: true },
            name: { type: 'STRING' },
          },
          relations: {
            profile: {
              type: 'one-to-one',
              target: `O2OProfile_${profilesTable}`,
              inverseSide: 'user',
            },
          },
        });

        const Profile = defineEntity<RelProfile>({
          name: `O2OProfile_${profilesTable}`,
          tableName: profilesTable,
          columns: {
            id: { type: 'UUID', primary: true },
            bio: { type: 'STRING' },
            userId: { type: 'UUID' },
          },
          relations: {
            user: {
              type: 'one-to-one',
              target: `O2OUser_${usersTable}`,
              joinColumn: 'userId',
              inverseSide: 'profile',
            },
          },
        });

        ds = await createTestDataSource([User, Profile]);
        await ds.pool.query(
          `CREATE TABLE ${usersTable} (id UUID PRIMARY KEY, name STRING)`,
        );
        await ds.pool.query(
          `CREATE TABLE ${profilesTable} (id UUID PRIMARY KEY, bio STRING, userId UUID)`,
        );

        const uid = randomUUID();
        await ds.getRepository(User).insert({ id: uid, name: 'U' });
        await ds.getRepository(Profile).insert({
          id: randomUUID(),
          bio: 'bio',
          userId: uid,
        });

        const rows = await ds.getRepository(User).find({
          where: { id: uid },
          relations: ['profile'],
        });
        expect(
          (rows[0] as RelUser & { profile?: RelProfile | null }).profile?.bio,
        ).toBe('bio');
      },
    );
  });

  it('unknown relation path is rejected by ORM', async () => {
    await must(SUITE, 'unknown relation rejected', async () => {
      usersTable = uniqueTable('unk_u');
      const User = defineEntity<RelUser>({
        name: `UnkUser_${usersTable}`,
        tableName: usersTable,
        columns: {
          id: { type: 'UUID', primary: true },
          name: { type: 'STRING' },
        },
      });
      ds = await createTestDataSource([User]);
      await ds.pool.query(
        `CREATE TABLE ${usersTable} (id UUID PRIMARY KEY, name STRING)`,
      );

      await expect(
        ds.getRepository(User).find({ relations: ['nope'] }),
      ).rejects.toThrow();
    });
  });

  it('MAX_RELATION_DEPTH is a positive number', async () => {
    await must(SUITE, 'MAX_RELATION_DEPTH exported', async () => {
      expect(MAX_RELATION_DEPTH).toBeGreaterThan(0);
    });
  });

  it('filter join posts by authorId via toSql', async () => {
    await must(SUITE, 'join posts filter by authorId', async () => {
      ds = await createTestDataSource();
      usersTable = uniqueTable('rel_f_users');
      postsTable = uniqueTable('rel_f_posts');
      await ds.pool.query(
        `CREATE TABLE ${usersTable} (id UUID PRIMARY KEY, name STRING)`,
      );
      await ds.pool.query(
        `CREATE TABLE ${postsTable} (id UUID PRIMARY KEY, title STRING, authorId UUID)`,
      );
      const a1 = randomUUID();
      const a2 = randomUUID();
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(usersTable)
          .values({ id: a1, name: 'A1' })
          .toSql().sql,
      );
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(usersTable)
          .values({ id: a2, name: 'A2' })
          .toSql().sql,
      );
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(postsTable)
          .values({ id: randomUUID(), title: 'P1', authorId: a1 })
          .toSql().sql,
      );
      await ds.pool.query(
        new QueryBuilder(ds.pool)
          .insertInto(postsTable)
          .values({ id: randomUUID(), title: 'P2', authorId: a2 })
          .toSql().sql,
      );

      const { sql } = new QueryBuilder(ds.pool)
        .select(`${postsTable}.title`, `${usersTable}.name`)
        .from(postsTable)
        .innerJoin(usersTable, `${usersTable}.id = ${postsTable}.authorId`)
        .where({ authorId: a1 })
        .toSql();
      const result = await ds.pool.query(sql);
      expect(result.success).toBe(true);
      expect(result.rows.length).toBe(1);
      expect(result.rows[0]?.[0]).toBe('P1');
      expect(result.rows[0]?.[1]).toBe('A1');
    });
  });
});
