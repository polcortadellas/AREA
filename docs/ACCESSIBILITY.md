# Accessibility audit: web and Android

Standard: WCAG 2.1, levels A and AA. Audited on 24 and 25 December 2026, in English, with the web app answered by its MSW mocks and the Android app by a fake server.

## Result

- Web: axe-core finds no violation of any impact on any page, in the light and dark themes.
- Web: the whole path (sign up, log in, link a service, build and save a workflow, history, replay) works with the keyboard only and with a screen reader (Orca).
- Android: the checks behind Accessibility Scanner run on every screen in both themes. What is left is listed under [Accepted findings](#accepted-findings), with the reason.
- Android: the path the app offers (server, log in, workflows, pause, run now, run detail, services, settings) works with TalkBack.
- NVDA, VoiceOver and the Accessibility Scanner app were **not** used. See [Limits](#limits).

## Method

| What | Tool | Where | In CI |
| --- | --- | --- | --- |
| Automatic rules, contrast included | axe-core in Chromium (Playwright), light and dark | `web/e2e/axe.spec.ts` | Yes |
| Automatic rules while developing | axe-core in unit tests and in the dev console | `web/src/test/axe.ts`, `devAxe.ts` | Yes (tests) |
| Contrast of every colour pair | Computed from the theme colours | `contrast.test.ts` in `web/src/test` and `mobile/src/theme` | Yes |
| Keyboard only, focus kept after each action | Playwright, no mouse | `web/e2e/keyboard.spec.ts` | Yes |
| 320 px width, 400% zoom, 24 px targets | Playwright | `web/e2e/layout.spec.ts` | Yes |
| Screen reader on the web | Orca 48.1 with Chromium 156, speech recorded as text | By hand | No |
| Android checks | Accessibility Test Framework 4.1.1, the engine of Accessibility Scanner, on an API 35 emulator | `mobile/android/app/src/androidTest` | No, needs an emulator |
| Screen reader on Android | TalkBack 15.0 on Android 15 (emulator), real swipe and double-tap gestures, speech recorded as text | By hand | No |

```bash
cd web && npx playwright install chromium && npm run test:a11y
cd mobile/android && ./gradlew connectedReleaseAndroidTest   # with an emulator running
```

Each suite can also fail: the axe suite has a test that a page with low contrast and an unnamed button is reported.

## Screens covered

**Web:** log in, sign up, confirm email, dashboard, services, new and edited workflow, workflow history, failed runs, page not found; plus their states: field errors, refused log in, sign up done, delete dialog, open account menu, no results, workflow refused by the server, variable picker, paused workflow, dead run, replayed run.

**Android:** server setup, log in, register, check your email, workflows, workflow detail (runs and steps), run detail, services, settings; plus their states: errors, connection checked, refused log in, refused registration, password shown, refused change, no match, opened data.

## Fixed on the web

| WCAG | Finding | Fix |
| --- | --- | --- |
| 1.4.3 | "Move to…" menu in the dark theme: 1.01:1 | Uses the text colour of the theme |
| 1.4.3 | Ghost buttons on paused cards and a hovered "Insert variable": 4.07:1 | Use the main text colour |
| 2.5.3 | The account menu showed a letter that its name did not contain | The letter is decoration, drawn with CSS; the name is unchanged |
| 2.4.2 | Every page was titled "AREA" | Each page has its own title |
| 2.4.3, 4.1.3 | Changing page moved no focus and said nothing | The focus goes to the page's heading |
| 2.4.3 | Focus lost when a button was disabled while waiting, or removed (link, delete, replay, builder steps, first save) | Waiting buttons keep the focus (`aria-disabled`); otherwise it moves to the result or the nearest control |
| 4.1.3 | Results put on the page together with their live region were not announced | Live regions are always there |
| 4.1.3 | Copying JSON announced a stray "Copy" | Only the result is announced |
| 1.3.1, 3.3.2 | Fields described by text that did not exist; required fields not marked for screen readers | Descriptions only when present, `aria-required` |
| 1.4.10 | The builder overflowed at 320 px; sticky bars covered the page at 400% zoom | Steps wrap; bars stop sticking |
| 4.1.2 | Errors of past runs announced as new alerts | Plain text |
| 2.5.8 (2.2) | The footer's APK link was under 24 px | Larger target |
| 2.4.7 | Thin focus ring | Thicker ring |

## Fixed on Android

| WCAG | Finding | Found by | Fix |
| --- | --- | --- | --- |
| 4.1.2 | Fields had a content description, which hides the typed text | Scanner checks | Fields are linked to their visible label |
| 2.4.3 | Logging in disabled the fields and moved TalkBack to another control | TalkBack | Fields stay enabled |
| 2.4.3 | Opening data moved TalkBack to the run ID | TalkBack | Text cannot be selected while a screen reader is on (TalkBack has its own copy command) |
| 1.3.2 | The unlinked-service warning and opened data were read before the control they follow | TalkBack | Each is a stop of its own, in order |
| 2.4.6 | Several "Configuration, 1 field" buttons on one page | Scanner checks | The step number is part of the name |
| 1.4.4 | Header titles ignored the font size; long texts were cut | Scanner checks, code review | Titles scale, texts wrap |
| 1.3.1 | A run was read without its error and duration; a service's permissions were not read | Code review | Part of the name |
| 2.5.5 (AAA) | Tabs of 44 dp, under Android's 48 dp | Code review | 48 dp |

## Accepted findings

`AccessibilityScanTest.kt` skips exactly these; anything else fails it.

| Check | Where | Why it is not a problem |
| --- | --- | --- |
| No speakable text | Email and password | The label is linked with `labeledBy`, which the framework does not follow. TalkBack says "Edit box for Email". |
| Same text twice | "Log in", the bottom tabs, "Recent runs" | The other one is the title of the screen or section, not a control. |
| Same text twice | "View services" on each workflow | Every one opens the same screen, and the warning is read just before it. |
| Contrast | Server address, dark theme (4.35:1) | The tool measures the border. The text is 8.19:1. |
| Contrast | Text cut by the edge of the page | Too few pixels to measure; the same colours pass in full and in `contrast.test.ts`. |

## Limits

- **NVDA and VoiceOver were not run:** they need Windows and macOS. Orca, the Linux screen reader, was used instead. Worth one pass on each before a public release.
- **The Accessibility Scanner app was not run:** it needs a Google account to install. The test uses the same check engine.
- **No physical phone and no disabled users** took part. TalkBack ran on an emulator.
- **Android's register and check your email screens were added later:** the scan covers them (27 December), but they were not tried with TalkBack.
- **Spanish was not listened to.** Its texts are checked for completeness, not for pronunciation.
- **Google's and GitHub's own sign-in pages** are outside the app.
- **Orca oddities left as they are:** it sometimes reads the previous page title before the new heading, and says "clickable" after a heading. The new heading is always read.
- **The Android checks are not in CI:** run them before a release.
