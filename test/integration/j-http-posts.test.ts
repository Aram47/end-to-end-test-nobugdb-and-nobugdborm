import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { must } from '../helpers/bugs.js';
import { makePostInput, makeUserInput } from '../helpers/factories.js';
import {
  isPost,
  isUser,
  startTestHttpServer,
  type TestHttpServer,
} from '../helpers/http.js';

const SUITE = 'J. HTTP Posts';

describe(SUITE, () => {
  let http: TestHttpServer;

  beforeAll(async () => {
    http = await startTestHttpServer();
  }, 90_000);

  afterAll(async () => {
    await http?.close();
  });

  it('GET /health returns 200', async () => {
    await must(SUITE, 'GET /health', async () => {
      const { status, body } = await http.jsonFetch('GET', '/health');
      expect(status).toBe(200);
      expect(body).toMatchObject({ ok: true });
    });
  });

  it('CRUD happy path for posts', async () => {
    await must(SUITE, 'CRUD happy path', async () => {
      const userRes = await http.jsonFetch('POST', '/users', makeUserInput());
      expect(userRes.status).toBe(201);
      expect(isUser(userRes.body)).toBe(true);
      const authorId = (userRes.body as { id: string }).id;

      const create = await http.jsonFetch(
        'POST',
        '/posts',
        makePostInput(authorId, { title: 'Hello' }),
      );
      expect(create.status).toBe(201);
      expect(isPost(create.body)).toBe(true);
      const postId = (create.body as { id: string }).id;

      const getOne = await http.jsonFetch('GET', `/posts/${postId}`);
      expect(getOne.status).toBe(200);
      expect(getOne.body).toMatchObject({ id: postId, title: 'Hello', authorId });

      const list = await http.jsonFetch('GET', '/posts');
      expect(list.status).toBe(200);
      expect(Array.isArray(list.body)).toBe(true);
      expect(
        (list.body as unknown[]).some((row) => isPost(row) && row.id === postId),
      ).toBe(true);

      const patch = await http.jsonFetch('PATCH', `/posts/${postId}`, {
        title: 'Updated',
      });
      expect(patch.status).toBe(200);
      expect(patch.body).toMatchObject({ title: 'Updated' });

      const del = await http.jsonFetch('DELETE', `/posts/${postId}`);
      expect(del.status).toBe(204);

      const missing = await http.jsonFetch('GET', `/posts/${postId}`);
      expect(missing.status).toBe(404);

      await http.jsonFetch('DELETE', `/users/${authorId}`);
    });
  });

  it('GET/PATCH/DELETE missing post returns 404', async () => {
    await must(SUITE, 'missing post 404', async () => {
      const id = randomUUID();
      expect((await http.jsonFetch('GET', `/posts/${id}`)).status).toBe(404);
      expect(
        (await http.jsonFetch('PATCH', `/posts/${id}`, { title: 'x' })).status,
      ).toBe(404);
      expect((await http.jsonFetch('DELETE', `/posts/${id}`)).status).toBe(404);
    });
  });

  it('POST validation returns 400', async () => {
    await must(SUITE, 'POST validation 400', async () => {
      const missingTitle = await http.jsonFetch('POST', '/posts', {
        authorId: randomUUID(),
      });
      expect(missingTitle.status).toBe(400);

      const emptyTitle = await http.jsonFetch('POST', '/posts', {
        title: '   ',
        authorId: randomUUID(),
      });
      expect(emptyTitle.status).toBe(400);

      const missingAuthor = await http.jsonFetch('POST', '/posts', {
        title: 'ok',
      });
      expect(missingAuthor.status).toBe(400);
    });
  });

  it('malformed JSON returns 400', async () => {
    await must(SUITE, 'malformed JSON 400', async () => {
      const { status, body } = await http.jsonFetch('POST', '/posts', undefined, {
        rawBody: '{not-json',
      });
      expect(status).toBe(400);
      expect(body).toMatchObject({ error: expect.any(String) });
    });
  });

  it('create post for missing author returns 404', async () => {
    await must(SUITE, 'missing author 404', async () => {
      const { status, body } = await http.jsonFetch('POST', '/posts', {
        title: 'orphan attempt',
        authorId: randomUUID(),
      });
      expect(status).toBe(404);
      expect(body).toMatchObject({ error: 'author not found' });
    });
  });

  it('nested GET/POST /users/:id/posts', async () => {
    await must(SUITE, 'nested user posts', async () => {
      const userRes = await http.jsonFetch('POST', '/users', makeUserInput());
      const authorId = (userRes.body as { id: string }).id;

      const missingUser = await http.jsonFetch(
        'GET',
        `/users/${randomUUID()}/posts`,
      );
      expect(missingUser.status).toBe(404);

      const create = await http.jsonFetch('POST', `/users/${authorId}/posts`, {
        title: 'Nested',
      });
      expect(create.status).toBe(201);
      expect(create.body).toMatchObject({ title: 'Nested', authorId });

      const list = await http.jsonFetch('GET', `/users/${authorId}/posts`);
      expect(list.status).toBe(200);
      expect(Array.isArray(list.body)).toBe(true);
      expect((list.body as unknown[]).length).toBeGreaterThanOrEqual(1);

      await http.jsonFetch(
        'DELETE',
        `/posts/${(create.body as { id: string }).id}`,
      );
      await http.jsonFetch('DELETE', `/users/${authorId}`);
    });
  });

  it('unicode title accepted', async () => {
    await must(SUITE, 'unicode title', async () => {
      const userRes = await http.jsonFetch('POST', '/users', makeUserInput());
      const authorId = (userRes.body as { id: string }).id;
      const title = 'Заголовок 日本語 🚀';
      const create = await http.jsonFetch('POST', '/posts', {
        title,
        authorId,
      });
      expect(create.status).toBe(201);
      expect(create.body).toMatchObject({ title });
      await http.jsonFetch(
        'DELETE',
        `/posts/${(create.body as { id: string }).id}`,
      );
      await http.jsonFetch('DELETE', `/users/${authorId}`);
    });
  });

  it('create → update → read; create → delete → 404', async () => {
    await must(SUITE, 'update and delete flows', async () => {
      const userRes = await http.jsonFetch('POST', '/users', makeUserInput());
      const authorId = (userRes.body as { id: string }).id;

      const a = await http.jsonFetch(
        'POST',
        '/posts',
        makePostInput(authorId, { title: 'A' }),
      );
      const aId = (a.body as { id: string }).id;
      const patched = await http.jsonFetch('PATCH', `/posts/${aId}`, {
        title: 'A2',
      });
      expect(patched.status).toBe(200);
      const read = await http.jsonFetch('GET', `/posts/${aId}`);
      expect(read.body).toMatchObject({ title: 'A2' });

      const b = await http.jsonFetch(
        'POST',
        '/posts',
        makePostInput(authorId, { title: 'B' }),
      );
      const bId = (b.body as { id: string }).id;
      expect((await http.jsonFetch('DELETE', `/posts/${bId}`)).status).toBe(204);
      expect((await http.jsonFetch('GET', `/posts/${bId}`)).status).toBe(404);

      await http.jsonFetch('DELETE', `/posts/${aId}`);
      await http.jsonFetch('DELETE', `/users/${authorId}`);
    });
  });

  it('concurrent POST /posts', async () => {
    await must(SUITE, 'concurrent POST', async () => {
      const userRes = await http.jsonFetch('POST', '/users', makeUserInput());
      const authorId = (userRes.body as { id: string }).id;
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          http.jsonFetch('POST', '/posts', {
            title: `Conc-${i}-${randomUUID().slice(0, 4)}`,
            authorId,
          }),
        ),
      );
      expect(results.every((r) => r.status === 201)).toBe(true);
      await Promise.all(
        results.map((r) =>
          http.jsonFetch('DELETE', `/posts/${(r.body as { id: string }).id}`),
        ),
      );
      await http.jsonFetch('DELETE', `/users/${authorId}`);
    });
  });
});
