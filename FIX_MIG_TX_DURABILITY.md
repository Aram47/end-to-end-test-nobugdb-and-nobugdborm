# FIX: BUG-MIG-TX-DURABILITY

Engineering specification for fixing Critical migration-history durability after container restart.

| Field | Value |
| --- | --- |
| Bug ID | `BUG-MIG-TX-DURABILITY` |
| QA ID | QA-1 |
| Severity | Critical / P0 |
| Component | **Database** (NoBugDB server) |
| Status | Open — blocks unqualified GO for durable migrations |
| Confirmed against | `nobugdb-orm@0.1.3` + `aram4774/nobugdb@sha256:1b1142a2b119f806ad9ce4b4bd216b11fdf1b262a50ed4b98fb78afd9419ae2f` |
| Stand gate | `TEST_CLEANUP=0 TEST_DB_RESTART=1 npm run test:all` (probe fail does not fail exit code today) |

Sources: [QA_REPORT.md](./QA_REPORT.md) §5–§6, [BUGS.md](./BUGS.md), [TEST_MATRIX.md](./TEST_MATRIX.md).

---

## 1. Summary

After `BEGIN` … transactional `INSERT` … `COMMIT`, NoBugDB persists table bytes to disk, but **MVCC commit visibility for versioned rows is not durable**. A process restart makes committed history rows invisible to `SELECT`, while:

- `CREATE TABLE` from the same transaction still exists on disk;
- non-transactional `INSERT` (`xmin = 0`) remains visible after restart.

ORM `Migrator.up()` wraps DDL + `orm_migrations` / history `INSERT` in `pool.transaction`, so applied-migration bookkeeping disappears after `docker compose restart` even though migrated tables remain. Release recommendation stays **CONDITIONAL GO** until this is fixed server-side.

---

## 2. Observed behavior

| Path | After `docker compose restart` | Result |
| --- | --- | --- |
| Migrator TX: `CREATE TABLE` + history `INSERT` + `COMMIT` | Table file/schema present; `SELECT id FROM history` empty | **FAIL** (this bug) |
| Non-tx `INSERT` then restart | Row still visible | **PASS** (suite N must-pass) |
| DataSource destroy/reconnect (no container restart) | Row still visible | **PASS** |
| In-process Migrator / CLI (no restart) | History readable | **PASS** (suite G) |

Stand matrix row:

> `N. Persistence` · `Migrator transactional history after restart` · probe · **bug** · `BUG-MIG-TX-DURABILITY`

---

## 3. Repro

From [test/integration/n-persistence.test.ts](./test/integration/n-persistence.test.ts) with `TEST_DB_RESTART=1`:

1. Start clean Docker Hub image (`aram4774/nobugdb:latest`), volume disposable.
2. `Migrator.up()` against a temp migrations dir and a dedicated history table (ORM uses sticky `BEGIN` / `COMMIT`).
3. Assert history contains the applied migration id (passes pre-restart).
4. `docker compose restart nobugdb`, wait until TCP + AUTH ready.
5. `SELECT id FROM <history> WHERE id = '<migId>'` → **empty** (expected: same id).

Minimal conceptual SQL path equivalent:

```sql
BEGIN;
-- CREATE TABLE ... (DDL in TX)
INSERT INTO orm_hist_… (id, applied_at) VALUES ('…', '…');  -- versioned xmin=xid
COMMIT;
-- restart process / container
SELECT id FROM orm_hist_… WHERE id = '…';  -- missing after restart
```

Contrast: same `INSERT` **without** `BEGIN`/`COMMIT` survives restart.

---

## 4. Root cause

Not “WAL forgets DML file bytes.” Visibility is lost because **commit status is RAM-only**.

```mermaid
sequenceDiagram
  participant ORM as Migrator_pool_transaction
  participant DB as NoBugDB
  participant TM as TransactionManager_RAM
  participant Disk as Table_files_WAL

  ORM->>DB: BEGIN
  DB->>TM: beginTransaction xid
  ORM->>DB: CREATE TABLE / INSERT history
  Note over DB: insert_row_versioned xmin=xid
  ORM->>DB: COMMIT
  DB->>TM: statuses_[xid]=Committed
  DB->>Disk: persist_dirty_tables flush
  Note over Disk: row bytes stored with xmin=xid
  Note over TM: statuses_ not persisted
  ORM->>DB: docker restart
  Note over TM: statuses_ empty next_xid reset
  ORM->>DB: SELECT history
  Note over DB: isCommitted(xmin)=false rows hidden
```

Key server behavior:

