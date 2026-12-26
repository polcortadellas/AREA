# Edu: typed connector nodes and one registry

**In one sentence:** every Action and REAction is a Go type that implements the same small interface and is registered once at start-up. The engine, `/about.json`, save-time validation and both clients all read that one registry, so adding a service does not touch any of them.

- **Record:** [ADR 0004](../adr/0004-typed-nodes.md)
- **PRs:** [#74](https://github.com/polcortadellas/AREA/pull/74) interfaces and registry, [#82](https://github.com/polcortadellas/AREA/pull/82) `/about.json` from the registry. Connectors built on it: [#94](https://github.com/polcortadellas/AREA/pull/94) GitHub, [#162](https://github.com/polcortadellas/AREA/pull/162) Google, [#163](https://github.com/polcortadellas/AREA/pull/163) Spotify, [#165](https://github.com/polcortadellas/AREA/pull/165) OpenWeather, [#203](https://github.com/polcortadellas/AREA/pull/203) Notion
- **Code:** [`node/node.go`](../../server/internal/node/node.go), [`node/registry.go`](../../server/internal/node/registry.go), [`node/validate.go`](../../server/internal/node/validate.go), [`connectors/connectors.go`](../../server/internal/connectors/connectors.go), [`api/about.go`](../../server/internal/api/about.go)
- **Guide:** [`HOWTOCONTRIBUTE.md`](../../HOWTOCONTRIBUTE.md)

## 1. Need

ENG-EXT asks that a new service can be added without editing the engine, and that it shows up in `/about.json` without a second catalogue. We also had our own needs:

1. Four people write connectors in parallel. Each one must be able to work in their own folder without conflicts.
2. A workflow must be rejected when it is saved (HTTP 422), not when it runs at 3 a.m. That needs to know each node's parameters and outputs, including the `{{ node.key }}` references.
3. The web and mobile builders must draw the form of any node without code for each service.

## 2. Alternatives

| Option | For | Against |
|---|---|---|
| **Typed Go interfaces + registry** (chosen) | One source of truth. The compiler checks every connector. Validation is real code, so it can check anything | A connector is compiled in, so adding one needs a rebuild. Every node writes its schemas by hand |
| **Static JSON catalogue + Go code** | The catalogue is easy to read and edit | Two places per connector that can drift apart. A mismatch only shows at run time. JSON cannot say "city or coordinates, not both" |
| **Declarative JSON connectors** (HTTP calls described in JSON, loaded at run time) | New services without a rebuild, even uploaded by users | We would build a small language for HTTP, OAuth, paging and cursors. Every user URL is an SSRF risk. Out of scope in [`FEATURES.md`](../FEATURES.md) |

## 3. Decision

```
connectors.Register()  ──►  node.Registry  ──►  /about.json      (web and mobile draw forms from it)
  one line per node            │          ──►  validate.go      (422 when a workflow is saved)
                               │          ──►  scheduler        (Poll every 30 s)
                               └──────────►  engine           (Execute each step)
```

- **Two interfaces.** A `TriggerNode` has `Poll(config, cursor, creds) → events, next cursor`. A `ReactionNode` has `Execute(inputs, creds) → outputs`. Both have `InputSchema`, `OutputSchema` and `ValidateConfig`.
- **Connectors keep no state.** The cursor is a string the connector returns and the scheduler stores in `workflows.poll_cursor`, in the same transaction as the runs it creates. A connector restarted at any time continues where it was.
- **The engine owns everything shared:** tokens and their refresh (`Credentials`), retries (a connector only says if an error can be retried, with `node.HTTPError`), timeouts, run history and `{{ }}` resolution.
- **Validation runs twice:** at save time with references still unresolved, and in `Execute` with the real values. So a value that comes from `{{ trigger.x }}` is still checked.

## 4. Evidence

### Automated tests (in CI)

| Claim | Test |
|---|---|
| A node defined only in a test appears in `/about.json` with its inputs and outputs | [`TestAboutListsNewNode`](../../server/internal/api/about_test.go) |
| Every registered service and node has a description | [`TestEveryNodeIsDescribed`](../../server/internal/connectors/connectors_test.go) |
| A bad config or an unknown `{{ node.key }}` is rejected at save time | [`validate_test.go`](../../server/internal/node/validate_test.go) |
| 25 chained reactions are saved and run, each reading the previous output | [`TestLongChainOfReactions`](../../server/internal/api/chain_test.go) |
| Each connector against a fake API: success, empty answer, 401, 404, 429, 5xx | e.g. [`spotify_test.go`](../../server/internal/connectors/spotify/spotify_test.go), [`google_test.go`](../../server/internal/connectors/google/google_test.go) |

### Observed result: the last four connectors (Dec 2026)

Measured from the files each PR changed.

| Connector | Lines in its own package | Other files | Engine, API, scheduler, web or mobile |
|---|---|---|---|
| Google (#162) | 702 | registration, test list, OAuth provider, `.env.example`, docs | **0** |
| Spotify (#163) | 499 | the same, plus `compose.yaml` | **0** |
| OpenWeather (#165) | 721 | registration, test list, `.env.example`, `compose.yaml`, docs | **0** |
| Notion (#203) | 692 | registration, test list, OAuth provider, `.env.example`, `compose.yaml`, docs | **0** |

- Outside its package, each connector changed at most 10 lines of code: about 5 lines of registration, one OAuth provider entry, and the names in the test list.
- The Notion commit `c4821e5` touches only `connectors/notion/`, `connectors.go` and `connectors_test.go`.
- All four were tested live and appeared in `/about.json`, which both clients read, with no client change (each PR describes its live check).

## 5. Trade-offs

- **Polling only.** `HandleWebhook` is in the interface, but no connector uses it yet. A trigger waits up to 30 s, and OpenWeather limits itself to one check every 10 minutes to stay in the free plan.
- **Each connector writes its own cursor.** It is an opaque string, which keeps the engine simple, but each service has its own trap. Notion rounds `created_time` to the minute, so its cursor also keeps the page IDs of that minute. OpenWeather needs a margin so a temperature near the threshold does not fire again and again. These rules live in the connector and only its tests protect them.
- **Schemas say little.** A field is a string, number or boolean, required or not. Rules like "a city or coordinates, not both" are Go code in `ValidateConfig`, so the builder cannot show them before saving.
- **Credentials are only a user's OAuth token.** A server-wide key (OpenWeather) is read from the environment by the connector itself, and a Discord webhook goes in the node config.
- **Conditions are not nodes.** Their operators are fixed in `validate.go`, so a new operator changes the validator (found in practice, see ADR 0004).
- **Icons are not in the contract.** The clients fall back to a default icon and colour, so a new service works but looks plain until someone adds it to the client.
- **Rebuild to add a connector.** Accepted: we do not want to load third-party code at run time.

## 6. "What if you had chosen the rejected option?"

With **declarative JSON connectors**, a service would be a file like `{"url": "https://api.notion.com/v1/databases/{db}/query", "auth": "oauth2", ...}` read by one generic HTTP node.

- **Better:** a new service without a rebuild, and evaluators could add one in the defense by writing JSON.
- **Worse:** everything the connectors do today in Go would be features of our own language. Notion's minute rounding, OpenWeather's margin and rain spells, Gmail's MIME message and the GitHub loop check (`LoopChecker`) are each a few lines of Go. In JSON each would need a new keyword, or would not be possible. Every URL a user writes would need SSRF checks, which today only the Discord webhook needs.
- **The same:** the engine, retries, the outbox and `/about.json`. The registry would hold one generic node per file instead of one Go type per node.

With a **static JSON catalogue** next to the Go code, the product would look the same to users. But each connector would live in two places, and a renamed output would break saved workflows only at run time, which today the compiler and `validate.go` catch at save time.

**Would it have worked?** The static catalogue, yes, with more bugs between the two copies. Declarative connectors would have cost us the time we spent on the connectors themselves. For four people and about ten services, compiled Go connectors were the right size. If AREA had to accept services from users, I would keep the registry and add one declarative "HTTP request" node for simple cases, not replace the Go connectors.

## 7. Show it live (3 minutes)

Follow [`HOWTOCONTRIBUTE.md`](../../HOWTOCONTRIBUTE.md), section "Add a REAction":

1. Create `server/internal/connectors/dummy/uppercase.go` from the guide and add `r.RegisterReaction(dummy.Uppercase{})` in `RegisterDummy`.
2. `DUMMY_SERVICE=true make up-back`
3. `curl -s http://localhost:8080/about.json | grep -o '"dummy.uppercase"'` prints the new node.
4. Open the builder in the web client. The new REAction is in the list with its form, and saving it with an empty text is refused with 422.
5. `git diff --stat` shows two files: the new node and one line of registration.
