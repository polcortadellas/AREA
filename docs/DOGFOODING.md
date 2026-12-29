# Dogfooding: team notifications in Discord

We use AREA ourselves to post the activity of our repository in the `#area-avisos` channel of the team's Discord server. This is the real use we show at the defense (F-20, #111).

## The workflows

| Workflow | Trigger | Message |
|---|---|---|
| Avisos: PR opened | `github.new_pr` | 🔀 **author** opened PR #n: title (`head` → `base`) + link |
| Avisos: review requested | `github.review_requested` | 👀 **reviewer**, your review is requested on #n: title + link |
| Avisos: CI failed | `github.ci_failed` | ❌ **workflow** failed on `branch` (pushed by actor) + link |
| Avisos: open issues, every day | `timer.every_day`, 09:00 Europe/Paris | The list from `github.open_issues_summary`: how many, and one line per issue with title and link |

The first three say who, what, and give the link. All four read `polcortadellas/AREA`.

## Setting them up

1. In Discord, create a webhook in `#area-avisos` (Edit channel > Integrations > Webhooks) and put it in `.env` as `DISCORD_AVISOS_WEBHOOK_URL`. Never commit it or show it in a screenshot.
2. Log in to AREA with the account that will own the workflows and link GitHub on the Services page. The account needs access to the repository.
3. Run the script against the server:

   ```bash
   AREA_URL=https://<server> AREA_EMAIL=<email> AREA_PASSWORD=<password> scripts/dogfood.sh
   ```

   It skips workflows that already exist, so running it twice is safe.

## Evidence for the defense

They must run for at least one week on the team's deployment (#61) before the defense. Collect:

- screenshots of `#area-avisos` (crop the channel settings so the webhook never shows);
- screenshots of the run history of the three workflows;
- the number of runs per workflow, and every failed run with its cause.

These go into the final documentation (#66).
