# Test matrix

Generated: 2026-07-29T13:34:27.178Z

| Suite | Case | Kind | Status | Bug |
| --- | --- | --- | --- | --- |
| M. Performance smoke | 50 CRUD latency baseline | must-pass | pass |  |
| M. Performance smoke | pool concurrent 8 SELECT | must-pass | pass |  |
| I. HTTP Express | GET /health | must-pass | pass |  |
| I. HTTP Express | CRUD happy path | must-pass | pass |  |
| I. HTTP Express | GET missing 404 | must-pass | pass |  |
| I. HTTP Express | DELETE missing 404 | must-pass | pass |  |
| I. HTTP Express | POST validation 400 | must-pass | pass |  |
| I. HTTP Express | PATCH empty 400 | must-pass | pass |  |
| I. HTTP Express | duplicate email | must-pass | pass |  |
| I. HTTP Express | concurrent POST | must-pass | pass |  |
| I. HTTP Express | malformed JSON 400 | must-pass | pass |  |
| I. HTTP Express | PATCH partial email-only | must-pass | pass |  |
| I. HTTP Express | oversized body smoke | must-pass | pass |  |
| N. Persistence | persist across DS reconnect | must-pass | pass |  |
| N. Persistence | container restart persistence | must-pass | pass |  |
| N. Persistence | Migrator transactional history after restart | probe | pass |  |
| G. Migrations | bootstrap + Migrator.up | must-pass | pass |  |
| G. Migrations | Migrator.up idempotent | must-pass | pass |  |
| G. Migrations | down then re-up | must-pass | pass |  |
| G. Migrations | Migrator without bootstrap history | probe | pass |  |
| G. Migrations | CLI migration:status | must-pass | pass |  |
| G. Migrations | CLI migration:up without history bootstrap | probe | pass |  |
| G. Migrations | status after up | must-pass | pass |  |
| G. Migrations | double-down safety | must-pass | pass |  |
| J. HTTP Posts | GET /health | must-pass | pass |  |
| J. HTTP Posts | CRUD happy path | must-pass | pass |  |
| J. HTTP Posts | missing post 404 | must-pass | pass |  |
| J. HTTP Posts | POST validation 400 | must-pass | pass |  |
| J. HTTP Posts | malformed JSON 400 | must-pass | pass |  |
| J. HTTP Posts | missing author 404 | must-pass | pass |  |
| J. HTTP Posts | nested user posts | must-pass | pass |  |
| J. HTTP Posts | unicode title | must-pass | pass |  |
| J. HTTP Posts | update and delete flows | must-pass | pass |  |
| J. HTTP Posts | concurrent POST | must-pass | pass |  |
| K. HTTP E2E flows | user posts then delete user orphans | must-pass | pass |  |
| K. HTTP E2E flows | tx create-user-with-post commit | must-pass | pass |  |
| K. HTTP E2E flows | tx fail-midway rollback | must-pass | pass |  |
| K. HTTP E2E flows | invalid rejected before persist | must-pass | pass |  |
| K. HTTP E2E flows | unique email conflict mapping | must-pass | pass |  |
| C. QueryBuilder | select where order limit offset | must-pass | pass |  |
| C. QueryBuilder | insert update delete toSql | must-pass | pass |  |
| C. QueryBuilder | inner and left join | must-pass | pass |  |
| C. QueryBuilder | aggregate count | must-pass | pass |  |
| C. QueryBuilder | QueryBuilder.execute SELECT prepared path | probe | pass |  |
| C. QueryBuilder | QueryBuilder.executeCommand INSERT prepared | probe | pass |  |
| C. QueryBuilder | where multi-field order desc | must-pass | pass |  |
| C. QueryBuilder | LIMIT 0 empty result | probe | pass |  |
| C. QueryBuilder | UPDATE DELETE executeCommand prepared | probe | pass |  |
| D. Repository / EntityManager / UoW | Repository CRUD | probe | pass |  |
| D. Repository / EntityManager / UoW | EM UnitOfWork + IdentityMap | probe | pass |  |
| D. Repository / EntityManager / UoW | raw SQL baseline without Repository | must-pass | pass |  |
| D. Repository / EntityManager / UoW | toSql count find baseline | must-pass | pass |  |
| L. Security | API injection-like literals | must-pass | pass |  |
| L. Security | single-quote STRING escape | probe | pass |  |
| L. Security | quoteIdent smoke | must-pass | pass |  |
| L. Security | error body no connection secrets | must-pass | pass |  |
| E. Transactions | raw BEGIN COMMIT | must-pass | pass |  |
| E. Transactions | raw ROLLBACK on throw | must-pass | pass |  |
| E. Transactions | DataSource.transaction raw SQL | must-pass | pass |  |
| E. Transactions | nested BEGIN behavior | probe | pass |  |
| E. Transactions | Express transaction middleware | probe | pass |  |
| E. Transactions | concurrent two-tx updates | must-pass | pass |  |
| E. Transactions | sticky connection after throw | must-pass | pass |  |
| F. Relations | M2O join via toSql | must-pass | pass |  |
| F. Relations | find with relations M2O/O2M | probe | pass |  |
| F. Relations | one-to-one profile | probe | pass |  |
| F. Relations | unknown relation rejected | must-pass | pass |  |
| F. Relations | MAX_RELATION_DEPTH exported | must-pass | pass |  |
| F. Relations | join posts filter by authorId | must-pass | pass |  |
| B. Types round-trip | core types via QueryBuilder.toSql | must-pass | pass |  |
| B. Types round-trip | BOOLEAN TRUE literal INSERT | probe | pass |  |
| B. Types round-trip | NULL literal INSERT | probe | pass |  |
| B. Types round-trip | TypeMapper rejects invalid UUID | must-pass | pass |  |
| B. Types round-trip | invalid DATE rejected | probe | pass |  |
| B. Types round-trip | unicode STRING | must-pass | pass |  |
| B. Types round-trip | empty STRING round-trip | probe | pass |  |
| B. Types round-trip | FLOAT and medium STRING | must-pass | pass |  |
| B. Types round-trip | large STRING 4KB request | probe | pass |  |
| A. Connection / Driver / Pool | Connection CRUD smoke | must-pass | pass |  |
| A. Connection / Driver / Pool | Client connect + ping | must-pass | pass |  |
| A. Connection / Driver / Pool | Pool concurrent queries | must-pass | pass |  |
| A. Connection / Driver / Pool | DataSource initialize/destroy | must-pass | pass |  |
| A. Connection / Driver / Pool | connection refused on bad port | must-pass | pass |  |
| A. Connection / Driver / Pool | Client recovers after bad SQL | probe | pass |  |
| A. Connection / Driver / Pool | reconnect after destroy | must-pass | pass |  |
| A. Connection / Driver / Pool | invalid host connection | must-pass | pass |  |
| A. Connection / Driver / Pool | graceful pool drain | must-pass | pass |  |
| H. Constraints | UNIQUE violation | must-pass | pass |  |
| H. Constraints | NOT NULL violation | must-pass | pass |  |
| H. Constraints | PRIMARY KEY violation | must-pass | pass |  |
| H. Constraints | CREATE DROP INDEX | must-pass | pass |  |
| H. Constraints | FOREIGN KEY enforcement | probe | pass |  |
| H. Constraints | unique email and UUID PK | must-pass | pass |  |
| H. Constraints | unicode email unique | probe | pass |  |
