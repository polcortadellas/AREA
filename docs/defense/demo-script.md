# Demo script: the live demos and their Plan B

The order, the accounts and the fallback of each demo. It is also the guide of the rehearsal ([#185](https://github.com/polcortadellas/AREA/issues/185)): each demo is done once, from a clean clone, **by the person who will show it**. Write the result in the table at the end, also when it fails. About one hour, plus the first build.

"Expected" is what two dry runs gave, on 27 and 28 December (`dev` at `eaa8c62`). All the commands and the restart, replay and restore of each Plan B were run. Demos 3 and 4 were also done with the web buttons. **Not tried:** GitHub, Google, Discord and the phone.

The numbers here are the ones of this guide. "DEMO 1" and "DEMO 2" on the slides are other things: see [What to record](#what-to-record-181--edu).

## Prepare (20 min before)

1. Stop the stack you already have. **Not** `down -v`, that deletes your data:
   ```bash
   cd <your AREA folder> && docker compose stop
   ```
2. Clean clone, with its own project name. Without that line it opens the database of your other stack with a new password, and nothing starts:
   ```bash
   git clone -b dev git@github.com:polcortadellas/AREA.git AREA-rehearsal && cd AREA-rehearsal
   make env && echo 'COMPOSE_PROJECT_NAME=area-rehearsal' >> .env
   ```
3. In `.env`, fill in `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Only demo 2 needs them. Each app needs its callback URL: `http://localhost:8080/services/github/callback` and `http://localhost:8080/services/google/callback`.
4. Use the same AREA account in every demo: `demo@example.com`, with a password you use nowhere else. The confirmation email arrives in Mailpit, so the address does not have to exist.

## 1. Clean clone starts (SYS-SECRETS) · Achille

**Needs:** access to the AREA repository, and the webhook URL of a Discord **test** channel. No GitHub or Google account.

```bash
docker compose up --build -d
make secrets
```

**Expected:** ready in about 8 min, with the APK. http://localhost:8081 and http://localhost:8081/AREA.apk open. Gitleaks says "no leaks found".

Then sign up as `demo@example.com`, confirm the account in Mailpit (http://localhost:8025), and save the workflow **Rehearsal**, which demos 3, 4 and 8 use:

- Trigger `timer.every_interval`, 1440 minutes.
- Reaction 1: `discord.send_message`, to a test channel. Reaction 2: `email.send`, to `demo@example.com`. AREA only sends to the address of the account.
- **Fixed texts only.** "Run now" sends no trigger data, so a `{{ trigger... }}` value makes the run FAILED, not DEAD.

**Plan B:** never build in front of the jury, do it before. If a port is in use, the other stack is still running: stop it. If a service does not start, `docker compose logs <service>`. If the build fails, start the images of the last good build with `docker compose up -d`, without `--build`, and run only `make secrets` live.

## 2. Four reactions (#64) · Edu

**Needs:**

- A GitHub account that can push to a test repository. Its CI must be able to fail on the branch in `DEMO_BRANCH`.
- A Google account in the "Test users" list of our Google app. Any other account cannot link.
- The webhook URL of the Discord test channel, and `jq` installed.

Link GitHub and Google in Services, then follow [Multi-step demo](../../README.md#multi-step-demo-follow-up-of-a-failed-ci-run). Use a test repository, not AREA: it opens a real issue.

```bash
AREA_EMAIL=... AREA_PASSWORD=... DEMO_REPO=owner/test DEMO_BRANCH=dev DEMO_WEBHOOK_URL=... scripts/demo-chain.sh
```

Wait 30 s **before** breaking CI: the first look only records where the repository stands.

**Expected:** two Discord messages, one issue, one file in Drive, and `other_branch` SKIPPED. Not tried in the dry run: there, four emails in a chain worked.

**Plan B:** no run 60 s after CI fails: play the recording, do not debug on stage. If the run is there but one step fails, stay live: open the run and show the error and the retry. If Google does not link, show the last good run in the history.

## 3. Stop the worker (ENG-ASYNC) · Pol

**Needs:** the workflow **Rehearsal** from demo 1, and Mailpit open. No external account except the Discord webhook it already has.

```bash
docker compose stop worker      # then press Run now three times
docker compose start worker
```

**Expected:** three runs PENDING, then the three SUCCEEDED about 1 s after the start, and three emails. Show Mailpit now: demo 4 empties it.

**Plan B:** runs still PENDING 10 s after the start: `docker compose restart worker`, then look at `docker compose logs worker`. Stuck for 60 s: play the recording.

## 4. Dead run and replay (ENG-RETRY) · Pol

**Needs:** the same workflow, with Discord **before** the email, and the Discord test channel open.

```bash
docker compose stop mailpit     # then press Run now once
docker compose start mailpit    # when the run is DEAD, then Failed runs, F5, Replay
```

**Refresh "Failed runs" with F5.** The page can show an old list for 30 s and say "No failed runs" when the run is already DEAD in the history.

**Expected:** DEAD after 5 attempts, in 15 to 34 s, usually about 25 s (part of each wait is random). Each wait is longer than the one before: 1–2, 2–4, 4–8 and 8–16 s. The replay ends in 1 s. **Discord has only one message**: the step that worked is not done again.

Mailpit keeps emails in memory. After the stop the old ones are gone, and that is not a bug.

**Plan B:** if the run is FAILED and not DEAD, the workflow uses trigger data: write fixed texts and press Run now again. If the replay fails, check that Mailpit is up and press Replay again. Stuck for 60 s: play the recording.

## 5. Health (SYS-HEALTH) · Pol

**Needs:** a terminal. No account and no data.

```bash
curl -s -w '\n%{http_code} %{time_total}s\n' localhost:8080/healthz    # repeat after each step
docker compose stop postgres
docker compose start postgres
```

**Expected:** 503 in a few milliseconds, with `"postgres":"down"` and `"scheduler":"skipped"`. It is 200 again about 15 s after the start.

If they ask for another one: Redis says `"timeout"`, in 0.8 s. A stopped worker is still "ok" for about 10 s, so wait before you run it.

**Plan B:** if PostgreSQL does not come back, `docker compose up -d --wait postgres`. If `/healthz` does not answer at all, the api is down: `docker compose up -d api`. There is no recording of this one, so show the "Expected" values above.

## 6. One changed byte (SEC-CRYPTO) · Achille

**Needs:** a terminal. The user `evidence@example.com` and its token are made up, and step 1 creates them. **Do not use a real linked account.**

Steps 1 to 5 of [Reproduction](../security/SEC-CRYPTO.md#reproduction) in SEC-CRYPTO. Then `make check-logs`.

**Expected:** `gho_` is found in step 2 and not in step 3. In step 4: "the value was altered or belongs to another row" and `unreadable=1`. `make` ends with **Error 1, and that is correct**. The logs hold no token.

**Plan B:** show "Observed evidence" in the same document. If you stop in the middle, do step 5 anyway: the broken token makes every later `make rotate-token-key` fail.

## 7. Add a node (ENG-EXT) · Edu, with a timer: under 5 min

**Needs:** Go installed and the modules downloaded. No account. Before the defense, keep the finished node in a **local** branch, not pushed.

[Add a REAction](../../HOWTOCONTRIBUTE.md#add-a-reaction), `dummy.uppercase`.

**Expected:** tests pass, `"dummy.uppercase"` is in `/about.json`, and Git shows only `uppercase.go` and `connectors.go`. Tests and rebuild took 9 to 20 s, with everything already downloaded. So run `cd server && go test ./...` once before the defense.

**Plan B:** after 4 min, or if it does not compile, `git switch -f <branch>` and show its two files with `git show --stat`. Without `-f`, Git refuses, because your half-done files are in the way. `-f` deletes them. Then rebuild: `DUMMY_SERVICE=true make up-back`.

## 8. Destroy and restore (SYS-BACKUP) · Keigan. ALWAYS LAST

**Needs:** the account and the workflow of demo 1, and a backup made after them. The restore replaces the whole database: the runs made after that backup are gone.

The backup must be **newer than the workflow**. Backups are every 15 min, and a restart does not make a new one. To get one now:

```bash
BACKUP_INTERVAL=10s docker compose up -d backup
sleep 20 && docker compose up -d backup     # back to 15 min
ls backups
```

```bash
docker compose exec postgres psql -U area -d area -c 'DROP TABLE workflows CASCADE'    # the web fails
./restore.sh backups/<newest file>
```

**Expected:** restored in about 13 s. It prints the users, linked services and workflows, and the workflow runs again.

**Plan B:** a damaged file is refused and the data stays as it was. Try the previous file **once**, then play the recording. If it says that the api does not answer, the data is already restored: `docker compose logs api`.

## After

```bash
docker compose down -v                               # in AREA-rehearsal: only its own data
cd <your AREA folder> && docker compose up --build -d
```

## Results

Copy this table into [#185](https://github.com/polcortadellas/AREA/issues/185).

A row that fails needs an issue or a merged fix. Commit tested: `git rev-parse --short HEAD`.

| Demo | Who | Date | Commit | Result | What failed | Issue or fix |
|---|---|---|---|---|---|---|
| 1. SYS-SECRETS, clean clone | Achille | | | | | |
| 2. Four reactions (#64) | Edu | | | | | |
| 3. ENG-ASYNC, stop the worker | Pol | | | | | |
| 4. ENG-RETRY, dead run and replay | Pol | | | | | |
| 5. SYS-HEALTH, stop PostgreSQL | Pol | | | | | |
| 6. SEC-CRYPTO, one changed byte | Achille | | | | | |
| 7. ENG-EXT, new node in (min:s) | Edu | | | | | |
| 8. SYS-BACKUP, destroy and restore | Keigan | | | | | |

## What to record (#181) · Edu

Two files, because the slides have two places. Record on this clean clone, after the rehearsal works.

| File | Slide | What, in this order |
|---|---|---|
| `demo1.mp4` | 6, DEMO 1 | 1. From an empty builder to Discord, email and the phone: [MVP demo](../../README.md#mvp-demo-a-bug-report-reaches-discord-and-e-mail). 2. The four reactions: demo 2 of this guide |
| `demo2.mp4` | 16, DEMO 2 | Demo 3, demo 4, and demo 8 **last** |

**Cut:**

- The 30 s after saving a workflow, and the wait until GitHub's event arrives (up to 30 s).
- The CI run of the test repository, until it fails.
- The wait between the five attempts. Keep the first one and DEAD.

Show a short text where you cut, such as "30 s later". Do not cut the replay or the restore (13 s): the speed is what we show.

**Never on screen:**

- **Webhook URLs.** The builder shows that field as normal text. Paste it before you record, and crop it every time the workflow is open.
- **Tokens and `.env`.** Run `scripts/demo-chain.sh` before you record: its command has a password and the webhook. Never open `.env` or Discord's webhook settings.
- **Personal emails.** They are in the account menu, in Mailpit, and on the GitHub and Google pages when you link. Use `demo@example.com`, link before you record, and hide the account picture in Drive and GitHub.
- **The staging address.** Record on `localhost`.

Watch each video once, only to look for these. Then put it in `public/videos` of the slides repository (under 100 MB) and write its path in its `team.ts`. A video with a secret must not be pushed: Git keeps it even after you delete it.
