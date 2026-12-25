# SEC-CRYPTO: OAuth2 tokens encrypted at rest

Owner: Achille (#49, #67).

## Feature

- **Identifier:** SEC-CRYPTO
- **Claim:** a copy of the database does not reveal a usable third-party token, and a stored token that was altered is refused.

## Attack scenario

- **Attacker:** anyone with a copy of the database (a leaked `pg_dump`, a backup, a volume) or read access to PostgreSQL. No AREA account is needed.
- **Target:** the access and refresh tokens of every linked service, in `user_services`. A GitHub token with the `repo` scope can read and write the user's repositories.
- **Action:** read the tokens from the dump, or change a stored value.
- **Impact without the protection:** the attacker acts as the user on GitHub, Google or Spotify.

## Reproduction

No GitHub account is needed: the token is made up. With the stack running (`make env`, `make up-front`):

**1. Store a token in clear,** as AREA did before #49:

```sh
docker compose exec -T postgres psql -U area -d area <<SQL
INSERT INTO users (email, password_hash) VALUES ('evidence@example.com', 'x');
INSERT INTO user_services (user_id, service, access_token_enc, refresh_token_enc)
SELECT id, 'github', convert_to('gho_$(openssl rand -hex 18)', 'UTF8'), convert_to('ghr_$(openssl rand -hex 38)', 'UTF8')
FROM users WHERE email = 'evidence@example.com';
SQL
```

**2. Read it as the attacker.** `67686f5f` is `gho_` in hex:

```sh
docker compose exec -T postgres pg_dump -U area -d area --data-only -t user_services | grep 67686f5f
```

**3. Encrypt it, then repeat step 2.** Nothing is found:

```sh
make rotate-token-key
```

**4. Change one byte, then run `make rotate-token-key` again.** It refuses the value and exits with an error:

```sh
docker compose exec -T postgres psql -U area -d area <<'SQL'
UPDATE user_services
SET access_token_enc = set_byte(access_token_enc, octet_length(access_token_enc) - 1,
                                get_byte(access_token_enc, octet_length(access_token_enc) - 1) # 1)
WHERE user_id = (SELECT id FROM users WHERE email = 'evidence@example.com');
SQL
```

**5. Clean up:**

```sh
docker compose exec -T postgres psql -U area -d area -c "DELETE FROM users WHERE email = 'evidence@example.com';"
```

## Observed evidence

Dump of a real linked GitHub account on 10 December 2026, before the tokens were encrypted. The `bytea` columns held the tokens as plain bytes (cut after 8 bytes here):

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

## Protection

**Cipher.** Every token is encrypted with AES-256-GCM (`server/internal/seal`). `sealToken` and `openToken` in `server/internal/oauth/tokens.go` are the only places a token is converted for storage. A stored value is:

```text
format (1 byte, 0x01) | key ID (4) | nonce (12, random per value) | ciphertext | tag (16)
```

- The nonce is drawn by `cipher.NewGCMWithRandomNonce` for each value, so the same token sealed twice gives two different values.
- The key ID is the first 4 bytes of `SHA-256("area token key id\0" || key)`. It tells which key sealed a value without revealing the key.
- The value is bound to its row: the additional data is `user_services|<user_id>|<service>|access` (or `refresh`). A ciphertext copied into another user's row or into the other column fails to decrypt.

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

## Verification

Run on 25 December 2026 on `dev` (`73e4dd0`), with a made-up token.

**Tests.** `go test -race ./internal/seal ./internal/oauth` in `server/`, with the test database of the [README](../../README.md#testing). Without it, the `oauth` tests are skipped:

| Test | Shows |
|---|---|
| `TestRoundTrip`, `TestEachSealUsesAFreshNonce` | round trip; two seals of the same token differ |
| `TestAnyChangedByteIsRejected` | flipping any single byte of a sealed value is refused |
| `TestOpenErrors` | wrong key, other row, other column, plaintext, truncated and empty values are refused |
| `TestRotation`, `TestFromEnv` | old key decrypts only, new key seals; missing or short keys are refused |
| `TestAlteredTokenIsNeverUsed` | an altered access or refresh token gives `ErrTokenUnreadable`, and no refresh call is made |
| `TestTokenCopiedToAnotherUserIsRejected` | a ciphertext copied into another user's row does not open |
| `TestResealRotatesKeyAndMigratesPlaintext` | the script reseals old-key rows, encrypts plaintext rows, skips current ones, counts unreadable ones; afterwards the new key alone opens every row |

**Before and after encryption.** The same row, first 21 bytes of each value:

```text
 service |                access_head                 | access_len |                refresh_head                | refresh_len | contains_gho_
---------+--------------------------------------------+------------+--------------------------------------------+-------------+---------------
 github  | 67686f5f6330323061646435353262626538666132 |         40 | 6768725f3765356539643138353631346632313235 |          80 | t
```

```text
$ make rotate-token-key
INFO tokens resealed key_id=7c1648ff resealed=0 plaintext=2 current=0 unreadable=0
```

```text
 service |                access_head                 | access_len |                refresh_head                | refresh_len | contains_gho_
---------+--------------------------------------------+------------+--------------------------------------------+-------------+---------------
 github  | 017c1648ffedbd0ed0279ec0d0b5e27d0d0e78a6b9 |         73 | 017c1648ff29aed4c49a9df7b871c2cb8aad6cbea2 |         113 | f
```

The new value starts with the format byte `01` and the key ID `7c1648ff`. Each value is 33 bytes longer than the token: 17 bytes of header and the 16-byte tag. A full dump no longer contains `gho_`.

**One changed byte.** The script refuses the access token and leaves the refresh token, which was not changed, as it is:

```text
WARN reseal: token left as it is service=github user=… token=access err="authentication failed: the value was altered or belongs to another row"
INFO tokens resealed key_id=7c1648ff resealed=0 plaintext=0 current=1 unreadable=1
```

A workflow using the altered token is skipped, and GitHub is not called:

```text
WARN scheduler: workflow skipped until its credentials work workflow=… type=github.new_issue err="github: stored token cannot be decrypted, link the service again (github access token): authentication failed: the value was altered or belongs to another row"
```

With the original byte back, the same workflow does call GitHub, which rejects the made-up token. This shows that the refusal above came from AREA:

```text
INFO scheduler: credentials work again workflow=…
WARN scheduler: poll workflow=… type=github.new_issue err="github: 401 Bad credentials"
```

**Rotation.** With a new key, and the previous one in `TOKEN_ENCRYPTION_OLD_KEY`:

```text
$ make rotate-token-key
INFO tokens resealed key_id=c1579a8a resealed=2 plaintext=0 current=0 unreadable=0
```

After removing the old key and restarting, the new key alone opens both values:

```text
$ make rotate-token-key
INFO token encryption key_id=c1579a8a old_key=false
INFO tokens resealed key_id=c1579a8a resealed=0 plaintext=0 current=2 unreadable=0
```

**Logs.** `make check-logs` found no token, clear or encrypted, in the logs of this run. It compares them with fragments of the stored values too. See [SYS-SECRETS](SYS-SECRETS.md).

## Limits

- The key lives in the environment of three containers. Anyone who can read that environment (`docker inspect`, `/proc/<pid>/environ`, the host's `.env`) can decrypt a dump. A secret manager or a KMS would keep it off the host; this is out of scope for the project.
- Tokens are decrypted in the memory of the worker and the scheduler while they are used.
- A token in a database dump taken before encryption stays exposed: a rotation does not change the tokens themselves. The tokens must be revoked on the provider (for GitHub: Settings → Applications → Authorized OAuth Apps), and the user links the service again.
- Only `user_services` is encrypted. Discord webhook URLs in `nodes.config` are stored in clear.
- A row with an unreadable token cannot be fixed by AREA: its user must link the service again.
