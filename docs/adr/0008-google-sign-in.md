# ADR 0008: Google is the only sign-in provider, linked on a verified e-mail

**Status:** Accepted
**Date:** 2026-12-26 (records the decisions built in F-02a, web, and F-02c, Android)

## Why a record

It decides who can own an account, and a mistake here lets someone take over another user's workflows and linked services. The subject asks for OAuth2 sign-in; we had to choose which provider is an identity and how it meets local accounts.

## Context

Users can register with an e-mail and a password (confirmed by e-mail) or sign in with a third-party account. The same person may do both. GitHub and Google both offer OAuth2, but only Google offers OpenID Connect, with a signed ID token that says whether the e-mail is verified.

## Decision

- **Google, through OpenID Connect, is the only sign-in provider.** GitHub is only a linked service for workflows, never an identity.
- **The server checks the ID token itself:** signature against Google's keys, issuer, audience, expiry and nonce, plus `state` and PKCE ([`sso/google.go`](../../server/internal/sso/google.go)).
- **Account rules,** in this order: find the account by `google_sub`; else by an e-mail Google says is verified; else create one. An unverified Google e-mail never creates nor links an account. Linking to a local account that was never confirmed drops its password, so whoever registered it first cannot keep access.
- **Android** runs the code flow in a Custom Tab with PKCE and sends the ID token with a nonce the server issued, valid once ([`sso/mobile.go`](../../server/internal/sso/mobile.go)).
- Both paths end in the same session as a password login.

## Alternatives considered

| Option | Why not here |
|---|---|
| **GitHub sign-in (OAuth2 only)** | No ID token. We would call `/user/emails` and trust the answer, and the e-mail can change on GitHub's side. Fine for linking repositories, weaker as proof of identity |
| **Both Google and GitHub as identities** | Two providers can claim the same e-mail, which needs rules for merging accounts. More cases to test, and no requirement asks for it |
| **An identity service (Keycloak, Auth0)** | One more service to run, or an external dependency for every login. Our needs are one provider and local accounts |
| **Link on any e-mail Google returns** | An attacker with an unverified Google e-mail equal to a victim's could take over the account. Rejected for any project |

## Consequences

- **Positive:** an account can only be reached through a password the user set, or a Google account that proved the e-mail. Tests cover each rule (`TestGoogleSignInRefusesUnverifiedEmail`, `TestGoogleSignInTakesOverUnconfirmedAccount`, `TestMobileSignInRefusesANonceTheServerNeverIssued`).
- **Negative (accepted):** someone without a Google account must use a password. The Google app is in testing mode, so only listed accounts can sign in or link Google until it passes Google's review (README).
- `/healthz` reports Google as `degraded`, not down, when its keys cannot be fetched, because password login keeps working.

## Under the main alternative (GitHub as an identity too)

The login page would have two buttons. A user who signed in with GitHub and later with Google using the same e-mail would get either two accounts or a merge, and we would need to decide which provider wins for each field. GitHub e-mails would be read from the API rather than from a signed token, so a GitHub account whose e-mail changes could point to another AREA user.
