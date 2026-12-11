# SEC-CRYPTO: OAuth2 tokens encrypted at rest

Owner: Achille (#49). The note is linked from the README with F-18 (#67).

## Threat vector

`user_services` holds the access and refresh tokens of every linked service. A GitHub token with the `repo` scope can read and write the user's repositories. Anyone who gets a copy of the database (a leaked `pg_dump`, a backup, a volume, read access to PostgreSQL) gets those tokens and can act as the user on the provider, with no AREA account.

## Reproduction

With a GitHub account linked, before this change (10 December 2026):

```sh
docker compose exec postgres pg_dump -U area -d area --data-only -t user_services
docker compose exec postgres psql -U area -d area -c "SELECT service, convert_from(access_token_enc, 'UTF8'), convert_from(refresh_token_enc, 'UTF8') FROM user_services;"
```

## Observation (before)

The `bytea` columns held the tokens as plain bytes (cut after 8 bytes here):

```text
COPY public.user_services (id, user_id, service, access_token_enc, refresh_token_enc, expires_at, scopes, created_at, updated_at) FROM stdin;
e3d4fb64-…	2cb0f467-…	github	\\x67686f5f4f596e5a...	\\x6768725f66704678...	2026-12-10 20:50:08.83667+00	read:user repo	…
```

```text
 service | access_token_enc | refresh_token_enc | access_len | refresh_len
---------+------------------+-------------------+------------+-------------
 github  | gho_OYnZ...      | ghr_fpFx...       |         40 |          80
```

`67686f5f` is `gho_`: the access token (40 characters) and the refresh token (80 characters) were readable by anyone holding the dump. Sensitive data in this table: `access_token_enc`, `refresh_token_enc`. The other columns (ids, service, scopes, dates) are not secrets.

## Mitigation

**Cipher.** Every token is encrypted with AES-256-GCM (`server/internal/seal`). `sealToken` and `openToken` in `server/internal/oauth/tokens.go` are the only places a token is converted for storage. A stored value is:

```text
format (1 byte, 0x01) | key ID (4) | nonce (12, random per value) | ciphertext | tag (16)
```

- The nonce is drawn by `cipher.NewGCMWithRandomNonce` for each value, so the same token sealed twice gives two different values.
- The key ID is the first 4 bytes of `SHA-256("area token key id\0" || key)`. It tells which key sealed a value without revealing the key.
- The value is bound to its row: the additional data is `user_services|<user_id>|<service>|access` (or `refresh`). A ciphertext copied into another user's row or into the other column fails to decrypt. This goes beyond the issue.

**A value that fails to decrypt is never used.** `openToken` returns `ErrTokenUnreadable` ("stored token cannot be decrypted, link the service again"). The error is not retryable, so a reaction step fails at once, and the scheduler skips the workflow (`scheduler: workflow skipped until its credentials work`) without calling the provider. The refresh token is decrypted before any refresh is attempted.

**Key provisioning.** The key is only in the environment of the `api`, `worker` and `scheduler` containers:

| Variable | Use |
|---|---|
| `TOKEN_ENCRYPTION_KEY` | 32 random bytes in base64. Encrypts and decrypts. Required. |
| `TOKEN_ENCRYPTION_OLD_KEY` | The previous key, decrypt only. Set only during a rotation. |

- Generate one with `openssl rand -base64 32`. `make env` does it when it creates `.env` from `.env.example`.
- `.env` is listed in `.gitignore` and `.dockerignore`. The image sets no such variable (`docker image inspect area-server --format '{{json .Config.Env}}'` lists only `PATH` and `SSL_CERT_FILE`).
- The database holds only the 4-byte key ID inside each value.
- Without the key, nothing starts. Compose stops first: `required variable TOKEN_ENCRYPTION_KEY is missing a value: add TOKEN_ENCRYPTION_KEY to .env, see .env.example`. The server itself also refuses:

```text
$ docker compose run --rm -e TOKEN_ENCRYPTION_KEY= api -role api
ERROR fatal err="TOKEN_ENCRYPTION_KEY is not set (generate one with: openssl rand -base64 32)"
$ docker compose run --rm -e TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 16) api -role api
ERROR fatal err="TOKEN_ENCRYPTION_KEY must be 32 bytes in base64 (openssl rand -base64 32)"
```

**Rotation and migration script.** `make rotate-token-key` runs `docker compose run --rm api -role reseal` (`server/internal/oauth/reseal.go`). It walks `user_services` one row at a time, each in its own transaction with `SELECT … FOR UPDATE`, so the services keep running:

- a value sealed with the old key is re-encrypted with the current key (`resealed`);
- a plaintext value from before this change is encrypted (`plaintext`);
- a value already under the current key is left as it is (`current`);
- a value that no configured key can open is left as it is and logged without its content (`unreadable`); the script then exits non-zero.

To rotate the key:

1. In `.env`, move the current key to `TOKEN_ENCRYPTION_OLD_KEY` and put a new one in `TOKEN_ENCRYPTION_KEY`. Restart: `docker compose up -d api worker scheduler`. Values under either key can be read from now on.
2. Run `make rotate-token-key`. Check that it reports `unreadable=0`.
3. Remove `TOKEN_ENCRYPTION_OLD_KEY` from `.env` and restart again. Only the new key is needed from now on.

**Upgrading an existing database.** After deploying this change, add `TOKEN_ENCRYPTION_KEY` to `.env`, restart, and run `make rotate-token-key` once. Until then, the old plaintext rows are refused like any unreadable value. The scheduler logs `not a sealed value` and makes no call.

## Verification result (after, 11 December 2026)

**Tests** (`go test -race ./internal/seal ./internal/oauth`):

| Test | Shows |
|---|---|
| `TestRoundTrip`, `TestEachSealUsesAFreshNonce` | round trip; two seals of the same token differ |
| `TestAnyChangedByteIsRejected` | flipping any single byte of a sealed value is refused |
| `TestOpenErrors` | wrong key, other row, other column, plaintext, truncated and empty values are refused |
| `TestRotation`, `TestFromEnv` | old key decrypts only, new key seals; missing or short keys are refused |
| `TestAlteredTokenIsNeverUsed` | an altered access or refresh token gives `ErrTokenUnreadable`, and no refresh call is made |
| `TestTokenCopiedToAnotherUserIsRejected` | a ciphertext copied into another user's row does not open |
| `TestResealRotatesKeyAndMigratesPlaintext` | the script reseals old-key rows, encrypts plaintext rows, skips current ones, counts unreadable ones; afterwards the new key alone opens every row |

**Migration of the row above.** After setting the key and restarting:

```text
$ make rotate-token-key
INFO tokens resealed key_id=94920d3b resealed=0 plaintext=2 current=0 unreadable=0
```

**Ciphertext in the database.** The issue's command:

```text
$ docker compose exec postgres psql -U area -d area -c "SELECT encode(access_token_enc,'escape') FROM user_services LIMIT 1;"
 \x01\x0Fu\300\x16Y0\x03\273U\330-[\34083\2667\354\213XRQ\267\x13\213a&\250\350\x1B$sO\320\x7F\367\351\3652\274\224\260A\210\243\x11+
 \343s\273\370\333Q\200$\305 \231g\333\\6\266|\3512\267"\314\330\206~
```

In hex (first 21 bytes) the format byte and the key ID can be read, and `gho_` no longer appears:

```text
 service |                access_head                 | access_len |                refresh_head                | refresh_len | contains_gho_
---------+--------------------------------------------+------------+--------------------------------------------+-------------+---------------
 github  | 0194920d3b5db8bfbe0adf22c068c04ac255892961 |         73 | 0194920d3baff9296f22ea687c4c5e7c000a2d2da3 |         113 | f
```

Each value is 33 bytes longer than the token (40 + 33 = 73, 80 + 33 = 113): 1 + 4 + 12 bytes of header and the 16-byte tag.

**One changed byte.** The last byte of the stored access token was XORed with `0x01`:

```sql
UPDATE user_services
SET access_token_enc = set_byte(access_token_enc, octet_length(access_token_enc) - 1,
                                get_byte(access_token_enc, octet_length(access_token_enc) - 1) # 1)
WHERE service = 'github';
```

At its next poll, the scheduler refused the token and skipped the GitHub workflow without calling GitHub:

```text
14:52:08 WARN scheduler: workflow skipped until its credentials work workflow=… type=github.new_issue err="github: stored token cannot be decrypted, link the service again (github access token): authentication failed: the value was altered or belongs to another row"
```

Running the same `UPDATE` again restored the original value (MD5 of the column `b055a437…` before the first `UPDATE` and after the second), and the next poll logged `scheduler: credentials work again`.

**Rotation.** The current key was moved to `TOKEN_ENCRYPTION_OLD_KEY`, a new key was set, and the services were restarted (`key_id=0f75c016 old_key=true`):

```text
$ make rotate-token-key
INFO tokens resealed key_id=0f75c016 resealed=2 plaintext=0 current=0 unreadable=0
```

```text
 service |                access_head                 | access_len |                refresh_head                | refresh_len | contains_gho_
---------+--------------------------------------------+------------+--------------------------------------------+-------------+---------------
 github  | 010f75c016593003bb55d82d5be03833b637ec8b58 |         73 | 010f75c016b745add1faac24a90a73e7dd94c0a10a |         113 | f
```

After `TOKEN_ENCRYPTION_OLD_KEY` was removed and the services were restarted (`key_id=0f75c016 old_key=false`), the scheduler kept polling the GitHub workflow with no credential warning.

**Logs.** After the full run above:

```text
$ make check-logs
No tokens or secrets found in 656 log lines.
$ docker compose logs | grep -i gho_
$
```

`scripts/check-logs.sh` also reads 32-character fragments of the stored values from PostgreSQL (hex and base64) and fails if one appears in the logs, so an encrypted token in the logs is caught too. Errors about a token name the service and the token kind, never its value.

## Residual limits

- The key lives in the environment of three containers. Anyone who can read that environment (`docker inspect`, `/proc/<pid>/environ`, the host's `.env`) can decrypt a dump. A secret manager or a KMS would keep it off the host; this is out of scope for the project.
- Tokens are decrypted in the memory of the worker and the scheduler while they are used.
- A token in a database dump taken before encryption stays exposed: a rotation does not change the tokens themselves. The tokens must be revoked on the provider (for GitHub: Settings → Applications → Authorized OAuth Apps), and the user links the service again.
- Only `user_services` is encrypted. Discord webhook URLs in `nodes.config` are stored in clear.
- A row with an unreadable token cannot be fixed by AREA: its user must link the service again.
