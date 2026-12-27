# Achille's decision: OAuth tokens encrypted in the application

**In one sentence:** AREA encrypts each OAuth token before it reaches PostgreSQL, so a copy of the database gives no usable token.

- **Record:** [ADR 0002](../adr/0002-persistence-postgresql.md) (PostgreSQL does not encrypt at rest, so the application does), [AQ-03](../TECHNICAL_QUESTIONS.md), [SEC-CRYPTO](../security/SEC-CRYPTO.md)
- **PRs:** [#159](https://github.com/polcortadellas/AREA/pull/159) encryption and key rotation, [#94](https://github.com/polcortadellas/AREA/pull/94) one function that hands out credentials
- **Code:** [`seal/seal.go`](../../server/internal/seal/seal.go), [`oauth/tokens.go`](../../server/internal/oauth/tokens.go), [`oauth/reseal.go`](../../server/internal/oauth/reseal.go)

## 1. Need

Workflows run while the user is away, so AREA must store their tokens. A GitHub token with the `repo` scope can read and write the user's repositories, with no AREA account.

Before #159, a `pg_dump` showed these tokens in clear. A backup is also written every 15 minutes outside the database container, so there are many copies to protect.

SEC-CRYPTO asks for authenticated encryption, a key kept outside the code and the database, a documented rotation, and the refusal of an altered token.

## 2. Alternatives

| Option | For | Against |
|---|---|---|
| **AES-256-GCM in the application** (chosen) | PostgreSQL never receives the key. An altered token is refused | We manage the key and its rotation |
| **Plaintext or base64** | Nothing to manage | A dump is enough to use the tokens |
| **`pgcrypto` in PostgreSQL** | Encryption in SQL, less Go code | The key is sent to PostgreSQL with every query |
| **Disk encryption** | No code change | Protects a stolen disk, not a `pg_dump` |
| **KMS or secret manager** | The master key stays off the host | One more service to run, too much for this project |

AQ-03 compared the first two. The other three were examined afterwards, for this note.

## 3. Decision

```
token ─► sealToken (AES-256-GCM, key from the environment) ─► bytea column ─► openToken ─► provider
                          application                          PostgreSQL     application
```

- **Stored value:** format (1 byte), key ID (4), nonce (12), encrypted token, tag (16).
- **A new random nonce for each value:** the same token encrypted twice gives two different values.
- **Tied to its place:** the user, the service and the token type are authenticated too. A value copied to another user does not open.
- **An unreadable token is never sent.** The step fails at once, without retries, and the user is asked to link the service again.
- **Two keys during a rotation:** the old key only decrypts, the new one encrypts. `make rotate-token-key` converts the rows one by one while the services run.

## 4. Evidence

### Automated tests (in CI)

| Claim | Test |
|---|---|
| Changing any single byte is detected | [`TestAnyChangedByteIsRejected`](../../server/internal/seal/seal_test.go) |
| The same token never gives the same value twice | [`TestEachSealUsesAFreshNonce`](../../server/internal/seal/seal_test.go) |
| An altered token is never used | [`TestAlteredTokenIsNeverUsed`](../../server/internal/oauth/reseal_test.go) |
| A token copied to another user is refused | [`TestTokenCopiedToAnotherUserIsRejected`](../../server/internal/oauth/reseal_test.go) |
| After a rotation, the new key alone opens every row | [`TestResealRotatesKeyAndMigratesPlaintext`](../../server/internal/oauth/reseal_test.go) |

### Observed result (Compose stack, 2026-12-25, made-up token)

| Case | Result |
|---|---|
| **A.** Dump before and after | `gho_` is readable before. After, it no longer appears, and each value is 33 bytes longer |
| **B.** One byte changed | The scheduler skips the workflow and does not call GitHub |
| **C.** Byte restored | GitHub is called and answers `401 Bad credentials`, as expected for a made-up token. The refusal in B was therefore ours |
| **D.** Key rotated, old key removed | Both tokens are converted, and the new key alone opens them |
| **E.** Logs of the run | No token, clear or encrypted |

## 5. Trade-offs

- **The key is in the environment of three containers** (api, worker, scheduler). Someone who controls the host can read it. We protect against a stolen database, not a stolen server.
- **Losing the key loses the tokens.** Every user must link their services again, so the key needs its own backup, apart from the database.
- **Old dumps stay exposed.** Encrypting or rotating does not change the token itself. It must be revoked at the provider.
- **Only `user_services` is encrypted.** Discord webhook URLs in `nodes.config` are still in clear.

## 6. "What if you had chosen the rejected option?"

With `pgcrypto`, the queries would call `pgp_sym_encrypt` and `pgp_sym_decrypt`, with the key as a parameter. I tried it on 2026-12-26 (PostgreSQL 17, `pgcrypto` 1.3, made-up token):

- **The same:** a dump shows no token, and all 106 single-byte changes were refused. The key would still be in our environment.
- **Better:** no format of our own, and a rotation could be one SQL `UPDATE`.
- **Worse, the key reaches PostgreSQL.** With the default settings it was not logged. With statement or slow-query logging on, it appeared in clear in PostgreSQL's log.
- **Worse, a value is not tied to its user.** A token copied into another user's row opened normally. We would have to store the user ID with the token and check it ourselves.

**Would it have worked?** Yes, against a stolen dump. We keep encryption in the application because someone who controls PostgreSQL or reads its logs still does not get the key. Moving would be contained: `sealToken`, `openToken`, the `user_services` queries and the rotation script would change.

## 7. Show it live (2 minutes)

With the stack running, follow the *Reproduction* steps of [SEC-CRYPTO](../security/SEC-CRYPTO.md), which use a made-up token:

1. Store the token in clear and find it in a `pg_dump`.
2. Run `make rotate-token-key` and search the dump again: nothing is found.
3. Change one byte and run the command again: the value is refused.
4. Delete the test user.
