# Test matrix

Generated: 2026-07-28T11:30:55.210Z

| Suite | Case | Kind | Status | Bug |
| --- | --- | --- | --- | --- |
| I. HTTP Express | GET /health | must-pass | pass |  |
| I. HTTP Express | CRUD happy path | must-pass | pass |  |
| I. HTTP Express | GET missing 404 | must-pass | pass |  |
| I. HTTP Express | DELETE missing 404 | must-pass | pass |  |
| I. HTTP Express | POST validation 400 | must-pass | pass |  |
| I. HTTP Express | PATCH empty 400 | must-pass | pass |  |
| I. HTTP Express | duplicate email | must-pass | pass |  |
| I. HTTP Express | concurrent POST | must-pass | pass |  |
| G. Migrations | bootstrap + Migrator.up | must-pass | pass |  |
| G. Migrations | Migrator.up idempotent | must-pass | pass |  |
| G. Migrations | down then re-up | must-pass | pass |  |
| G. Migrations | Migrator without bootstrap history | probe | bug | BUG-MIG-HISTORY |
| G. Migrations | CLI migration:status | must-pass | pass |  |
| G. Migrations | CLI migration:up without history bootstrap | probe | bug | BUG-MIG-CLI |
| E. Transactions | raw BEGIN COMMIT | must-pass | pass |  |
| E. Transactions | raw ROLLBACK on throw | must-pass | pass |  |
| E. Transactions | DataSource.transaction raw SQL | must-pass | pass |  |
| E. Transactions | nested BEGIN behavior | probe | pass |  |
| E. Transactions | Express transaction middleware | probe | pass |  |
| C. QueryBuilder | select where order limit offset | must-pass | pass |  |
| C. QueryBuilder | insert update delete toSql | must-pass | pass |  |
| C. QueryBuilder | inner and left join | must-pass | pass |  |
| C. QueryBuilder | aggregate count | must-pass | pass |  |
| C. QueryBuilder | QueryBuilder.execute SELECT prepared path | probe | pass |  |
| C. QueryBuilder | QueryBuilder.executeCommand INSERT prepared | probe | bug | BUG-PREPARE-INSERT |
| A. Connection / Driver / Pool | Connection CRUD smoke | must-pass | pass |  |
| A. Connection / Driver / Pool | Client connect + ping | must-pass | pass |  |
| A. Connection / Driver / Pool | Pool concurrent queries | must-pass | pass |  |
| A. Connection / Driver / Pool | DataSource initialize/destroy | must-pass | pass |  |
| A. Connection / Driver / Pool | connection refused on bad port | must-pass | pass |  |
| A. Connection / Driver / Pool | Client recovers after bad SQL | probe | pass |  |
| B. Types round-trip | core types via QueryBuilder.toSql | must-pass | pass |  |
| B. Types round-trip | BOOLEAN TRUE literal INSERT | probe | bug | BUG-BOOL-LITERAL |
| B. Types round-trip | NULL literal INSERT | probe | bug | BUG-NULL-INSERT |
| B. Types round-trip | TypeMapper rejects invalid UUID | must-pass | pass |  |
| B. Types round-trip | invalid DATE rejected | probe | pass |  |
| F. Relations | M2O join via toSql | must-pass | pass |  |
| F. Relations | find with relations M2O/O2M | probe | bug | BUG-PREPARE-RELATIONS |
| F. Relations | one-to-one profile | probe | bug | BUG-O2O-PROFILE |
| F. Relations | unknown relation rejected | must-pass | pass |  |
| F. Relations | MAX_RELATION_DEPTH exported | must-pass | pass |  |
| D. Repository / EntityManager / UoW | Repository CRUD | probe | bug | BUG-PREPARE-REPO |
| D. Repository / EntityManager / UoW | EM UnitOfWork + IdentityMap | probe | bug | BUG-PREPARE-UOW |
| D. Repository / EntityManager / UoW | raw SQL baseline without Repository | must-pass | pass |  |
| H. Constraints | UNIQUE violation | must-pass | pass |  |
| H. Constraints | NOT NULL violation | must-pass | pass |  |
| H. Constraints | PRIMARY KEY violation | must-pass | pass |  |
| H. Constraints | CREATE DROP INDEX | must-pass | pass |  |
| H. Constraints | FOREIGN KEY enforcement | probe | pass |  |
