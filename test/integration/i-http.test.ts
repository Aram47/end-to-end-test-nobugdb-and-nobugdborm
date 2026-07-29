import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { must } from '../helpers/bugs.js';
import { createTestDataSource } from '../helpers/ds.js';
import { runMigrations } from '../../src/migrate.js';

const SUITE = 'I. HTTP Express';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const apiPort = Number(process.env.TEST_API_PORT ?? '3010');
const baseUrl = `http://127.0.0.1:${apiPort}`;

async function jsonFetch(
  method: string,
  urlPath: string,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers:
      body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = text;
    }
  }
  return { status: res.status, body: parsed };
}

function isUser(
  value: unknown,
): value is { id: string; email: string; name: string } {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.email === 'string' &&
    typeof row.name === 'string'
  );
}

async function waitForHealth(timeoutMs = 30_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // not ready
    }
    await delay(300);
  }
  throw new Error(`API did not become ready at ${baseUrl}/health`);
}

describe(SUITE, () => {
  let api: ChildProcess | null = null;

  beforeAll(async () => {
    const ds = await createTestDataSource();
    try {
      await runMigrations(ds, path.join(root, 'migrations'));
    } finally {
      await ds.destroy();
    }

    api = spawn('npx', ['tsx', 'src/index.ts'], {
      cwd: root,
      env: { ...process.env, PORT: String(apiPort) },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    api.stdout?.on('data', (chunk: Buffer) => {
      process.stdout.write(`[api] ${chunk.toString()}`);
    });
    api.stderr?.on('data', (chunk: Buffer) => {
      process.stderr.write(`[api] ${chunk.toString()}`);
    });
    await waitForHealth();
  }, 90_000);

  afterAll(async () => {
    if (api && !api.killed) {
      api.kill('SIGTERM');
      await delay(500);
      if (!api.killed) {
        api.kill('SIGKILL');
      }
    }
  });

  it('GET /health returns 200', async () => {
    await must(SUITE, 'GET /health', async () => {
      const { status, body } = await jsonFetch('GET', '/health');
      expect(status).toBe(200);
      expect(body).toMatchObject({ ok: true });
    });
  });

  it('CRUD happy path', async () => {
    await must(SUITE, 'CRUD happy path', async () => {
      const suffix = randomUUID().slice(0, 8);
      const email = `ada-${suffix}@example.com`;
      const create = await jsonFetch('POST', '/users', {
        email,
        name: 'Ada',
      });
      expect(create.status).toBe(201);
      expect(isUser(create.body)).toBe(true);
      const userId = (create.body as { id: string }).id;

      const getOne = await jsonFetch('GET', `/users/${userId}`);
      expect(getOne.status).toBe(200);
      expect(getOne.body).toMatchObject({ id: userId, email });

      const list = await jsonFetch('GET', '/users');
      expect(list.status).toBe(200);
      expect(Array.isArray(list.body)).toBe(true);
      expect(
        (list.body as unknown[]).some(
          (row) => isUser(row) && row.id === userId,
        ),
      ).toBe(true);

      const patch = await jsonFetch('PATCH', `/users/${userId}`, {
        name: 'Ada Lovelace',
      });
      expect(patch.status).toBe(200);
      expect(patch.body).toMatchObject({ name: 'Ada Lovelace' });

      const del = await jsonFetch('DELETE', `/users/${userId}`);
      expect(del.status).toBe(204);

      const missing = await jsonFetch('GET', `/users/${userId}`);
      expect(missing.status).toBe(404);
    });
  });

  it('GET missing user returns 404', async () => {
    await must(SUITE, 'GET missing 404', async () => {
      const { status } = await jsonFetch('GET', `/users/${randomUUID()}`);
      expect(status).toBe(404);
    });
  });

  it('DELETE missing user returns 404', async () => {
    await must(SUITE, 'DELETE missing 404', async () => {
      const { status } = await jsonFetch('DELETE', `/users/${randomUUID()}`);
      expect(status).toBe(404);
    });
  });

  it('POST without fields returns 400', async () => {
    await must(SUITE, 'POST validation 400', async () => {
      const { status, body } = await jsonFetch('POST', '/users', {});
      expect(status).toBe(400);
      expect(body).toMatchObject({ error: expect.any(String) });
    });
  });

  it('PATCH empty body returns 400', async () => {
    await must(SUITE, 'PATCH empty 400', async () => {
      const create = await jsonFetch('POST', '/users', {
        email: `patch-${randomUUID().slice(0, 8)}@ex.com`,
        name: 'P',
      });
      const id = (create.body as { id: string }).id;
      const { status } = await jsonFetch('PATCH', `/users/${id}`, {});
      expect(status).toBe(400);
      await jsonFetch('DELETE', `/users/${id}`);
    });
  });

  it('duplicate email is rejected', async () => {
    await must(SUITE, 'duplicate email', async () => {
      const email = `dup-http-${randomUUID().slice(0, 8)}@ex.com`;
      const first = await jsonFetch('POST', '/users', {
        email,
        name: 'One',
      });
      expect(first.status).toBe(201);
      const second = await jsonFetch('POST', '/users', {
        email,
        name: 'Two',
      });
      expect(second.status).toBeGreaterThanOrEqual(400);
      await jsonFetch('DELETE', `/users/${(first.body as { id: string }).id}`);
    });
  });

  it('concurrent POST /users', async () => {
    await must(SUITE, 'concurrent POST', async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          jsonFetch('POST', '/users', {
            email: `conc-${i}-${randomUUID().slice(0, 8)}@ex.com`,
            name: `C${i}`,
          }),
        ),
      );
      expect(results.every((r) => r.status === 201)).toBe(true);
      await Promise.all(
        results.map((r) =>
          jsonFetch('DELETE', `/users/${(r.body as { id: string }).id}`),
        ),
      );
    });
  });

  it('malformed JSON returns 400', async () => {
    await must(SUITE, 'malformed JSON 400', async () => {
      const res = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{bad',
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string };
      expect(typeof body.error).toBe('string');
    });
  });

  it('PATCH email-only updates email', async () => {
    await must(SUITE, 'PATCH partial email-only', async () => {
      const create = await jsonFetch('POST', '/users', {
        email: `partial-${randomUUID().slice(0, 8)}@ex.com`,
        name: 'KeepName',
      });
      const id = (create.body as { id: string }).id;
      const nextEmail = `partial-next-${randomUUID().slice(0, 8)}@ex.com`;
      const patch = await jsonFetch('PATCH', `/users/${id}`, {
        email: nextEmail,
      });
      expect(patch.status).toBe(200);
      expect(patch.body).toMatchObject({ email: nextEmail, name: 'KeepName' });
      await jsonFetch('DELETE', `/users/${id}`);
    });
  });

  it('oversized JSON body is rejected', async () => {
    await must(SUITE, 'oversized body smoke', async () => {
      const huge = 'x'.repeat(1_200_000);
      const res = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'big@ex.com', name: huge }),
      });
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  });
});
