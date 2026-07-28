# NoBugDB + nobugdb-orm integration bugs

Generated: 2026-07-28T11:30:55.210Z
Targets: aram4774/nobugdb:latest + nobugdb-orm@0.1.1

## Summary

- Total cases: 49
- Total probes: 15
- Confirmed bugs: 9
- Must-pass failures: 0

## Bugs

### BUG-MIG-HISTORY
- Title: ensureHistoryTable throws when SELECT on missing table raises SERVER_ERROR
- Component: orm
- Severity: High
- Scenario: G. Migrations > Migrator without bootstrap history
- Expected: Migrator.up creates orm_migrations automatically when missing
- Actual: Table 'missing_history_1785238252959' not found
- Repro: Fresh DB without orm_migrations → new Migrator(ds).up() (no bootstrap)
- Notes: Driver throws on ERROR| responses; ensureHistoryTable assumes success:false instead of catch.

### BUG-MIG-CLI
- Title: CLI migration:up fails when history table is missing
- Component: orm
- Severity: High
- Scenario: G. Migrations > CLI migration:up without history bootstrap
- Expected: CLI creates history table and applies migrations
- Actual: Table 'cli_missing_1785238253284' not found
- Repro: npx nobugdb-orm migration:up on DB without orm_migrations
- Notes: Same root cause as BUG-MIG-HISTORY.

### BUG-PREPARE-INSERT
- Title: Docker NoBugDB rejects PREPARE INSERT with $n placeholders
- Component: db
- Severity: High
- Scenario: C. QueryBuilder > QueryBuilder.executeCommand INSERT prepared
- Expected: INSERT via PREPARE/EXECUTE with $1..$n succeeds
- Actual: Parse Error: Expected value in INSERT
- Repro: new QueryBuilder(pool).insertInto(t).values({...}).executeCommand()
- Notes: SELECT PREPARE may work while INSERT PREPARE fails with Parse Error: Expected value in INSERT. Blocks Repository/UoW.

### BUG-BOOL-LITERAL
- Title: INSERT BOOLEAN TRUE/FALSE rejected; only 0/1 accepted
- Component: db
- Severity: High
- Scenario: B. Types round-trip > BOOLEAN TRUE literal INSERT
- Expected: INSERT ... VALUES (..., TRUE) succeeds for BOOLEAN column
- Actual: Parse Error: Expected value in INSERT
- Repro: INSERT INTO t (id, b) VALUES (1, TRUE) — ORM TypeMapper emits TRUE
- Notes: Docker image accepts 0/1 for BOOLEAN but rejects TRUE/FALSE keywords. Breaks QueryBuilder.toSql for boolean fields.

### BUG-NULL-INSERT
- Title: NULL INSERT stores/returns wire string "NULL" instead of SQL NULL
- Component: db
- Severity: Medium
- Scenario: B. Types round-trip > NULL literal INSERT
- Expected: Nullable column round-trips as protocol null/empty, not literal "NULL"
- Actual: NULL round-trip returned unexpected wire value: "NULL"
- Repro: QueryBuilder.insertInto(t).values({ id, n: null }).toSql(); SELECT n
- Notes: INSERT with NULL literal succeeds, but SELECT returns the string "NULL".

### BUG-PREPARE-RELATIONS
- Title: Relation loading via Repository fails on Docker PREPARE
- Component: db
- Severity: High
- Scenario: F. Relations > find with relations M2O/O2M
- Expected: find({ relations: ["posts"] }) hydrates children
- Actual: Parse Error: Expected value in INSERT
- Repro: repo.find({ relations: ["posts"] })

### BUG-O2O-PROFILE
- Title: One-to-one inverse side requires missing joinColumn (SchemaRegistry)
- Component: orm
- Severity: Medium
- Scenario: F. Relations > one-to-one profile
- Expected: Owning side with joinColumn is enough; inverse O2O loads
- Actual: Relation "profile" on entity "O2OUser_o2o_u_ecd1d6b2_bb4" joinColumn "profileId" does not exist
- Repro: defineEntity one-to-one + find({ relations: ["profile"] })
- Notes: SchemaRegistry expects joinColumn profileId on the inverse User.profile relation even when Profile.user owns userId.

### BUG-PREPARE-REPO
- Title: Repository CRUD fails on INSERT PREPARE ($n) against Docker image
- Component: db
- Severity: High
- Scenario: D. Repository / EntityManager / UoW > Repository CRUD
- Expected: insert/find/update/delete/save/count succeed
- Actual: Parse Error: Expected value in INSERT
- Repro: ds.getRepository(User).insert(...); findById; update; delete; count
- Notes: Repository.insert uses QueryBuilder.executeCommand → PREPARE INSERT with $n. SELECT PREPARE may work.

### BUG-PREPARE-UOW
- Title: EntityManager flush fails on INSERT PREPARE against Docker image
- Component: db
- Severity: High
- Scenario: D. Repository / EntityManager / UoW > EM UnitOfWork + IdentityMap
- Expected: persist+flush inserts; identity map returns same object
- Actual: Parse Error: Expected value in INSERT
- Repro: em.persist(user); await em.flush(); em.findById twice
- Notes: Same root cause as BUG-PREPARE-INSERT / BUG-PREPARE-REPO.
