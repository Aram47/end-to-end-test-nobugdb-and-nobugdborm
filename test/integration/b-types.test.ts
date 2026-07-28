import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryBuilder, defaultTypeMapper } from 'nobugdb-orm';
import type { DataSource } from 'nobugdb-orm';
import { must, probe } from '../helpers/bugs.js';
import { createTestDataSource, dropTable } from '../helpers/ds.js';
import { uniqueTable } from '../helpers/tables.js';

const SUITE = 'B. Types round-trip';

describe(SUITE, () => {
  let ds: DataSource | null = null;
  let table = '';

  afterEach(async () => {
    if (ds?.isInitialized && table) {
      await dropTable(ds, table);
    }
    if (ds?.isInitialized) {
      await ds.destroy().catch(() => undefined);
    }
    ds = null;
    table = '';
  });

  it('round-trips INT FLOAT STRING DATE UUID via toSql', async () => {
    await must(SUITE, 'core types via QueryBuilder.toSql', async () => {
      ds = await createTestDataSource();
      table = uniqueTable('types');
      const created = await ds.pool.query(
        `CREATE TABLE ${table} (
          id UUID PRIMARY KEY,
          i INT,
          f FLOAT,
          s STRING,
          d DATE,
          u UUID
        )`,
      );
      expect(created.success).toBe(true);

      const id = randomUUID();
      const u = randomUUID();
      const { sql } = new QueryBuilder(ds.pool)
        .insertInto(table)
        .values({
          id,
          i: 42,
          f: 3.14,
          s: 'hello',
          d: '2026-07-28',
          u,
        })
        .toSql();
      const inserted = await ds.pool.query(sql);
      expect(inserted.success).toBe(true);

      const selectSql = new QueryBuilder(ds.pool)
        .select('id', 'i', 'f', 's', 'd', 'u')
        .from(table)
        .where({ id })
        .toSql().sql;
      const selected = await ds.pool.query(selectSql);
      expect(selected.success).toBe(true);
      expect(selected.rows.length).toBe(1);
      const row = selected.rows[0]!;
      const col = (name: string) => selected.columns.indexOf(name);
      expect(row[col('i')]).toBe('42');
      expect(Number(row[col('f')])).toBeCloseTo(3.14, 2);
      expect(row[col('s')]).toBe('hello');
      expect(String(row[col('d')])).toContain('2026');
      expect(row[col('u')]).toBe(u);
    });
  });

  it('probe: BOOLEAN TRUE/FALSE literal in INSERT', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'BOOLEAN TRUE literal INSERT',
        title: 'INSERT BOOLEAN TRUE/FALSE rejected; only 0/1 accepted',
        component: 'db',
        severity: 'High',
        expected: 'INSERT ... VALUES (..., TRUE) succeeds for BOOLEAN column',
        repro:
          "INSERT INTO t (id, b) VALUES (1, TRUE) — ORM TypeMapper emits TRUE",
        notes:
          'Docker image accepts 0/1 for BOOLEAN but rejects TRUE/FALSE keywords. Breaks QueryBuilder.toSql for boolean fields.',
        bugId: 'BUG-BOOL-LITERAL',
      },
      async () => {
        ds = await createTestDataSource();
        table = uniqueTable('types_bool');
        await ds.pool.query(
          `CREATE TABLE ${table} (id UUID PRIMARY KEY, b BOOLEAN)`,
        );
        const id = randomUUID();
        const { sql } = new QueryBuilder(ds.pool)
          .insertInto(table)
          .values({ id, b: true })
          .toSql();
        const result = await ds.pool.query(sql);
        expect(result.success).toBe(true);
      },
    );
  });

  it('probe: NULL literal in INSERT via toSql', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'NULL literal INSERT',
        title: 'NULL INSERT stores/returns wire string "NULL" instead of SQL NULL',
        component: 'db',
        severity: 'Medium',
        expected: 'Nullable column round-trips as protocol null/empty, not literal "NULL"',
        repro: "QueryBuilder.insertInto(t).values({ id, n: null }).toSql(); SELECT n",
        notes:
          'INSERT with NULL literal succeeds, but SELECT returns the string "NULL".',
        bugId: 'BUG-NULL-INSERT',
      },
      async () => {
        ds = await createTestDataSource();
        table = uniqueTable('types_null');
        await ds.pool.query(
          `CREATE TABLE ${table} (id UUID PRIMARY KEY, n STRING)`,
        );
        const id = randomUUID();
        const { sql } = new QueryBuilder(ds.pool)
          .insertInto(table)
          .values({ id, n: null })
          .toSql();
        const result = await ds.pool.query(sql);
        expect(result.success).toBe(true);
        const selected = await ds.pool.query(
          `SELECT n FROM ${table} WHERE id = '${id}'`,
        );
        expect(selected.rows.length).toBe(1);
        const wire = selected.rows[0]?.[0];
        // Protocol may represent SQL NULL as null or empty string.
        if (wire !== null && wire !== undefined && wire !== '') {
          throw new Error(
            `NULL round-trip returned unexpected wire value: ${JSON.stringify(wire)}`,
          );
        }
      },
    );
  });

  it('TypeMapper rejects invalid UUID', async () => {
    await must(SUITE, 'TypeMapper rejects invalid UUID', async () => {
      expect(() =>
        defaultTypeMapper.toSql('not-a-uuid', 'UUID'),
      ).toThrow();
    });
  });

  it('probe: invalid DATE string rejected by TypeMapper or DB', async () => {
    await probe(
      {
        suite: SUITE,
        name: 'invalid DATE rejected',
        title: 'Invalid DATE values are rejected',
        component: 'orm',
        severity: 'Low',
        expected: 'TypeMapper or DB rejects invalid date',
        repro: "defaultTypeMapper.toSql('not-a-date', 'DATE') or INSERT",
        bugId: 'BUG-TYPE-DATE',
      },
      async () => {
        expect(() =>
          defaultTypeMapper.toSql('not-a-date', 'DATE'),
        ).toThrow();
      },
    );
  });
});
