# QA Report

## 1. Executive summary
- Overall status: **PASS WITH RISKS**
- Release recommendation: **CONDITIONAL GO** for application path (toSql/raw QUERY + Repository/PREPARE/Migrator runtime features verified green); **NO-GO for migration durability across DB restart** until `BUG-MIG-TX-DURABILITY` is fixed server-side (or Migrator commits history outside flaky transactional durability)
- Tested scope: Suites A–N against npm `nobugdb-orm@0.1.3` and Docker Hub `aram4774/nobugdb:latest` (fresh pull), including `TEST_DB_RESTART=1`
- Not tested: auth/RBAC, TLS, Vitest coverage %, multi-version ORM/DB matrix, bit-diff of npm tarball vs local ORM source
- Main risks: Migrator history DML inside `pool.transaction` is lost after container restart while CREATE TABLE from the same migration remains; stand mitigates via `runMigrations` already-exists history sync
- Compared to prior `0.1.2` report: former Critical/High probe set (quote escape, PREPARE DML, MIG-HISTORY/CLI, BOOL/NULL/empty STRING, LIMIT 0, SQL 4KB, O2O) **all pass** on this image+ORM combo

## 2. Environment
- Operating system: Darwin 25.5.0 arm64 (DB image `platform: linux/amd64`, QEMU/emulation)
- Node.js: v24.14.0
- Package manager: npm 11.9.0 (`npm ci`)
- API version/commit: `nobugdb-express-demo@1.0.0` (test-project)
- ORM package/version: `nobugdb-orm@0.1.3` (lock resolved); integrity `sha512-8ckiDXzuSTsUnG/vc34GTxSDx+lg6sBJWr+D/ITRL9lmUTMh0VHiS4aAlKs/Ke23MN4sOvmTP4m0pIiIuUvTZw==`; runtime export `VERSION` = `0.1.1` (packaging drift still present)
- Database image/tag/digest: `aram4774/nobugdb:latest` @ `sha256:1b1142a2b119f806ad9ce4b4bd216b11fdf1b262a50ed4b98fb78afd9419ae2f` (Created 2026-07-29T12:19:41Z)
- Vitest version: 3.2.7
- Test database: Docker Compose service `nobugdb`, `127.0.0.1:9000`, volume `nobugdb_data`
- Flags: `TEST_CLEANUP=0`, `TEST_DB_RESTART=1`

## 3. Execution summary
| Suite | Passed | Failed | Skipped | Blocked | Duration |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vitest A–N (14 files) | 93 | 0 | 0 | 0 | 9.55s |
| Must-pass collector fails | — | 0 | — | — | — |
| Confirmed probe bugs | — | 1 | — | — | — |

`TEST_CLEANUP=0 TEST_DB_RESTART=1 npm run test:all` → exit **0**.

## 4. Coverage
- Statements / branches / functions / lines: not collected (no `vitest run --coverage`)
- Important uncovered behavior: auth, rate limits, cascading FK in app DDL, multi-version compatibility, TLS

## 5. Defects
Ordered by severity (full write-up in `BUGS.md`):

1. **QA-1 BUG-MIG-TX-DURABILITY** — Critical / P0 / DB — Migrator history rows written inside `pool.transaction` disappear after `docker compose restart`; CREATE TABLE from the same migration remains; non-transactional INSERTs persist. Stand workaround: [`src/migrate.ts`](src/migrate.ts) syncs pending history when `Migrator.up` hits already-exists.

Previously confirmed on `0.1.2` and **closed** on this run: BUG-QUOTE-ESCAPE, PREPARE-*, BUG-MIG-HISTORY, BUG-MIG-CLI, BUG-BOOL-LITERAL, BUG-NULL-INSERT, BUG-EMPTY-STRING, BUG-LIMIT-0, BUG-SQL-SIZE-LIMIT, BUG-O2O-PROFILE.

## 6. Compatibility matrix
| API path | ORM | Database image | Result | Notes |
| --- | --- | --- | --- | --- |
| toSql + raw QUERY (stores / HTTP) | 0.1.3 | latest @sha256:1b114… | PASS | Must-pass green |
| QueryBuilder SELECT + DML PREPARE / Repository / UoW | 0.1.3 | latest | PASS | Former PREPARE probes green |
| Migrator / CLI (in-process, no restart) | 0.1.3 | latest | PASS | History auto-create + up/status |
| Migrator history durability across container restart | 0.1.3 | latest | FAIL | BUG-MIG-TX-DURABILITY |
| Non-tx row persistence across restart | 0.1.3 | latest | PASS | Suite N must-pass |
| App `runMigrations` after restart drift | 0.1.3 | latest | PASS | Sync-on-already-exists workaround |

## 7. Performance smoke results
- Dataset: N=50 sequential CRUD (user+post)
- Concurrency: pool 8× SELECT — OK
- Latency (ms): p50≈19.61, p95≈25.45, p99≈39.39, max≈39.39 (`test-results/perf-smoke.json`)
- Error rate: 0
- Observations: baseline only under amd64 emulation on Apple Silicon; no release SLOs defined

## 8. Security observations
- Findings: single-quote STRING escape probe **pass**; injection-like payloads stored as literals; `quoteIdent` rejects whitespace; oversized JSON path exercised; sample error bodies do not leak connection secrets
- Limitations: no authentication/authorization layer; no destructive remote scans
- `npm audit`: 0 vulnerabilities in test-project tree

## 9. Risks and limitations
- Must-pass green proves app/ORM happy-path including Repository/PREPARE, but migration **history durability across restart** is broken without stand sync
- Image tag `latest` used; digest recorded but not pinned in compose
- ORM npm `VERSION` export still `0.1.1` while package is `0.1.3`
- Probe model: confirmed bugs do not fail `vitest`/`test:all` exit code — release gate must read `BUGS.md`
- Under amd64 emulation, abrupt restarts can stress the server (`terminate` / deadlock seen during exploratory waits); suite uses TCP-ready polling

## 10. Evidence
- Commands executed:
  - `npm ci` (nobugdb-orm@0.1.3)
  - `docker compose down -v`
  - `docker pull --platform linux/amd64 aram4774/nobugdb:latest`
  - `TEST_CLEANUP=0 TEST_DB_RESTART=1 npm run test:all` → exit 0
  - `npm audit` → 0 vulnerabilities
- Test files created or modified:
  - [`src/migrate.ts`](src/migrate.ts) — sync history on already-exists
  - [`test/integration/n-persistence.test.ts`](test/integration/n-persistence.test.ts) — restart + MIG-TX-DURABILITY probe
  - [`test/helpers/bugs.ts`](test/helpers/bugs.ts) — target version `0.1.3`
  - HTTP helpers: optional `http?.close()` guards
- Artifacts: `BUGS.md`, `TEST_MATRIX.md`, `test-results/perf-smoke.json`, `test-results/bugs.json`

## 11. Recommendation
- **CONDITIONAL GO** for npm `0.1.3` + Docker Hub image digest `sha256:1b1142a2b119f806ad9ce4b4bd216b11fdf1b262a50ed4b98fb78afd9419ae2f` for the Express toSql/Repository integration path exercised by this stand.
- Required before unqualified GO: fix **BUG-MIG-TX-DURABILITY** (durable COMMIT of Migrator history / transactional DML across process restart) and re-run suite N with `TEST_DB_RESTART=1` until that probe passes without stand history sync.
