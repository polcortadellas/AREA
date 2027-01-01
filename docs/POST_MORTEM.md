# Post-mortem

What succeeded, what failed, what changed and what we would do differently. The dates of every task are in the [final plan](../planning/final-plan.md).

## 1. Summary

AREA does what we planned: all 9 selected catalogue features (15 points) are built, with 8 services instead of 5. Most of it was late. The buffer week absorbed the delay of the MVP. For the final, we had to re-plan on 19 December.

| | MVP (25 tasks) | Final (25 tasks) |
|---|---|---|
| Finished | 25 | 21, plus 2 dropped and 2 still open on 1 January |
| Late | 24 of 25 | 16 of 21 |
| Median delay | 2 days | 5 days |

Dates compare the plan of 16 November with the day each issue was closed.

## 2. What succeeded

- **The MVP was shown on time.** On 1 December, a GitHub issue started a workflow with a condition, a Discord message and an e-mail.
- **The buffer week worked.** Tasks slipped by 2 days, and the week kept free before the defense absorbed it.
- **One API contract for two clients.** CI checks the server against `openapi.yaml` ([#126](https://github.com/polcortadellas/AREA/pull/126)), and both clients use the types generated from it.
- **Adding a service stays cheap.** The Google and Spotify connectors changed no file in the web or Android client ([#162](https://github.com/polcortadellas/AREA/pull/162), [#163](https://github.com/polcortadellas/AREA/pull/163)).
- **Small preparations paid off.** Tokens went through two functions from the start, so encryption only had to replace those two ([#159](https://github.com/polcortadellas/AREA/pull/159)).
- **Tests grew with the product.** From 1 to 29 December, web tests went from 102 to 368 and Android tests from 62 to 196.
- **A failed deployment repairs itself.** We released a version broken on purpose, and the previous one was back 12 seconds after the failure ([#197](https://github.com/polcortadellas/AREA/pull/197)).

## 3. What failed or was late, and why

### We stopped after the MVP defense

From 16 November to 1 December we merged 48 pull requests. From 2 to 9 December we merged 2.

**Why:** we had worked very intensely up to the defense, then took a few days off. The plan did not include them: the final track started on 2 December, the day after the defense. Work was also uneven. Keigan had finished the Android list early and had no task until 5 December, while Achille and Edu had tasks from 1 December but started on 9 and 10 December.

**Effect:** the first tasks of the final were about a week late (Google sign-in +6 days, token encryption +7), and the tasks that depended on them followed.

### Reviews became a queue

| Merged | Median time a pull request stayed open |
|---|---|
| 25 November to 1 December | 3 hours |
| 2 to 29 December | 32 hours |

**Why:** one person did most of the reviews. From 7 to 20 December, Pol was the first reviewer of all 15 pull requests opened by the other three members. Large pull requests also took longer: Google sign-in on Android added almost 1,500 lines and stayed open for 7 days ([#164](https://github.com/polcortadellas/AREA/pull/164)).

### Google sign-in was harder than estimated

We planned 7 days for the server, the web and Android. The three parts finished 6, 8 and 13 days late.

- The web part was written before the server part existed, against a mock, and had to be changed to the server's redirect flow ([#146](https://github.com/polcortadellas/AREA/pull/146)).
- Android needed its own route and a nonce issued by the server ([ADR 0008](adr/0008-google-sign-in.md)).

### The plan had gaps

The subject asks for the whole path on both clients, but no task covered these:

- Password login on Android, found on 28 November ([#117](https://github.com/polcortadellas/AREA/issues/117)).
- Registration on Android, found on 19 December ([#170](https://github.com/polcortadellas/AREA/issues/170)).

### We checked some criteria too late

ENG-RETRY asks for growing delays. Our tests passed, but on 29 December we found that only the maximum delay grew: in a simulation, 65 % of the failed steps had a wait shorter than the one before. It was fixed the same day ([#213](https://github.com/polcortadellas/AREA/pull/213)).

## 4. What changed, and the evidence that changed our mind

| We planned | We did | Evidence |
|---|---|---|
| Triggers by polling and webhooks | Polling only | Providers cannot reach a laptop, and Spotify, OpenWeather and Gmail search have no usable webhook ([ADR 0009](adr/0009-polling-triggers.md)) |
| Workflows as a general graph | A tree, with nested conditions | No requirement joins two branches. In the MVP demo, one condition after the trigger was not enough ([#128](https://github.com/polcortadellas/AREA/pull/128)) |
| Random retry delays (full jitter) | Half fixed, half random | The simulation above ([ADR 0006](adr/0006-retries.md)) |
| GitLab if Spotify was blocked | Notion | Spotify worked live, and the team really uses Notion ([#58](https://github.com/polcortadellas/AREA/issues/58)) |
| Automatic deployment only | Published images, releases and automatic rollback (SYS-RELEASE) | It covers the same need and can be undone ([#168](https://github.com/polcortadellas/AREA/issues/168)) |

**On 19 December we planned the rest again.** Every open issue became *Must* or *Extra*, the missing work got its own issues, and nothing could be merged unfinished. The target for required work was 24 December. The last required feature was merged on 27 December.

## 5. Lessons from failed experiments

- **MongoDB:** the prototype accepted a workflow owned by a user who does not exist, and refused transactions without a replica set. **Lesson:** test the guarantees you need, not only whether the tool works ([spike](../spikes/mongodb/SPIKE.md)).
- **SQLite:** a very small setup, but only one writer at a time, which blocks several server instances. **Lesson:** a prototype on one machine hides the problems of two ([spike](../spikes/sqlite_vue/spike-vue-sqlite.md)).
- **Our scoring tables:** Vue scored higher than React (60 against 52), and Go was 2 points below the best server option. We chose React and Go anyway. The front-end table had no criterion for the mobile client, which decided the choice. **Lesson:** choose the criteria from the whole product before scoring.

## 6. What we would do differently

As a team:

1. **Plan the pause.** A few days off after a defense are normal. They belong in the plan, with one ready task per person for the day we come back.
2. **Share the reviews.** Name a reviewer for each pull request, in turn, and answer within a day.
3. **Check the subject line by line at each milestone,** on both clients, and try every acceptance criterion as soon as its feature is merged.

Each of us:

| Member | One sentence | One word |
|---|---|---|
| Achille | I would restart right after the MVP: my first three final tasks finished 1, 6 and 7 days late. | Sooner |
| Edu | *to write* | |
| Keigan | *to write* | |
| Pol | I would aim higher in the MVP, to have a more developed product in the final. | Ambition |

## 7. What was left out or finished late

- **SEC-GDPR** ([#183](https://github.com/polcortadellas/AREA/issues/183)): dropped on 19 December to protect the required work.
- **MCP server** ([#167](https://github.com/polcortadellas/AREA/issues/167)): extra, not built.
- **SEC-AUTH** ([#182](https://github.com/polcortadellas/AREA/issues/182)): extra, limits on login and registration. Finished after 29 December, the last day we had set for it ([#216](https://github.com/polcortadellas/AREA/pull/216)).
- **Real SMTP provider** ([#218](https://github.com/polcortadellas/AREA/issues/218)): added on 30 December, the day of the feature freeze, because people who signed up on staging never received the confirmation e-mail ([#219](https://github.com/polcortadellas/AREA/pull/219)).
- **Known limits of what we built** are in each [decision record](adr/README.md) and [security note](security/).
