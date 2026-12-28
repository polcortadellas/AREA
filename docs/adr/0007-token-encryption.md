# ADR 0007: Linked-service tokens encrypted with AES-256-GCM, bound to their row

**Status:** Accepted
**Date:** 2026-12-26 (records the decision built in F-03 and verified on 2026-12-11)

## Why a record

Every OAuth2 connector depends on it, and the key cannot be changed later without a migration of every stored token. It covers SEC-CRYPTO. The full evidence (dumps before and after, tampering, rotation) is in [SEC-CRYPTO.md](../security/SEC-CRYPTO.md); this record keeps the decision and its alternatives.

## Context

`user_services` holds access and refresh tokens for GitHub, Google, Spotify and every OAuth2 service added later. Anyone who reads a database dump or a backup could act as every user on those services. The tokens must be readable by the `api`, `worker` and `scheduler` roles, so hashing them is not an option.

## Decision

- Each token is sealed with AES-256-GCM in [`server/internal/seal`](../../server/internal/seal). A stored value is `format | key ID | random nonce | ciphertext | tag`.
- The additional data is `user_services|<user_id>|<service>|access` (or `refresh`), so a ciphertext copied into another row or column does not decrypt.
- The key is only in the environment (`TOKEN_ENCRYPTION_KEY`), never in the repository, the image or the database. Without it the server refuses to start.
- A value that fails to decrypt is never sent to a provider: the step fails at once and the user is asked to link the service again.
- Rotation: `TOKEN_ENCRYPTION_OLD_KEY` can decrypt during a rotation, and `make rotate-token-key` re-seals every row ([`oauth/reseal.go`](../../server/internal/oauth/reseal.go)).

## Alternatives considered

| Option | Why not here |
|---|---|
| **PostgreSQL `pgcrypto`** | The key would travel in every SQL query and could end up in PostgreSQL logs. The database would hold both the data and the means to read it |
| **Disk or volume encryption only** | Protects a stolen disk, not a `pg_dump` or a backup file, which is the risk we have |
| **A secrets manager (Vault, a cloud KMS)** | The right answer for a real deployment, but one more service to run for a 4-person school project with one server. The `seal` package keeps a single place to plug one in later |

## Consequences

- **Positive:** a dump or a backup shows only ciphertext. A changed byte, a copied row or a wrong key is detected and refused (`TestAnyChangedByteIsRejected`, `TestTokenCopiedToAnotherUserIsRejected`, `TestAlteredTokenIsNeverUsed`).
- **Negative (accepted):** losing `TOKEN_ENCRYPTION_KEY` means every user links their services again, so `.env` must be kept apart from the backups (README, "Backup and restore"). The key sits in the process environment, so someone with access to the running containers can read it.

## Under the main alternative (pgcrypto)

The code would be simpler: `pgp_sym_encrypt` in the sqlc queries instead of `sealToken` and `openToken`. But the key would be a query parameter, every query log or `pg_stat_statements` entry could show it, and binding a value to its row would need the same additional-data logic in SQL.
