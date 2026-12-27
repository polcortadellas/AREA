# Keigan's decision: React on the web, React Native on Android

**In one sentence:** both clients are written in TypeScript and share the API types and the logic that is not visual, so four people maintain two apps with one language.

- **Record:** [ADR 0005](../adr/0005-react-react-native.md), [AQ-04](../TECHNICAL_QUESTIONS.md), [front-end matrix](../tech-selection/frontend-selection.md)
- **PRs:** [#72](https://github.com/polcortadellas/AREA/pull/72) web base, [#80](https://github.com/polcortadellas/AREA/pull/80) Android base, [#85](https://github.com/polcortadellas/AREA/pull/85) workflow builder, [#133](https://github.com/polcortadellas/AREA/pull/133) shared code and Android history, [#198](https://github.com/polcortadellas/AREA/pull/198) English and Spanish, [#199](https://github.com/polcortadellas/AREA/pull/199) accessibility
- **Code:** [`shared/src`](../../shared/src), [`web/src`](../../web/src), [`mobile/src`](../../mobile/src), [`web/orval.config.ts`](../../web/orval.config.ts)

## 1. Need

The subject asks for a web client and an Android client. For us that meant:

1. Four people must be able to work on both clients.
2. When the API changes, neither client may be forgotten.
3. Forms and service lists come from `/about.json`, with no rule for one service in a client.
4. Both clients are in English and Spanish, and meet WCAG AA.

## 2. Alternatives

| Option | For | Against |
|---|---|---|
| **React + React Native** (chosen) | One language. Types and logic are shared | Screens are written twice. React scored below Vue |
| **Vue + another mobile technology** | Best score in our matrix (60, React 52). Two-way binding suits dynamic forms | Kotlin or Flutter for Android, so a second language and a second copy of the logic |
| **Flutter for both** | One code base, screens included | Scored 36. The web build draws on a canvas, which is weak for accessibility. Nobody knew Dart |
| **React + native Kotlin** | Full access to Android | A second language for a client that mostly lists and toggles |

**The matrix did not choose React.** It compared web frameworks only and had no mobile criterion. The Android client decided it.

## 3. Decision

```
openapi.yaml ─► Orval ─► shared/src/model (types) ─┐
                                                   ├─► web    (React, its own screens)
shared/src (catalogue, errors, runs, translations) ┴─► mobile (React Native, its own screens)
```

- **Shared:** API types, reading `/about.json`, API errors, unlinked services, run formatting, and the Spanish texts of the catalogue and server messages.
- **Not shared:** screens, navigation, and the HTTP layer. The web uses an HttpOnly cookie. Android sends a bearer token kept in the Keystore.
- **The builder is web only**, as planned in [`FEATURES.md`](../FEATURES.md).

## 4. Evidence

### Automated tests (in CI)

| Claim | Test |
|---|---|
| The web builder draws its forms from `/about.json` | [`WorkflowBuilderPage.test.tsx`](../../web/src/features/builder/pages/WorkflowBuilderPage.test.tsx) |
| Android lists the services from `/about.json` | [`ServicesScreen.test.tsx`](../../mobile/src/features/services/ServicesScreen.test.tsx) |
| A node without a translation still shows the server's text | [`localize.test.ts`](../../shared/src/localize.test.ts) |
| No English is left after switching to Spanish | [web](../../web/src/test/spanish.test.tsx), [Android](../../mobile/src/spanish.test.tsx) |
| The web works with the keyboard only, and axe finds no violation | [`keyboard.spec.ts`](../../web/e2e/keyboard.spec.ts), [`axe.spec.ts`](../../web/e2e/axe.spec.ts) |
| The Android token is in the Keystore, never in AsyncStorage | [`tokenStorage.test.ts`](../../mobile/src/storage/tokenStorage.test.ts) |

On 2026-12-27 all of them passed: 360 web and shared tests, 180 Android tests, 76 browser tests.

### Observed result (2026-12-27)

**One API change is caught in both clients.** In a copy of the repository I renamed `enabled` to `active` in the shared `WorkflowSummary` type, then ran the type check of each client:

| | Before | After |
|---|---|---|
| Web | 0 errors | 40 errors |
| Android | 0 errors | 35 errors |

CI runs both type checks, so this change could not be merged with one client forgotten.

**How much is shared** (lines of TypeScript, without tests):

| Part | Lines |
|---|---|
| Shared, generated from `openapi.yaml` | 1,478 |
| Shared, written by hand | 1,043 |
| Web only (without generated code and mocks) | 8,403 |
| Android only | 6,109 |

Most client code is screens, and it is **not** shared. The gain is one language and one definition of the API, not half the code.

**A new service needs no client change.** The Google ([#162](https://github.com/polcortadellas/AREA/pull/162)) and Spotify ([#163](https://github.com/polcortadellas/AREA/pull/163)) connectors changed no file in `web/`, `mobile/` or `shared/`. Colours, icons and Spanish texts are optional extras.

**Accessibility:** the [audit](../ACCESSIBILITY.md) covers both clients, with Orca on the web and TalkBack on Android.

## 5. Trade-offs

- **Screens are written twice.** A visual change is made two times, and the two apps can drift apart.
- **React Native was chosen without a spike.** The matrix says so. It was a risk, and only the working app removed it.
- **Some native code remains:** 160 lines of Kotlin, for start-up, the Google sign-in tab and the app language.
- **The generated HTTP client is web only.** Android shares the types but has its own small client, because its session works differently.
- **The Android accessibility scan is not in CI.** It needs an emulator, so we run it by hand.

## 6. "What if you had chosen the rejected option?"

**With Vue**, the web would be Vue and Android would be Kotlin or Flutter.

- **Better:** the builder's forms would need less code, thanks to two-way binding.
- **Worse:** the 1,043 shared lines written by hand would exist twice, in two languages. The API types would be generated twice, by two tools. Fewer of us could fix both clients.
- **The same:** the server, `openapi.yaml`, `/about.json`, and writing the screens twice.

**With Flutter**, both clients would be one Dart code base.

- **Better:** most screens would be written once. This is its real advantage over our choice.
- **Worse:** we would all learn Dart first. On the web, screen readers would depend on Flutter's semantics tree instead of HTML, and our axe tests rely on HTML.
- **Unknown:** we kept no measurements from the Flutter spike, so its 36 is an estimate.

**Would it have worked?** Yes, both. Without an Android client, I would have followed the matrix and chosen Vue. With one, React and React Native cost this team the least.

## 7. Show it live (3 minutes)

With the stack running and the Android app signed in to the same account:

1. Pause a workflow on the web. Pull to refresh on Android: it is paused there too.
2. Switch Android to Spanish. The services and their descriptions change language.
3. In `shared/src/model/workflowSummary.ts`, rename `enabled` to `active`.
4. Run `npm run typecheck` in `web/`, then in `mobile/`. Both fail.
5. Undo it with `git restore shared/src/model/workflowSummary.ts`.
