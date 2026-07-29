import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { QueryBuilder } from 'nobugdb-orm';
import { must } from '../helpers/bugs.js';
import { makeUserInput, uniqueEmail } from '../helpers/factories.js';
import {
  isPost,
  isUser,
  startTestHttpServer,
  type TestHttpServer,
} from '../helpers/http.js';

const SUITE = 'K. HTTP E2E flows';

describe(SUITE, () => {
  let http: TestHttpServer;

  beforeAll(async () => {
    http = await startTestHttpServer();
  }, 90_000);

  afterAll(async () => {
    await http?.close();
  });

  it('user with N posts → nested list → delete user leaves orphan posts', async () => {
    await must(SUITE, 'user posts then delete user orphans', async () => {
      const userRes = await http.jsonFetch('POST', '/users', makeUserInput());
      const authorId = (userRes.body as { id: string }).id;

      const created = await Promise.all(
        ['P1', 'P2', 'P3'].map((title) =>
          http.jsonFetch('POST', `/users/${authorId}/posts`, { title }),
        ),
      );
      expect(created.every((r) => r.status === 201)).toBe(true);

      const nested = await http.jsonFetch('GET', `/users/${authorId}/posts`);
      expect(nested.status).toBe(200);
      expect((nested.body as unknown[]).length).toBe(3);

      const delUser = await http.jsonFetch('DELETE', `/users/${authorId}`);
      expect(delUser.status).toBe(204);

      const stillThere = await Promise.all(
        created.map((r) =>
          http.jsonFetch('GET', `/posts/${(r.body as { id: string }).id}`),
        ),
      );
      // No FK cascade in schema — posts remain (orphan behavior documented).
      expect(stillThere.every((r) => r.status === 200)).toBe(true);

      await Promise.all(
        created.map((r) =>
          http.jsonFetch('DELETE', `/posts/${(r.body as { id: string }).id}`),
        ),
      );
    });
  });

  it('POST /tx/create-user-with-post commits both rows', async () => {
    await must(SUITE, 'tx create-user-with-post commit', async () => {
      const email = uniqueEmail('tx-ok');
      const res = await http.jsonFetch('POST', '/tx/create-user-with-post', {
        email,
        name: 'Tx User',
        title: 'Tx Post',
      });
      expect(res.status).toBe(201);
      const body = res.body as {
        user: { id: string; email: string };
        post: { id: string; authorId: string };
      };
      expect(isUser(body.user)).toBe(true);
      expect(isPost(body.post)).toBe(true);
      expect(body.post.authorId).toBe(body.user.id);

      const userGet = await http.jsonFetch('GET', `/users/${body.user.id}`);
      const postGet = await http.jsonFetch('GET', `/posts/${body.post.id}`);
      expect(userGet.status).toBe(200);
      expect(postGet.status).toBe(200);

      await http.jsonFetch('DELETE', `/posts/${body.post.id}`);
      await http.jsonFetch('DELETE', `/users/${body.user.id}`);
    });
  });

  it('POST /tx/fail-midway rolls back user insert', async () => {
    await must(SUITE, 'tx fail-midway rollback', async () => {
      const email = uniqueEmail('tx-fail');
      const res = await http.jsonFetch('POST', '/tx/fail-midway', {
        email,
        name: 'Should Roll Back',
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ rolledBack: true });
      const userId = (res.body as { userId: string }).userId;

      const userGet = await http.jsonFetch('GET', `/users/${userId}`);
      expect(userGet.status).toBe(404);

      const { sql } = new QueryBuilder(http.ds.pool)
        .select('id')
        .from('users')
        .where({ email })
        .toSql();
      const q = await http.ds.pool.query(sql);
      expect(q.success).toBe(true);
      expect(q.rows.length).toBe(0);
    });
  });

  it('invalid data rejected before persistence', async () => {
    await must(SUITE, 'invalid rejected before persist', async () => {
      const before = await http.jsonFetch('GET', '/users');
      const beforeCount = Array.isArray(before.body) ? before.body.length : 0;

      const bad = await http.jsonFetch('POST', '/users', { email: 1, name: 2 });
      expect(bad.status).toBe(400);

      const after = await http.jsonFetch('GET', '/users');
      const afterCount = Array.isArray(after.body) ? after.body.length : 0;
      expect(afterCount).toBe(beforeCount);
    });
  });

  it('UNIQUE email conflict maps to error response', async () => {
    await must(SUITE, 'unique email conflict mapping', async () => {
      const email = uniqueEmail('uniq');
      const first = await http.jsonFetch('POST', '/users', {
        email,
        name: 'One',
      });
      expect(first.status).toBe(201);

      const second = await http.jsonFetch('POST', '/users', {
        email,
        name: 'Two',
      });
      expect(second.status).toBeGreaterThanOrEqual(400);
      expect(second.body).toMatchObject({ error: expect.any(String) });

      await http.jsonFetch(
        'DELETE',
        `/users/${(first.body as { id: string }).id}`,
      );
    });
  });
});
