# NoBugDB Express + integration stand

Express + TypeScript app and live integration suite for [`nobugdb-orm`](https://www.npmjs.com/package/nobugdb-orm) (`^0.1.3`) against Docker [`aram4774/nobugdb`](https://hub.docker.com/r/aram4774/nobugdb).

## Prerequisites

- Node.js `>=18`
- Docker + Docker Compose

> On Apple Silicon the image runs via `platform: linux/amd64` (emulation).

> `npm run migrate` / app bootstrap still ensure `orm_migrations` exists, then call `Migrator.up`. If schema exists but history rows were lost after a DB restart (`BUG-MIG-TX-DURABILITY`), `runMigrations` re-syncs pending history ids when `up` hits already-exists.

> Prefer pinning a Docker Hub digest for release gates; compose currently tracks `aram4774/nobugdb:latest`.

## Setup

```bash
npm install
cp .env.example .env   # optional if .env already exists
```

## Run manually

```bash
npm run db:up
npm run db:wait
npm run migrate
npm start
```

API listens on `http://127.0.0.1:3000`.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | DB ping |
| `GET` | `/users` | List users |
| `POST` | `/users` | Create user `{ email, name }` |
| `GET` | `/users/:id` | Get by id |
| `PATCH` | `/users/:id` | Update `{ email?, name? }` |
| `DELETE` | `/users/:id` | Delete |
| `GET` | `/users/:id/posts` | List posts for user |
| `POST` | `/users/:id/posts` | Create post for user `{ title }` |
| `GET` | `/posts` | List posts |
| `POST` | `/posts` | Create post `{ title, authorId }` |
| `GET` | `/posts/:id` | Get post by id |
| `PATCH` | `/posts/:id` | Update `{ title }` |
| `DELETE` | `/posts/:id` | Delete post |
| `POST` | `/tx/create-user-with-post` | Atomic user+post commit `{ email, name, title }` |
| `POST` | `/tx/fail-midway` | Insert user then fail; expects rollback `{ email, name }` |

## Full integration suite

One command starts Docker, waits for the DB, runs vitest suites A–N (connection, types, QueryBuilder, Repository probes, transactions, relations, migrations, constraints, HTTP users/posts/E2E, security, perf, persistence), then writes reports:

```bash
npm run test:all
```

Optional cleanup of the compose volume after tests:

```bash
TEST_CLEANUP=1 npm run test:all
```

Other scripts:

| Script | Purpose |
|--------|---------|
| `npm test` | vitest only (DB must already be up) |
| `npm run test:report` | regenerate `BUGS.md` / `TEST_MATRIX.md` from `test-results/bugs.json` |

### Reports

- [`BUGS.md`](BUGS.md) — confirmed probe failures (ORM / DB / integration)
- [`TEST_MATRIX.md`](TEST_MATRIX.md) — case × status matrix

**Exit code:** `test:all` fails only when a **must-pass** case fails. Probe failures are recorded as bugs and do not fail the run by themselves.

Stop the database:

```bash
npm run db:down
```