1. In-TX insert uses `Table::insert_row_versioned` → `xmin = txn_id`, `xmax = 0` ([`table.cc`](../NoBugDB/src/core/table.cc)).
2. Non-TX insert leaves `xmin = 0`; `TransactionManager::isCommitted(0)` is always true ([`transaction_manager.cc`](../NoBugDB/src/core/transaction_manager.cc)).
3. `commitTransaction` only updates in-memory `statuses_` — not serialized on load/restart.
4. `execute_commit` then `vacuum_all_tables` + `persist_dirty_tables(..., false)` ([`database.cc`](../NoBugDB/src/core/database.cc)) writes row blobs **still carrying `xmin = xid`**.
5. After restart, `isVisible` / `isCommitted(xmin > 0)` fails → SELECT returns no rows.
6. DDL “survives” as schema/table files; non-tx DML survives via `xmin = 0`.

---

## 5. Chosen fix (DB primary)

**KISS:** on successful `COMMIT`, **freeze** versions belonging to that xid **before** flushing dirty tables to disk:

- For live rows created by the committing xid: set `xmin → 0` (treat as always-committed, same as non-tx insert).
- For delete markers / superseded versions: set committed `xmax` handling consistently so visibility after restart matches pre-restart semantics (freeze or clear xmax once the deleting txn is committed and safe to compact).

Do **not** require persisting the full `statuses_` / `next_xid` map for this fix (larger design). Prefer freeze-on-commit so persisted pages are self-describing after crash/restart.

### Placement

In `Database::execute_commit` (under `db_mutex_`), after `commitTransaction(txn_id)` and **before** `persist_dirty_tables`:

1. Walk dirty / all tables and freeze versions for `txn_id`.
2. Optionally fold into / call from existing `vacuum_all_tables()` if that path already touches version chains — only if freeze is guaranteed to run before flush on every COMMIT.
3. Then flush as today.

### Files to change

| File | Change |
| --- | --- |
| [`NoBugDB/src/core/database.cc`](../NoBugDB/src/core/database.cc) | Call freeze in `execute_commit` before `persist_dirty_tables` |
| [`NoBugDB/src/core/table.h`](../NoBugDB/src/core/table.h) / [`table.cc`](../NoBugDB/src/core/table.cc) | Add `freeze_committed_versions(uint64_t xid)` (or equivalent) that rewrites heap rows / directory for that xid |
| [`NoBugDB/src/core/row.*`](../NoBugDB/src/core/row.h) | Already has `set_xmin` / `set_xmax` — reuse |
| Tests under `NoBugDB/` | Unit/smoke: BEGIN→INSERT→COMMIT→reload or process restart→SELECT sees row |

ORM / stand: **no required change** for the root fix. Keep [src/migrate.ts](./src/migrate.ts) already-exists history sync as temporary mitigation until the probe is green; remove after acceptance.

---

## 6. Out of scope

- Redesigning ORM `Migrator` to skip transactions (workaround, hides a general TX durability bug affecting all versioned DML).
- Persisting full MVCC `statuses_` + `next_xid` to WAL (valid long-term alternative; not the chosen KISS path here).
- Changing Docker compose pin / npm package in this fix ticket (retest after new image publish).

---

## 7. Acceptance criteria

- [ ] Probe `BUG-MIG-TX-DURABILITY` in suite N **passes** with `TEST_DB_RESTART=1`.
- [ ] Stand **does not** need history sync-on-already-exists for a clean pass after restart (mitigation may still exist but must be unused for this scenario).
- [ ] Must-pass `container restart persistence` (non-tx) remains green.
- [ ] Suites **E** (transactions) and **G** (migrations) stay green — no COMMIT/ROLLBACK regressions.
- [ ] `TEST_CLEANUP=0 TEST_DB_RESTART=1 npm run test:all` → exit **0**, **confirmed bugs = 0** in regenerated `BUGS.md`.
- [ ] Manual smoke: transactional INSERT of a non-migration row also visible after restart (proves general durability, not only Migrator).

---

## 8. Verification plan

1. **Server unit / smoke** (NoBugDB): begin → insert → commit → `load_from_disk` or container restart → select same PK/value.
2. **Regression**: begin → insert → rollback → restart → row absent.
3. **Integration stand** (`test-project`):

```bash
cd test-project
docker compose down -v
docker pull --platform linux/amd64 aram4774/nobugdb:latest   # after publishing fixed image
TEST_CLEANUP=0 TEST_DB_RESTART=1 npm run test:all
```

4. Update [BUGS.md](./BUGS.md) / [TEST_MATRIX.md](./TEST_MATRIX.md) / [QA_REPORT.md](./QA_REPORT.md) from the run; expect empty Bugs section for this id.

---

## 9. References

- [QA_REPORT.md](./QA_REPORT.md) — defect QA-1, compatibility matrix “Migrator history durability”
- [BUGS.md](./BUGS.md) — `BUG-MIG-TX-DURABILITY`
- [TEST_MATRIX.md](./TEST_MATRIX.md) — `N. Persistence > Migrator transactional history after restart`
- ORM: `Migrator.up` → `pool.transaction` → DDL + `recordApplied` (`nobugdb-orm` migrations)
- Image digest under test: `sha256:1b1142a2b119f806ad9ce4b4bd216b11fdf1b262a50ed4b98fb78afd9419ae2f`
