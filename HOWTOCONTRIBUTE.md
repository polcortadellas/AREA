# How to contribute: adding a service, an Action or a REAction

This guide adds a node to the server. A node is an Action (a trigger, which detects events) or a REAction (which does something). You write one Go file per node and add one line to `server/internal/connectors/connectors.go`. The engine, the API, `/about.json`, the web builder and the mobile client need no change. The design is in [`docs/adr/0004-typed-nodes.md`](docs/adr/0004-typed-nodes.md).

This diagram shows what you touch to add a node (solid boxes) and what picks it up without any change (dashed boxes).

```mermaid
flowchart TD
    subgraph touch["You touch"]
        file["connectors/service/node.go<br/>and its test"]
        reg["connectors.go: one line"]
        oauth["Only for a new OAuth2 service:<br/>providers.go, compose.yaml,<br/>.env.example,<br/>.env.prod.example"]
    end
    subgraph same["You do not touch"]
        registry["node.Registry"]
        run["scheduler, worker, engine"]
        about["api: /about.json and validation"]
        clients["Web builder and Android"]
    end
    file --> reg
    reg --> registry
    oauth -.->|"user's token"| run
    registry --> run
    registry --> about
    about --> clients
    classDef untouched stroke-dasharray: 5 5
    class registry,run,about,clients untouched
```

## How a node reaches the user

1. At start-up, `connectors.Register` adds every service and node to the registry (`server/internal/node/registry.go`). The registry checks names and schemas and panics on a mistake, so the server never starts with a broken catalogue.
2. `GET /about.json` lists the registry: each service with its actions, reactions, inputs and outputs.
3. The web builder reads `/about.json` and draws one form field per input, in the order of `InputSchema()`. Outputs are offered to later steps as `{{ step.key }}` references.
4. When a workflow is saved, `ValidateConfig` checks each node's parameters. When it runs, the scheduler calls `Poll` on the trigger and the workers call `Execute` on each reaction.

The node ID is `<service>.<name>`, for example `github.new_issue`. It is stored in the database (`nodes.type`), so **never rename a node that users may already have in a workflow**.

## Add a REAction

Example: `dummy.uppercase`, which returns its text in capital letters.

**1. Create `server/internal/connectors/dummy/uppercase.go`:**

```go
package dummy

import (
	"context"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

type Uppercase struct{}

func (Uppercase) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "uppercase",
		Description: "Returns the text in capital letters.",
	}
}

func (Uppercase) InputSchema() node.Schema {
	return node.Schema{
		{Key: "text", Type: node.TypeString, Required: true, Description: "Text to convert, e.g. {{ trigger.count }}."},
	}
}

func (Uppercase) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "text", Type: node.TypeString, Required: true, Description: "The text in capital letters."},
	}
}

func (u Uppercase) ValidateConfig(config node.Values) error {
	return u.InputSchema().Validate(config)
}

func (Uppercase) Execute(_ context.Context, inputs node.Values, _ node.Credentials) (node.Values, error) {
	text, _ := inputs["text"].(string)
	return node.Values{"text": strings.ToUpper(text)}, nil
}
```

**2. Register it** in `server/internal/connectors/connectors.go`, in `RegisterDummy` (a real service goes in `Register`):

```go
	r.RegisterReaction(dummy.Uppercase{})
```

**3. Check it:**

```bash
cd server && go test ./internal/connectors/... ./internal/api/   # registry and /about.json tests
cd .. && DUMMY_SERVICE=true make up-back                          # rebuild and restart; dummy is off by default
curl -s http://localhost:8080/about.json | grep -o '"dummy.uppercase"'
```

Open the web builder: "Returns the text in capital letters." is now offered as a reaction of the Dummy service, with one "text" field.

`git show --stat` should list only `uppercase.go` and `connectors.go`. If you had to change another file, something in this guide or in the code is wrong: open an issue.

**Optional, in a later commit: Spanish.** The new node works at once, but the clients show its English texts in both languages. To translate it, add an entry to `shared/src/i18n/locales/es/catalogue.json` under `nodes`, plus one under `fields` for a new input key. If the node returns a new error message, add it to `shared/src/serverMessagePatterns.ts` and to both `serverMessages.json` files. `go test -v -run Spanish ./internal/connectors/` lists what is not translated yet, and fails on a translation of something that does not exist.

## Add an Action (trigger)

A trigger implements `node.TriggerNode`: the same four methods as a REAction, plus `Poll` and `HandleWebhook`. Model: `server/internal/connectors/dummy/counter.go`.

