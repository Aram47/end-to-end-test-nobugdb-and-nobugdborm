import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../helpers/bugs.js';
import { makeUserInput } from '../helpers/factories.js';
import { createTestPool } from '../helpers/ds.js';
import {
  startTestHttpServer,
  type TestHttpServer,
} from '../helpers/http.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUITE = 'M. Performance smoke';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RESULTS_DIR = path.join(root, 'test-results');

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx]!;
}

describe(SUITE, () => {
  let http: TestHttpServer;

  beforeAll(async () => {
    http = await startTestHttpServer();
  }, 90_000);

  afterAll(async () => {
    await http?.close();
  });

  it('N=50 sequential CRUD latency baseline', async () => {
    await must(SUITE, '50 CRUD latency baseline', async () => {
      const samples: number[] = [];
      const createdUserIds: string[] = [];
      const createdPostIds: string[] = [];

      for (let i = 0; i < 50; i++) {
        const t0 = performance.now();
        const user = await http.jsonFetch('POST', '/users', makeUserInput({
          name: `Perf ${i}`,
        }));
        expect(user.status).toBe(201);
        const authorId = (user.body as { id: string }).id;
        createdUserIds.push(authorId);

        const post = await http.jsonFetch('POST', '/posts', {
          title: `PerfPost ${i}`,
          authorId,
        });
        expect(post.status).toBe(201);
        createdPostIds.push((post.body as { id: string }).id);
        samples.push(performance.now() - t0);
      }

      samples.sort((a, b) => a - b);
      const summary = {
        n: samples.length,
        p50: percentile(samples, 50),
        p95: percentile(samples, 95),
        p99: percentile(samples, 99),
        max: samples[samples.length - 1],
      };

      fs.mkdirSync(RESULTS_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(RESULTS_DIR, 'perf-smoke.json'),
        JSON.stringify(summary, null, 2),
        'utf8',
      );

      expect(summary.p50).toBeGreaterThan(0);
      expect(summary.n).toBe(50);

      await Promise.all(
        createdPostIds.map((id) => http.jsonFetch('DELETE', `/posts/${id}`)),
      );
      await Promise.all(
        createdUserIds.map((id) => http.jsonFetch('DELETE', `/users/${id}`)),
      );
    });
  }, 120_000);

  it('pool concurrent 8x SELECT', async () => {
    await must(SUITE, 'pool concurrent 8 SELECT', async () => {
      const pool = await createTestPool(8);
      try {
        const results = await Promise.all(
          Array.from({ length: 8 }, async () => {
            const t = `perf_${Math.random().toString(36).slice(2, 8)}`;
            await pool.query(`CREATE TABLE ${t} (id INT PRIMARY KEY)`);
            const r = await pool.query(`SELECT id FROM ${t}`);
            await pool.query(`DROP TABLE ${t}`);
            return r;
          }),
        );
        expect(results.every((r) => r.success)).toBe(true);
      } finally {
        await pool.end();
      }
    });
  });
});
