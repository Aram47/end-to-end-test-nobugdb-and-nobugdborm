import type { Server } from 'node:http';
import type { DataSource } from 'nobugdb-orm';
import { createApp } from '../../src/app.js';
import { createTestDataSource } from './ds.js';
import { UserEntity } from '../../src/entities/user.js';
import { PostEntity } from '../../src/entities/post.js';
import { runMigrations } from '../../src/migrate.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface JsonResponse {
  status: number;
  body: unknown;
  headers: Headers;
}

export interface TestHttpServer {
  baseUrl: string;
  ds: DataSource;
  jsonFetch(
    method: string,
    urlPath: string,
    body?: unknown,
    init?: { headers?: Record<string, string>; rawBody?: string },
  ): Promise<JsonResponse>;
  close(): Promise<void>;
}

export async function startTestHttpServer(): Promise<TestHttpServer> {
  const ds = await createTestDataSource([UserEntity, PostEntity]);
  await runMigrations(ds, path.join(root, 'migrations'));

  const app = createApp(ds);
  const server: Server = await new Promise((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });

  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('failed to bind ephemeral port');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    ds,
    async jsonFetch(method, urlPath, body, init) {
      const headers: Record<string, string> = { ...(init?.headers ?? {}) };
      let payload: string | undefined;
      if (init?.rawBody !== undefined) {
        payload = init.rawBody;
        if (!headers['content-type']) {
          headers['content-type'] = 'application/json';
        }
      } else if (body !== undefined) {
        payload = JSON.stringify(body);
        headers['content-type'] = headers['content-type'] ?? 'application/json';
      }

      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: payload,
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
      return { status: res.status, body: parsed, headers: res.headers };
    },
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await ds.destroy().catch(() => undefined);
    },
  };
}

export function isUser(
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

export function isPost(
  value: unknown,
): value is { id: string; title: string; authorId: string } {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.title === 'string' &&
    typeof row.authorId === 'string'
  );
}