```go
type NewThing struct {
	node.NoWebhook // triggers only poll for now (no public URL in development)
}

func (NewThing) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error)
```

Rules for `Poll`:

- `cursor` is what you returned last time, stored by the scheduler. It is `""` on the first poll. On the first poll, return no events and only the cursor, as `github.NewIssue` does, so that an existing backlog does not fire the workflow. (`dummy.Counter` fires on every poll on purpose: it is a test trigger.)
- Return events **oldest first**, and the next cursor.
- `Event.ID` must be the same every time the same event is seen (the provider's ID, not a timestamp). The scheduler uses it to skip duplicates (`UNIQUE (workflow_id, external_event_id)`).
- Every key in `Event.Outputs` must be declared in `OutputSchema()`.

Register it with `r.RegisterTrigger(...)`.

## Add a service

1. Create `server/internal/connectors/<service>/<service>.go` with the service. In this example, `weather` is a made-up service that does not exist in the code yet:

   ```go
   // Package weather ... (one line: what the service is and how it authenticates)
   package weather

   var Service = node.Service{
   	Name:        "weather",
   	Description: "Current weather from OpenWeather.",
   	OAuth2:      false,
   }
   ```

2. Add its nodes, one file each, as above.
3. Register the service **before** its nodes:

   ```go
   	r.RegisterService(weather.Service)
   	r.RegisterTrigger(weather.TempAbove{})
   ```

### If the service uses OAuth2

Set `OAuth2: true`. The web client then offers to link the account, and nodes receive the user's token in `creds.AccessToken`. You also need:

- a provider entry in `providerSpecs` (`server/internal/oauth/providers.go`) with its endpoint and scopes;
- `<NAME>_CLIENT_ID` and `<NAME>_CLIENT_SECRET` in `.env.example`, in `.env.prod.example` and in the shared `x-server` environment of `compose.yaml`, which the `api`, `scheduler` and `worker` roles all read, since any of them may refresh a token;
- the callback URL `<API_URL>/services/<service>/callback` registered in the provider's developer console.

A service without OAuth2 gets empty credentials. If it needs a secret per user (like a Discord webhook URL), take it as an input and never put it in an error message or a log.

## Rules

| Rule | Why |
|---|---|
| Names and keys match `^[a-z][a-z0-9_]*$` | They become `service.name` IDs and `{{ step.key }}` references |
| Field types are `node.TypeString`, `TypeNumber` or `TypeBoolean` | JSON numbers arrive as `float64` |
| Every node and service has a `Description` | The builder shows it, and `TestEveryNodeIsDescribed` fails otherwise |
| `ValidateConfig` returns an error wrapping `node.ErrInvalidConfig` | The API answers 422 with the message, at save time |
| A `{{ ... }}` value is not checked in `ValidateConfig` | It is resolved only at run time. Check it again in `Execute`, as `github.CreateComment` does with `repo` |
| External calls use `ctx` and a timeout (10 s in the existing connectors), and a `Transport http.RoundTripper` field | `ctx` stops the call when the run is cancelled. Tests point `Transport` at a local server instead of the real API |
| Anything the user types that ends up in a URL is checked against a strict pattern | A workflow must not make the server call another host (see `checkRepo`, `checkWebhookURL`) |
| Errors never contain tokens or webhook URLs | Errors are stored in `run_steps` and shown in the run history |

## Tests

Put them next to the node (`<service>/<service>_test.go`). At least:

- `ValidateConfig` rejects a missing required input and accepts a `{{ ... }}` reference;
- `Execute` (or `Poll`) returns the declared outputs, with a fake server through `Transport` if it calls an API;
- one failure case: the provider answers an error, or the token is missing.

`dummy/dummy_test.go` and `github/github_test.go` are examples. You do not need to edit `connectors_test.go`: it already checks that every registered node has a description.

```bash
cd server && go test ./...   # tests that need Postgres are skipped without DATABASE_URL
make lint-server
```

## Pull request checklist

- [ ] One file per node, plus the registration line(s) in `connectors.go`.
- [ ] No change to the engine, scheduler, worker, API handlers or clients.
- [ ] The node appears in `/about.json` and in the web builder.
- [ ] Tests for validation, success and one failure.
- [ ] A new OAuth2 service: `providers.go`, `.env.example`, `.env.prod.example`, `compose.yaml`.
- [ ] `make lint` passes.
