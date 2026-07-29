import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { QueryBuilder, escapeLiteral, quoteIdent } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { makeUserInput } from '../helpers/factories.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';
import {
  startTestHttpServer,
  type TestHttpServer,
} from '../helpers/http.js';
import type { DataSource } from 'nobugdb-orm';

const SUITE = 'L. Security';

describe(SUITE, () => {
  let http: TestHttpServer;
  let ds: DataSource | null = null;
  let table = '';

  beforeAll(async () => {
    http = await startTestHttpServer();
  }, 90_000);

  afterAll(async () => {
    await http?.close();
    if (ds?.isInitialized) {
      if (table) await dropTable(ds, table);
      await ds.destroy().catch(() => undefined);
    }
  });

  it('injection-looking name without quotes stores safely', async () => {
    await must(SUITE, 'API injection-like literals', async () => {
      const payload = 'DROP TABLE users; --';
      const create = await http.jsonFetch('POST', '/users', {
        email: `inj-${Date.now()}@ex.com`,
        name: payload,
      });
      expect(create.status).toBe(201);
      const id = (create.body as { id: string }).id;
      expect(create.body).toMatchObject({ name: payload });

      const health = await http.jsonFetch('GET', '/health');
      expect(health.status).toBe(200);

      const get = await http.jsonFetch('GET', `/users/${id}`);
      expect(get.status).toBe(200);
      expect(get.body).toMatchObject({ name: payload });

      await http.jsonFetch('DELETE', `/users/${id}`);
    });
  });

  it('probe: single-quote escape in STRING literals', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'single-quote STRING escape',
        title: 'DB/parser rejects escaped single quotes in STRING literals',
        component: 'db',
        severity: 'Critical',
        expected: "Strings containing ' round-trip via '' SQL escaping",
        repro: "insert values({ s: \"x'; DROP TABLE t; --\" }).toSql()",
        bugId: 'BUG-QUOTE-ESCAPE',
        notes:
          'TypeMapper emits SQL-standard doubled quotes; Docker NoBugDB parse fails on them.',
      },
      async () => {
        ds = await createTestDataSource();
        table = uniqueTable('sec_q');
        await ds.pool.query(
          `CREATE TABLE ${table} (id INT PRIMARY KEY, s STRING)`,
        );
        const evil = "a'; DROP TABLE secrets; --";
        expect(escapeLiteral(evil)).toContain("''");
        await ds.pool.query(
          new QueryBuilder(ds.pool)
            .insertInto(table)
            .values({ id: 1, s: evil })
            .toSql().sql,
        );
        const select = await ds.pool.query(
          `SELECT s FROM ${table} WHERE id = 1`,
        );
        expect(select.rows[0]?.[0]).toBe(evil);
      },
    );
  });

  it('quoteIdent accepts safe identifiers and rejects whitespace', async () => {
    await must(SUITE, 'quoteIdent smoke', async () => {
      expect(quoteIdent('users')).toBe('users');
      expect(() => quoteIdent('weird name')).toThrow();
    });
  });

  it('error responses do not leak host/port secrets', async () => {
    await must(SUITE, 'error body no connection secrets', async () => {
      const user = await http.jsonFetch('POST', '/users', makeUserInput());
      const authorId = (user.body as { id: string }).id;
      const bad = await http.jsonFetch('POST', '/posts', {
        title: 'x',
        authorId: 'not-a-uuid-!!!!!!!!!!',
      });
      expect(bad.status).toBeGreaterThanOrEqual(400);
      const text = JSON.stringify(bad.body);
      expect(text).not.toMatch(/NOBUGDB_PASSWORD/i);
      expect(text).not.toMatch(/255\.255\.255\.255/);
      await http.jsonFetch('DELETE', `/users/${authorId}`);
    });
  });
});
