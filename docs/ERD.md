# Database schema (ERD)

The final schema, checked by hand against the migrations in [`server/internal/db/migrations`](../server/internal/db/migrations) (000001 to 000008). The api applies them at start, and [`TestMigrateUpDownUp`](../server/internal/db/migrate_test.go) checks that every migration goes up, down and up again.

```mermaid
erDiagram
    users ||--o{ email_verifications : "confirms with"
    users ||--o{ user_services : "links"
    users ||--o{ workflows : "owns"
    workflows ||--o{ nodes : "has"
    workflows ||--o{ edges : "has"
    nodes ||--o{ edges : "from / to"
    workflows ||--o{ runs : "starts"
    runs ||--o{ run_steps : "records"
    nodes ||--o{ run_steps : "executed as"

    users {
        uuid id PK
        text email UK "lowercase"
        text password_hash "Argon2id, null for Google-only accounts"
        text google_sub UK "linked Google account"
        timestamptz email_verified_at
        timestamptz created_at
    }
    email_verifications {
        uuid id PK
        uuid user_id FK
        text token_hash UK "the link itself is never stored"
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }
    user_services {
        uuid id PK
        uuid user_id FK
        text service "UK with user_id"
        bytea access_token_enc "AES-256-GCM"
        bytea refresh_token_enc "AES-256-GCM, null if none"
        timestamptz expires_at "null if the token never expires"
        text scopes
        timestamptz created_at
        timestamptz updated_at
    }
    workflows {
        uuid id PK
        uuid user_id FK
        text name
        boolean enabled
        jsonb poll_cursor "written by the scheduler"
        timestamptz created_at
        timestamptz updated_at
    }
    nodes {
        uuid id PK
        uuid workflow_id FK
        text key "UK with workflow_id, used in references"
        text kind "trigger, reaction or condition"
        text type "e.g. github.new_issue"
        jsonb config
        timestamptz created_at
    }
    edges {
        uuid id PK
        uuid workflow_id FK
        uuid from_node_id FK "UK with to_node_id"
        uuid to_node_id FK
        text branch "true, false or null"
    }
    runs {
        uuid id PK
        uuid workflow_id FK
        text external_event_id "UK with workflow_id: event dedup"
        text status "PENDING RUNNING SUCCEEDED FAILED DEAD"
        jsonb trigger_payload
        text error
        timestamptz created_at
        timestamptz started_at
        timestamptz finished_at
        timestamptz retry_at "next attempt, 000007"
        timestamptz claimed_at "last claim, 000008"
    }
    run_steps {
        uuid id PK
        uuid run_id FK "UK with node_id: step dedup"
        uuid node_id FK
        text status "PENDING RUNNING SUCCEEDED FAILED SKIPPED"
        integer attempt
        text idempotency_key
        jsonb output
        text error
        timestamptz started_at
        timestamptz finished_at
        timestamptz next_retry_at "000007"
    }
```

## Rules the diagram cannot show

- Every foreign key is `ON DELETE CASCADE`. Deleting a user removes their links, workflows, runs and steps.
- `users` needs a password or a Google account: `CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL)`.
- `user_services` has one row per user and service, so linking again replaces the tokens.
- The claim of a run is not a key but a conditional update: `UPDATE runs SET status = 'RUNNING' ... WHERE status = 'PENDING'`.

## Indexes

| Index | Used by |
|---|---|
| `runs (status, created_at)` | The worker's recovery sweep of old `PENDING` and `RUNNING` runs |
| `runs (retry_at) WHERE retry_at IS NOT NULL` | The worker's retry tick |
| `workflows (user_id)`, `nodes (workflow_id)`, `edges (workflow_id)`, `email_verifications (user_id)` | Loading a user's workflows and a workflow's graph |

What each table is for, and why the unique keys matter, is in [ARCHITECTURE.md, section 6](ARCHITECTURE.md#6-persistence).
