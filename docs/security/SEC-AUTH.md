# SEC-AUTH: registration and login resist abuse

Owner: Edu (#182).

This is additional work outside the locked catalogue selection, so it is not listed in [FEATURES.md](../FEATURES.md).

## Feature

- **Identifier:** SEC-AUTH
- **Claim:** a sign-in cannot be sent to another address, replayed or finished with a stolen code, on the web and on Android. A password-guessing loop is slowed down and recorded, and the real user is never locked out for good.

## Attack scenarios

| Attacker | Action | Impact without the protection |
|---|---|---|
| Anyone with a link | Starts a Google sign-in whose `redirect_uri` points to an address they control | The authorization code goes to the attacker |
| Anyone who saw a callback URL | Opens `/auth/google/callback?state=…&code=…` again, or a made-up one | The victim's browser is signed in to the attacker's account, or a sign-in is replayed |
| Anyone who intercepts the code (on Android, another app with the same URL scheme) | Exchanges the code for tokens | The attacker signs in as the user |
| Anyone who can reach the API | Loops over passwords on `POST /auth/login`, or registers many accounts | A weak password is found; inboxes are flooded with confirmation e-mails |

## 1. Exact redirect targets

**Who controls the list.** The provider holds it, not AREA. The team member who owns each OAuth app enters the exact callback URLs in the provider's console: Google Cloud (Credentials, the web client, "Authorized redirect URIs") and GitHub (OAuth app settings, "Authorization callback URL"). The API never reads a redirect target from the request. It builds the URL from `API_BASE_URL`:

| Flow | Callback | Code |
|---|---|---|
| Google sign-in (web) | `API_BASE_URL` + `/auth/google/callback` | `server/internal/sso/google.go` |
| Linking a service | `API_BASE_URL` + `/services/<service>/callback` | `server/internal/oauth/providers.go` |

After the callback, the API sends the browser only to `WEB_BASE_URL`. The web client's `?next=` accepts only paths inside the app: `safeNext` refuses `//evil.example` and `/\evil.example` (`web/src/features/auth/lib/next.ts`).

**A close but invalid target is rejected.** On 30 December 2026 we asked Google's authorization endpoint for our web client with five values of `redirect_uri`. A valid PKCE challenge was sent each time:

```text
http://localhost:8080/auth/google/callback       ACCEPTED (Google shows its sign-in page)
http://localhost:8080/auth/google/callback/      REFUSED redirect_uri_mismatch
http://localhost:8080/auth/google/callbackx      REFUSED redirect_uri_mismatch
http://localhost:8081/auth/google/callback       REFUSED redirect_uri_mismatch
http://127.0.0.1:8080/auth/google/callback       REFUSED redirect_uri_mismatch
```

A trailing slash, one extra letter, another port and another name for the same machine are all refused.

## 2. Unsolicited or replayed callbacks

`GET /auth/google/start` creates three random values of 32 bytes each:

- a `state`, sent to Google;
- a binding value, set in the `area_sso_binding` cookie (HttpOnly, 10 minutes);
- a nonce, placed inside the ID token by Google.

For 10 minutes, Redis keeps a hash of the state, a hash of the binding, and the nonce and the PKCE verifier (section 3) in clear (`server/internal/sso/state.go`). A callback is accepted only if:

1. its state is in Redis. The state is deleted as soon as it is read (`GETDEL`), so it works once;
2. the browser sends the binding cookie that matches it, so only the browser that started the sign-in can finish it;
3. the ID token holds the same nonce.

**What distinguishes the second attempt:** the first callback deletes the state, so the second one finds nothing. The same holds for linking a service (`server/internal/oauth/state.go`), where the state is also tied to the user who started the link.

Observed against the local API on 30 December 2026:

```text
unsolicited: /auth/google/callback?state=madeup&code=madeup
302 http://localhost:8081/auth/google/callback?error=invalid_state

start, then the real state without the browser's cookie:
302 http://localhost:8081/auth/google/callback?error=invalid_state

start, then the real state with the cookie, twice:
302 http://localhost:8081/auth/google/callback?error=oidc_failed      <- state accepted, Google refuses the made-up code
302 http://localhost:8081/auth/google/callback?error=invalid_state    <- the replay
```

The second line also shows that a state used without the cookie is used up, so the real browser cannot finish with it either.

| Test | Shows |
|---|---|
| `TestCallbackStateWorksOnce` ([sso/google_test.go](../../server/internal/sso/google_test.go)) | a sign-in callback replayed with the same state is refused |
| `TestCallbackRefusesBadState` (same file) | an unknown or missing state, or a missing cookie or another browser's cookie, is refused before any account is touched |
| `TestCallbackStateIsSingleUse`, `TestCallbackRejectsBadState` ([oauth/handlers_test.go](../../server/internal/oauth/handlers_test.go)) | the same for linking a service |

## 3. Authorization code interception

**Mechanism.** Every flow uses PKCE (S256). At the start the API draws a random `code_verifier`, keeps it in Redis next to the state, and sends Google or the service only `code_challenge = BASE64URL(SHA-256(code_verifier))`. To exchange the code for tokens, the API must send the verifier itself. Someone who intercepts the code (a log, a browser history, another app on the phone) does not have the verifier. They cannot exchange the code: the provider answers `invalid_grant`. The challenge cannot be reversed into the verifier.

`TestStartRedirectsToGoogleWithPKCEAndNonce` and `TestAuthorizeReturnsConsentURLWithStateAndPKCE` check that `code_challenge_method=S256` is sent. The URL from the live start above contains it too.

**Limits.**

- PKCE protects the code, not the account. Someone who controls the user's browser while they sign in can still act as the user.
- The verifier is in Redis for 10 minutes. Anyone with read access to Redis during that time holds both halves.
- PKCE does not replace the exact redirect list. Both are needed.

## 4. The same protections on mobile

The Android app signs in with e-mail and password on the same `POST /auth/login` and `POST /auth/register`, so the limits below apply to it unchanged. It shows the same message on a 429 (`auth.errors.tooManyAttempts`, `mobile/src/features/auth/authApi.ts`).

Google sign-in on Android (`mobile/src/features/auth/google/googleFlow.ts`) opens Google in a Custom Tab and comes back to the app. The three protections are the same as on the web, but the app holds the secrets instead of the API:

- **Exact target:** the redirect is `com.areamobile:/oauth2redirect`, the package name as a custom scheme. Google allows no other target for an Android client: the client is registered with package `com.areamobile` and the SHA-1 of its signing key ([mobile/README.md](../../mobile/README.md)). The app only handles URLs that start with this exact value (`isGoogleRedirect`).
- **Unsolicited or replayed:** the app draws its own random `state` and keeps it in memory with the verifier. A callback with another state, or a second callback after the first one used the pending sign-in, is rejected before any request is sent. The app also asks the API for a nonce first (`GET /auth/google/mobile`). The API keeps it for 10 minutes and deletes it as it is used, so a leaked ID token cannot sign in again.
- **Interception:** on Android, another app can register the same custom scheme and receive the code. PKCE is the answer here. The verifier never leaves the app's memory, so the other app holds a code it cannot exchange. The app sends the API only the ID token, and the API checks that it was issued for `GOOGLE_ANDROID_CLIENT_ID` and holds the nonce.

Mobile Google sign-in is not configured on the local stack (`GET /auth/google/mobile` answers 503), so this part was checked with the tests below, not observed live.

| Test | Shows |
|---|---|
| `asks Google for a code with PKCE S256, a fresh state and the server nonce` ([googleFlow.test.ts](../../mobile/src/features/auth/google/googleFlow.test.ts)) | the Android request carries PKCE, its own state and the server's nonce |
| `rejects a callback whose state is not the one it sent`, `rejects a callback when no sign-in holds a verifier` (same file) | a forged or replayed callback is refused in the app |
| `TestMobileSignInNonceWorksOnce` ([sso/mobile_test.go](../../server/internal/sso/mobile_test.go)) | the same ID token and nonce sent twice: the second is refused |
| `TestMobileSignInRefusesANonceTheServerNeverIssued` (same file) | a nonce the server did not hand out is refused |
| `TestMobileSignInRefusesBadIDTokens` (same file) | an ID token for the web client, another nonce, another issuer, another signing key, or an expired one is refused |

## 5. Rate limits on registration and login

**Before.** On 30 December 2026, before the limit, `scripts/attack-login.sh` sent 30 wrong passwords for the local test account in 3 seconds. Every one was answered, and the API logged nothing:

```text
16:24:14 attempt  1: 401
...
16:24:17 attempt 30: 401
summary: 401 x30
```

**Limits.** They are counted in Redis, so every API replica shares them (`server/internal/ratelimit`), for each address and for each account:

| Endpoint | Per address | Per account | Variable in `.env` |
|---|---|---|---|
| `POST /auth/login` | 30 per 15 min | 10 per 15 min | `AUTH_LIMIT_LOGIN_IP`, `AUTH_LIMIT_LOGIN_ACCOUNT` |
| `POST /auth/register` | 10 per hour | 3 per hour | `AUTH_LIMIT_REGISTER_IP`, `AUTH_LIMIT_REGISTER_ACCOUNT` |

- The per-account limit stops a loop spread over many addresses. The per-address limit stops one address trying many accounts.
- On registration, the per-account limit also stops someone from flooding a victim's inbox, because registering an address again e-mails its owner.
- The account key is a hash of the e-mail in the same normalized form the login uses, so `<bob@example.com>` and `bob@example.com` share one counter and Redis never holds e-mail addresses.
- Behind the HTTPS proxy of staging, the address comes from `X-Forwarded-For`. The API reads it only when the request comes from a network in `TRUSTED_PROXIES`, and takes the last address that is not a proxy, so a client cannot invent one.
- The address is always checked first. Once it is over its limit, its attempts no longer count against any account, so a blocked address cannot use up the attempts of other users.
- Every attempt that passes the address check counts, successful or not. The API checks the limit before the password, so the answer does not tell whether a guess was right.

**Over the limit** the API answers `429 Too Many Requests` with `{"error": "too_many_attempts"}` and `Retry-After: <seconds until the window ends>` (documented in `openapi.yaml`). The web and Android clients show "Too many attempts. Try again later, it can take up to an hour."

**After.** The same loop, against the rebuilt API, for an address with no account:

```text
16:43:32 attempt  1: 401
...
16:43:38 attempt 10: 401
16:43:39 attempt 11: 429 (Retry-After: 893s)
16:43:40 attempt 12: 429 (Retry-After: 892s)
...
16:43:42 attempt 15: 429 (Retry-After: 890s)
summary: 429 x5 401 x10
```

## 6. Nobody is locked out for good

The window starts at the first attempt and expires on its own in Redis. No one has to unlock anything, and refused attempts do not push the end further away. During the window even the right password gets 429. After it, the user logs in normally. If Redis is down, logins are let through (see the limits below).

Observed with the account window shortened to 1 minute (`AUTH_LIMIT_LOGIN_ACCOUNT=3/1m`) for the local test account:

```text
16:55:53 attempt  1: 401
16:55:54 attempt  2: 401
16:55:55 attempt  3: 401
16:55:55 attempt  4: 429 (Retry-After: 58s)
16:55:55 real password: HTTP/1.1 429 Too Many Requests Retry-After: 57
16:56:58 real password: HTTP/1.1 200 OK
```

**Recovery for the user:** wait until the window ends, at most 15 minutes for login and 1 hour for registration. Signing in with Google does not use these counters.

## 7. What is recorded, and attack indicators

The API logs the address and the time, never the e-mail or the password:

```text
INFO auth: login failed ip=172.19.0.1
WARN auth: rate limited action=login limit=account ip=172.19.0.1 retry_after_s=890
```

Searching the API logs of both runs for the e-mail and the password found nothing.

**Indicators of an attack:**

1. Many `auth: login failed` lines from one `ip` within a few minutes: a password-guessing loop.
2. Any `auth: rate limited` line with `limit=account`: one account was targeted beyond what a person forgetting their password would do. With `limit=ip`, one address is trying many accounts.
3. `auth: rate limited action=register`: accounts created in bulk, or someone flooding an inbox with confirmation e-mails.
4. `auth: rate limit unavailable, attempt allowed`: Redis is down and the limits are off.

## Verification

Tests, in `server/` with the test database and Redis of the [README](../../README.md#testing):

| Test | Shows |
|---|---|
| `TestLoginIsLimitedPerAccount` ([auth/ratelimit_test.go](../../server/internal/auth/ratelimit_test.go)) | 429 with `Retry-After` after the limit, even with the right password and from another address; 200 once the window ends |
| `TestLoginIsLimitedPerAddress` | one address trying many accounts is limited; another address is not |
| `TestRegisterIsLimitedPerAccount`, `TestRegisterIsLimitedPerAddress` | the same for registration; no extra e-mail is sent |
| `TestBlockedAddressDoesNotUseUpAccounts` | an address over its limit cannot block other accounts |
| `TestLoginStillWorksWhenTheLimiterIsDown` | if Redis fails, users can still log in |
| `TestLoginDoesNotWaitForAHungLimiter` | if Redis does not answer, the login goes on after about 1 second |
| `TestAttemptsAreLoggedWithoutSecrets` | the logs have the address and the limit, never the e-mail or the password |
| `TestAccountLimitCoversEverySpelling` | other spellings of the same e-mail do not get a new counter |
| `TestClientIP` | the client's address is read from a trusted proxy only, and an invented one is ignored |
| `TestLimitsFromEnv` | the `.env` values are read; wrong ones stop the API at start |
| `TestHitAllowsUpToTheLimit`, `TestTheWindowExpiresOnItsOwn`, `TestRefusedAttemptsDoNotExtendTheWindow`, `TestKeysAreIndependent` ([ratelimit_test.go](../../server/internal/ratelimit/ratelimit_test.go)) | the Redis counter |

To replay the attack, with the stack running:

```sh
scripts/attack-login.sh someone@example.com 15
docker compose logs api | grep 'auth:'
```

## Limits

- **Shared address behind Docker Desktop.** On a laptop with Docker Desktop, the API sees every client as the Docker gateway (`172.19.0.1` above), so the per-address limit is shared by everyone on that machine. On a Linux server the API sees the real address.
- **The proxy must be configured.** Behind a proxy, `TRUSTED_PROXIES` must hold its network. If it is empty or wrong, every client shares the proxy's address: 30 logins per 15 minutes for all of them together. Check it with the `ip` in the logs after a failed login.
- **Fails open.** If Redis is down or does not answer within 1 second, nothing is limited. We chose this because a login outage hurts every user; it is logged (indicator 4).
- **Lockout of one account.** Anyone who knows an e-mail address can keep its login window full and stop the real user from logging in with a password. Each window ends on its own, and Google sign-in still works. With its 30 attempts, one address can still block about 3 accounts (10 attempts each) for 15 minutes.
- **Fixed windows.** An attacker can send the full limit at the end of one window and again at the start of the next: at most 20 guesses per account in a short burst, then 10 per 15 minutes.
- **Other endpoints.** Only `/auth/login` and `/auth/register` are limited. `/auth/verify-email` takes a 32-byte random token, which cannot be guessed.
- **GitHub's rule is looser.** GitHub accepts any `redirect_uri` on the registered host and port whose path is under the registered callback. The target stays on our API, which has no open redirect.
