# Final plan: what actually happened

State on 1 January 2027. It compares the [plan of 16 November](project-wbs.md), kept unchanged, with the GitHub issues. The causes and lessons are in the [post-mortem](../docs/POST_MORTEM.md). The changes made at the MVP are in the [change analysis](M-25-plan-update-and-change-analysis.md).

**How to read the tables**

- **Done** is the day the issue was closed.
- **Days** is the difference with the plan: `+2` is 2 days late, `-4` is 4 days early.
- **Owner** shows a change as *planned → actual*.

## 1. Milestones

| Milestone | Planned | Actual |
|---|---|---|
| MVP feature freeze | 24 November | Missed: 4 of the 24 MVP tasks were closed later. The buffer week absorbed them |
| MVP defense | 1 December | 1 December |
| New plan for the final | Not planned | 19 December |
| Feature freeze | 30 December | Two late features were still in review on 1 January: SEC-AUTH ([#216](https://github.com/polcortadellas/AREA/pull/216)) and the SMTP provider ([#219](https://github.com/polcortadellas/AREA/pull/219)) |
| Delivery | 3 January | After this document |
| Final defense | 5 January | After this document |

## 2. MVP: 25 planned tasks

| Task | Work | Owner | Planned end | Done | Days | PRs |
|---|---|---|---|---|---|---|
| [M-01](https://github.com/polcortadellas/AREA/issues/18) | Monorepo and linters | Achille | 16 Nov | 16 Nov | on time | [#69](https://github.com/polcortadellas/AREA/pull/69) |
| [M-02](https://github.com/polcortadellas/AREA/issues/19) | Docker Compose stack | Achille | 17 Nov | 18 Nov | +1 | [#70](https://github.com/polcortadellas/AREA/pull/70) |
| [M-03](https://github.com/polcortadellas/AREA/issues/20) | CI pipeline | Edu | 17 Nov | 21 Nov | +4 | [#75](https://github.com/polcortadellas/AREA/pull/75) |
| [M-04](https://github.com/polcortadellas/AREA/issues/21) | Complete `.env.example` | Achille | 17 Nov | 18 Nov | +1 | [#73](https://github.com/polcortadellas/AREA/pull/73) |
| [M-09](https://github.com/polcortadellas/AREA/issues/22) | Typed node interfaces and registry | Edu | 17 Nov | 19 Nov | +2 | [#74](https://github.com/polcortadellas/AREA/pull/74) |
| [M-07](https://github.com/polcortadellas/AREA/issues/23) | PostgreSQL schema and migrations | Pol | 17 Nov | 18 Nov | +1 | [#71](https://github.com/polcortadellas/AREA/pull/71) |
| [M-10](https://github.com/polcortadellas/AREA/issues/25) | Workflow model and validation | Pol | 19 Nov | 20 Nov | +1 | [#77](https://github.com/polcortadellas/AREA/pull/77) [#78](https://github.com/polcortadellas/AREA/pull/78) |
| [M-05](https://github.com/polcortadellas/AREA/issues/26) | OpenAPI specification | Edu | 19 Nov | 21 Nov | +2 | [#79](https://github.com/polcortadellas/AREA/pull/79) |
| [M-06](https://github.com/polcortadellas/AREA/issues/27) | `/about.json` | Edu | 20 Nov | 23 Nov | +3 | [#82](https://github.com/polcortadellas/AREA/pull/82) |
| [M-08](https://github.com/polcortadellas/AREA/issues/28) | Registration, e-mail confirmation, login | Achille | 19 Nov | 21 Nov | +2 | [#76](https://github.com/polcortadellas/AREA/pull/76) |
| [M-11](https://github.com/polcortadellas/AREA/issues/29) | Outbox, Redis Streams, workers | Pol | 20 Nov | 22 Nov | +2 | [#81](https://github.com/polcortadellas/AREA/pull/81) |
| [M-12](https://github.com/polcortadellas/AREA/issues/30) | Workflow executor | Pol | 22 Nov | 23 Nov | +1 | [#84](https://github.com/polcortadellas/AREA/pull/84) |
| [M-13](https://github.com/polcortadellas/AREA/issues/31) | Polling scheduler | Pol | 22 Nov | 24 Nov | +2 | [#87](https://github.com/polcortadellas/AREA/pull/87) |
| [M-14](https://github.com/polcortadellas/AREA/issues/32) | OAuth2 linking and token refresh | Achille | 21 Nov | 24 Nov | +3 | [#88](https://github.com/polcortadellas/AREA/pull/88) |
| [M-15](https://github.com/polcortadellas/AREA/issues/33) | GitHub connector | Edu | 23 Nov | 26 Nov | +3 | [#94](https://github.com/polcortadellas/AREA/pull/94) |
| [M-16](https://github.com/polcortadellas/AREA/issues/34) | Discord connector | Edu | 22 Nov | 24 Nov | +2 | [#86](https://github.com/polcortadellas/AREA/pull/86) |
| [M-17](https://github.com/polcortadellas/AREA/issues/35) | Web client base | Keigan | 18 Nov | 19 Nov | +1 | [#72](https://github.com/polcortadellas/AREA/pull/72) |
| [M-18](https://github.com/polcortadellas/AREA/issues/36) | Web registration and login | Achille | 21 Nov | 23 Nov | +2 | [#83](https://github.com/polcortadellas/AREA/pull/83) |
| [M-19](https://github.com/polcortadellas/AREA/issues/37) | Web connected services | Edu | 22 Nov | 25 Nov | +3 | [#93](https://github.com/polcortadellas/AREA/pull/93) |
| [M-20](https://github.com/polcortadellas/AREA/issues/38) | Web workflow builder | Keigan | 22 Nov | 24 Nov | +2 | [#85](https://github.com/polcortadellas/AREA/pull/85) |
| [M-21](https://github.com/polcortadellas/AREA/issues/39) | Web dashboard and history | Keigan | 23 Nov | 25 Nov | +2 | [#91](https://github.com/polcortadellas/AREA/pull/91) [#95](https://github.com/polcortadellas/AREA/pull/95) |
| [M-22](https://github.com/polcortadellas/AREA/issues/40) | Android base | Keigan | 20 Nov | 21 Nov | +1 | [#80](https://github.com/polcortadellas/AREA/pull/80) |
| [M-23](https://github.com/polcortadellas/AREA/issues/41) | First decision records | All → Edu | 23 Nov | 24 Nov | +1 | [#89](https://github.com/polcortadellas/AREA/pull/89) |
| [M-24](https://github.com/polcortadellas/AREA/issues/42) | Integration tests and demo rehearsal | All → Pol | 24 Nov | 16 Dec | +22 | — |
| [M-25](https://github.com/polcortadellas/AREA/issues/43) | Updated plan and change analysis | All → Pol | 28 Nov | 30 Nov | +2 | [#129](https://github.com/polcortadellas/AREA/pull/129) [#134](https://github.com/polcortadellas/AREA/pull/134) |

M-24 stayed open for 15 days after the MVP defense.

## 3. Final: 25 planned tasks

| Task | Work | Owner | Planned end | Done | Days | PRs |
|---|---|---|---|---|---|---|
| [F-12](https://github.com/polcortadellas/AREA/issues/44) | API checked against OpenAPI in CI | Edu | 28 Nov | 30 Nov | +2 | [#126](https://github.com/polcortadellas/AREA/pull/126) |
| [F-01](https://github.com/polcortadellas/AREA/issues/45) | Android list, pause and history | Keigan | 4 Dec | 30 Nov | -4 | [#133](https://github.com/polcortadellas/AREA/pull/133) |
| [F-02a](https://github.com/polcortadellas/AREA/issues/46) | Google sign-in, server | Achille | 4 Dec | 10 Dec | +6 | [#153](https://github.com/polcortadellas/AREA/pull/153) |
| [F-02b](https://github.com/polcortadellas/AREA/issues/47) | Google sign-in, web | Keigan | 6 Dec | 14 Dec | +8 | [#146](https://github.com/polcortadellas/AREA/pull/146) |
| [F-02c](https://github.com/polcortadellas/AREA/issues/48) | Google sign-in, Android | Achille | 11 Dec | 24 Dec | +13 | [#164](https://github.com/polcortadellas/AREA/pull/164) |
| [F-03](https://github.com/polcortadellas/AREA/issues/49) | Token encryption (SEC-CRYPTO) | Achille | 5 Dec | 12 Dec | +7 | [#159](https://github.com/polcortadellas/AREA/pull/159) |
| [F-10](https://github.com/polcortadellas/AREA/issues/50) | `/healthz` (SYS-HEALTH) | Pol | 12 Dec | 4 Dec | -8 | [#144](https://github.com/polcortadellas/AREA/pull/144) |
| [F-04](https://github.com/polcortadellas/AREA/issues/51) | Retries (ENG-RETRY) | Pol | 4 Dec | 10 Dec | +6 | [#147](https://github.com/polcortadellas/AREA/pull/147) |
| [F-05](https://github.com/polcortadellas/AREA/issues/52) | Dead letters and replay (ENG-RETRY) | Pol | 8 Dec | 10 Dec | +2 | [#148](https://github.com/polcortadellas/AREA/pull/148) |
| [F-06](https://github.com/polcortadellas/AREA/issues/53) | Web page for failed runs | Pol | 10 Dec | 12 Dec | +2 | [#155](https://github.com/polcortadellas/AREA/pull/155) |
| [F-07a](https://github.com/polcortadellas/AREA/issues/54) | GitHub: new pull request | Edu | 3 Dec | 30 Nov | -3 | [#131](https://github.com/polcortadellas/AREA/pull/131) |
| [F-07b](https://github.com/polcortadellas/AREA/issues/55) | Google: Gmail and Drive | Edu | 6 Dec | 20 Dec | +14 | [#162](https://github.com/polcortadellas/AREA/pull/162) |
| [F-08a](https://github.com/polcortadellas/AREA/issues/56) | Spotify connector | Edu | 11 Dec | 18 Dec | +7 | [#163](https://github.com/polcortadellas/AREA/pull/163) |
| [F-08b](https://github.com/polcortadellas/AREA/issues/57) | OpenWeather connector | Edu | 13 Dec | 28 Dec | +15 | [#165](https://github.com/polcortadellas/AREA/pull/165) |
| [F-08c](https://github.com/polcortadellas/AREA/issues/58) | GitLab connector (contingency) | Edu | 15 Dec | not built | — | — |
| [F-09](https://github.com/polcortadellas/AREA/issues/59) | Dependency and log checks (SEC-DEPS) | Achille, Edu | 9 Dec | 10 Dec | +1 | [#151](https://github.com/polcortadellas/AREA/pull/151) |
| [F-11a](https://github.com/polcortadellas/AREA/issues/60) | Backup and restore (SYS-BACKUP) | Keigan | 13 Dec | 20 Dec | +7 | [#166](https://github.com/polcortadellas/AREA/pull/166) |
| [F-11b](https://github.com/polcortadellas/AREA/issues/61) | Automatic deployment | Achille | 16 Dec | not built | — | — |
| [F-13](https://github.com/polcortadellas/AREA/issues/62) | English and Spanish everywhere | Keigan | 18 Dec | 26 Dec | +8 | [#198](https://github.com/polcortadellas/AREA/pull/198) |
| [F-14](https://github.com/polcortadellas/AREA/issues/63) | Accessibility audit | Keigan | 21 Dec | 26 Dec | +5 | [#199](https://github.com/polcortadellas/AREA/pull/199) |
| [F-15](https://github.com/polcortadellas/AREA/issues/64) | Workflow with 4 or more reactions | Edu, Pol | 21 Dec | 23 Dec | +2 | [#191](https://github.com/polcortadellas/AREA/pull/191) |
| [F-16](https://github.com/polcortadellas/AREA/issues/65) | `HOWTOCONTRIBUTE.md` | Edu → Pol | 22 Dec | 30 Nov | -22 | [#123](https://github.com/polcortadellas/AREA/pull/123) |
| [F-17](https://github.com/polcortadellas/AREA/issues/66) | Final technical documentation | All → Edu | 28 Dec | open | — | [#205](https://github.com/polcortadellas/AREA/pull/205) |
| [F-18](https://github.com/polcortadellas/AREA/issues/67) | Security evidence notes | Achille | 29 Dec | 26 Dec | -3 | [#200](https://github.com/polcortadellas/AREA/pull/200) |
| [F-19](https://github.com/polcortadellas/AREA/issues/68) | Post-mortem, rehearsal, video, deck | Achille, Edu, Keigan, Pol | 3 Jan | open | — | — |

- **GitLab** was only a fallback if Spotify was blocked. It was not needed.
- **Automatic deployment** was built as part of SYS-RELEASE ([#168](https://github.com/polcortadellas/AREA/issues/168)).

## 4. Work added after 16 November

| Issue | Work | Owner | Added | Done | PRs |
|---|---|---|---|---|---|
| [#90](https://github.com/polcortadellas/AREA/issues/90) | Workflow and run history API | Pol | 24 Nov | 28 Nov | [#92](https://github.com/polcortadellas/AREA/pull/92) |
| [#97](https://github.com/polcortadellas/AREA/issues/97) | Builder saved a new workflow twice | Keigan | 27 Nov | 28 Nov | [#100](https://github.com/polcortadellas/AREA/pull/100) |
| [#98](https://github.com/polcortadellas/AREA/issues/98) | APK served by the web client | Achille | 27 Nov | 28 Nov | [#116](https://github.com/polcortadellas/AREA/pull/116) |
| [#101](https://github.com/polcortadellas/AREA/issues/101) | Timer service | Achille | 28 Nov | 29 Nov | [#124](https://github.com/polcortadellas/AREA/pull/124) |
| [#102](https://github.com/polcortadellas/AREA/issues/102) | Warning for unlinked services | Keigan | 28 Nov | 29 Nov | [#119](https://github.com/polcortadellas/AREA/pull/119) |
| [#103](https://github.com/polcortadellas/AREA/issues/103) | GitHub labels and `contains` | Edu | 28 Nov | 29 Nov | [#125](https://github.com/polcortadellas/AREA/pull/125) |
| [#104](https://github.com/polcortadellas/AREA/issues/104) | Email service | Achille | 28 Nov | 30 Nov | [#132](https://github.com/polcortadellas/AREA/pull/132) |
| [#105](https://github.com/polcortadellas/AREA/issues/105) | MVP demo workflow | Pol | 28 Nov | 1 Dec | [#135](https://github.com/polcortadellas/AREA/pull/135) |
| [#106](https://github.com/polcortadellas/AREA/issues/106) | Lockfiles and `npm ci` | Achille | 28 Nov | 29 Nov | [#120](https://github.com/polcortadellas/AREA/pull/120) |
| [#107](https://github.com/polcortadellas/AREA/issues/107) | Architecture v2 | Pol | 28 Nov | 28 Nov | [#114](https://github.com/polcortadellas/AREA/pull/114) |
| [#115](https://github.com/polcortadellas/AREA/issues/115) | Gitleaks in CI (split from F-09) | Pol | 28 Nov | 30 Nov | [#121](https://github.com/polcortadellas/AREA/pull/121) |
| [#117](https://github.com/polcortadellas/AREA/issues/117) | Password login on Android | Keigan | 28 Nov | 29 Nov | [#122](https://github.com/polcortadellas/AREA/pull/122) |
| [#118](https://github.com/polcortadellas/AREA/issues/118) | Workflow list on Android | Keigan | 28 Nov | 30 Nov | [#130](https://github.com/polcortadellas/AREA/pull/130) |
| [#127](https://github.com/polcortadellas/AREA/issues/127) | Nested conditions | Pol | 29 Nov | 30 Nov | [#128](https://github.com/polcortadellas/AREA/pull/128) |
| [#108](https://github.com/polcortadellas/AREA/issues/108) | GitHub: assigned, review requested, merged | Edu | 28 Nov | 10 Dec | [#152](https://github.com/polcortadellas/AREA/pull/152) |
| [#109](https://github.com/polcortadellas/AREA/issues/109) | GitHub: CI failed | Edu | 28 Nov | 12 Dec | [#157](https://github.com/polcortadellas/AREA/pull/157) |
| [#110](https://github.com/polcortadellas/AREA/issues/110) | GitHub: create issue (split from F-07a) | Edu | 28 Nov | 14 Dec | [#158](https://github.com/polcortadellas/AREA/pull/158) |
| [#111](https://github.com/polcortadellas/AREA/issues/111) | Team notifications in Discord | Edu | 28 Nov | 18 Dec | [#161](https://github.com/polcortadellas/AREA/pull/161) |
| [#112](https://github.com/polcortadellas/AREA/issues/112) | Daily timer and open issues summary | Pol | 28 Nov | 29 Dec | [#211](https://github.com/polcortadellas/AREA/pull/211) |
| [#113](https://github.com/polcortadellas/AREA/issues/113) | Limit on e-mail recipients | Achille | 28 Nov | 18 Dec | [#160](https://github.com/polcortadellas/AREA/pull/160) |
| [#145](https://github.com/polcortadellas/AREA/issues/145) | Visual redesign of both clients | Keigan | 4 Dec | 20 Dec | [#190](https://github.com/polcortadellas/AREA/pull/190) |
| [#154](https://github.com/polcortadellas/AREA/issues/154) | Fix: end time of retried steps | Pol | 10 Dec | 20 Dec | [#188](https://github.com/polcortadellas/AREA/pull/188) |
| [#168](https://github.com/polcortadellas/AREA/issues/168) | Images, releases and rollback (SYS-RELEASE, replaces F-11b) | Achille, Pol | 19 Dec | open | [#197](https://github.com/polcortadellas/AREA/pull/197) [#210](https://github.com/polcortadellas/AREA/pull/210) |
| [#169](https://github.com/polcortadellas/AREA/issues/169) | Google in `/healthz` | Pol | 19 Dec | 20 Dec | [#189](https://github.com/polcortadellas/AREA/pull/189) |
| [#170](https://github.com/polcortadellas/AREA/issues/170) | Registration on Android | Keigan | 19 Dec | 27 Dec | [#202](https://github.com/polcortadellas/AREA/pull/202) |
| [#171](https://github.com/polcortadellas/AREA/issues/171) | Dummy service hidden in production | Pol | 19 Dec | 25 Dec | [#195](https://github.com/polcortadellas/AREA/pull/195) |
| [#182](https://github.com/polcortadellas/AREA/issues/182) | Limits on login and registration (SEC-AUTH, extra) | Edu | 19 Dec | open | [#216](https://github.com/polcortadellas/AREA/pull/216) |
| [#184](https://github.com/polcortadellas/AREA/issues/184) | Discord: new message in a channel | Achille | 19 Dec | 23 Dec | [#192](https://github.com/polcortadellas/AREA/pull/192) |
| [#186](https://github.com/polcortadellas/AREA/issues/186) | Notion connector | Edu | 19 Dec | 27 Dec | [#203](https://github.com/polcortadellas/AREA/pull/203) |
| [#193](https://github.com/polcortadellas/AREA/issues/193) | Fix: `npm audit` on Android | Achille | 23 Dec | 23 Dec | [#194](https://github.com/polcortadellas/AREA/pull/194) |
| [#207](https://github.com/polcortadellas/AREA/issues/207) | Fix: failed runs page refresh | Pol | 28 Dec | 29 Dec | [#208](https://github.com/polcortadellas/AREA/pull/208) |
| [#212](https://github.com/polcortadellas/AREA/issues/212) | Fix: growing retry delays | Pol | 29 Dec | 29 Dec | [#213](https://github.com/polcortadellas/AREA/pull/213) |
| [#218](https://github.com/polcortadellas/AREA/issues/218) | Real SMTP provider for the system e-mail | Pol | 30 Dec | open | [#219](https://github.com/polcortadellas/AREA/pull/219) |
| [#220](https://github.com/polcortadellas/AREA/issues/220) | Fix: `npm audit` on web and Android | Pol | 31 Dec | 1 Jan | [#221](https://github.com/polcortadellas/AREA/pull/221) |

Also added on 19 December: one defense note per member (#173 to #176), the split of F-19 into five deliverables (#177 to #181), the demo rehearsal (#185) and the delivery close (#187). The MCP server ([#167](https://github.com/polcortadellas/AREA/issues/167)), an extra added on 18 December, was not built.

## 5. The new plan of 19 December

Several tasks of the final were late, so we planned the rest again:

- Every open issue was marked *Must* or *Extra*. Extras start only when their owner has finished the required work.
- 21 issues were created for work that was missing or too big.
- GitLab and SEC-GDPR were dropped.
- Nothing is merged unless it is finished and tested.

## 6. Work that changed hands

| Work | Planned | Actual | Reason |
|---|---|---|---|
| Gitleaks (#115) | Achille | Pol | Achille's weekend was full before the MVP |
| `HOWTOCONTRIBUTE.md` (F-16) | Edu | Pol | Moved forward from 21 December to the MVP |
| MVP rehearsal and plan update (M-24, M-25) | All | Pol | One owner for each task |
| Automatic deployment (F-11b, then #168) | Achille | Pol, Achille | Became SYS-RELEASE |
| Daily summary (#112) | Achille | Pol | Extra work: Achille still had required issues, Pol had time |

## 7. Final scope

**Services: 8, for 5 planned.** GitHub, Google, Spotify and Notion (OAuth2), Discord, OpenWeather, Timer and Email. They offer 14 Actions and 10 REActions, for 13 planned in total.

**Catalogue: the 9 features selected at the start, 15 points.** The selection was locked at the MVP and did not change.

| Feature | Points | Owner |
|---|---|---|
| ENG-ASYNC | 3 | Pol |
| ENG-RETRY | 2 | Pol |
| SYS-HEALTH | 1 | Pol |
| ENG-EXT | 2 | Edu |
| SEC-DEPS | 1 | Edu |
| ENG-ADR | 1 | Edu |
| SEC-CRYPTO | 2 | Achille |
| SYS-SECRETS | 1 | Achille |
| SYS-BACKUP | 2 | Keigan |

SYS-RELEASE was added on 19 December, after the lock. We present it as extra work, outside these 15 points. So is SEC-AUTH ([#182](https://github.com/polcortadellas/AREA/issues/182)). The evidence for each criterion is in the [traceability matrix](../docs/TRACEABILITY.md).
