# Architecture decision records

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-backend-stack-go.md) | Go for the server | Accepted | 2026-11-15 |
| [0002](0002-persistence-postgresql.md) | PostgreSQL for persistence | Accepted | 2026-11-15 |
| [0003](0003-workflow-engine-broker.md) | Modular monolith, transactional outbox and Redis Streams | Accepted (webhook part replaced by 0009) | 2026-11-15 |
| [0004](0004-typed-nodes.md) | Typed connector nodes and a start-up registry | Accepted | 2026-11-15 |
| [0005](0005-react-react-native.md) | React for the web, React Native for Android | Accepted | 2026-11-15 |
| [0006](0006-retries.md) | Bounded retries, dead-letter store and replay, kept in PostgreSQL | Accepted | 2026-12-04 |
| [0007](0007-token-encryption.md) | Linked-service tokens encrypted with AES-256-GCM, bound to their row | Accepted | 2026-12-26 |
| [0008](0008-google-sign-in.md) | Google is the only sign-in provider, linked on a verified e-mail | Accepted | 2026-12-26 |
| [0009](0009-polling-triggers.md) | Triggers poll with a cursor; webhooks are left for later | Accepted | 2026-12-26 |

Each record says why it deserved a record, then gives the context, the decision, the real alternatives and why they were rejected for this project, the accepted consequences, the evidence in the code, and what the product would look like under the main alternative.

A new decision takes the next number. A record is not rewritten when its decision changes: the new record says which one it supersedes, and the old one gets `Status: Superseded by ADR 00XX`.
