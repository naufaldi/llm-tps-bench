# llm-tps — Design

> Companion to `plan.md`. This document specifies the interfaces, data structures, mechanics, error handling, and testing approach. The implementation plan (step-by-step) is created by the `writing-plans` skill after this design is approved.

## 1. CLI surface

Binary: `llm-tps` (Bun, ESM, TypeScript strict). Subcommands: `bench`, `history`.

### `llm-tps bench`

Runs the benchmark suite.

| Flag               | Default        | Description                                                |
|--------------------|----------------|------------------------------------------------------------|
| `--provider <id>`  | all configured | One of `minimax`, `codex`, or `all`                        |
| `--workload <ids>` | all            | Comma-separated. One of `short`, `long`, `code`            |
| `--runs <N>`       | 3              | Number of *measured* runs. Plus 1 warmup is added.         |
| `--model <name>`   | provider default | Override default model per provider                      |
| `--output <fmt>`   | `table`        | One of `table`, `json`, `csv`, `markdown`                  |
| `--out <file>`     | stdout         | File path for json/csv/markdown (ignored for `table`)      |
| `--no-warmup`      | warmup on      | Skip the warmup call                                       |
| `--verbose`        | off            | Print per-run details, not just the aggregate              |

**Exit codes**:
- `0` — all measured runs succeeded
- `2` — partial failure (some runs failed, some succeeded)
- `3` — auth missing or expired (per provider; combined with `2` if some providers are fine)
- `4` — network/unknown error

### `llm-tps history`

Reads `~/.llm-tps-bench/history.jsonl`.

| Flag                 | Default | Description                                  |
|----------------------|---------|----------------------------------------------|
| `--last <N>`         | 20      | Show last N runs                             |
| `--provider <id>`    | all     | Filter by provider                           |
| `--since <duration>` | none    | e.g. `7d`, `24h`, `30m` (Go-style duration)  |
| `--trend`            | off     | Group by (provider, workload) per day, median |
| `--output <fmt>`     | `table` | Same as `bench`                              |

## 2. Data structures

```typescript
// src/providers/types.ts

export type ProviderId = 'minimax' | 'codex';

export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: { outputTokens: number; inputTokens?: number } }
  | { type: 'error'; message: string; code?: string };

export interface ProviderRequest {
  model: string;
  system?: string;
  user: string;
  maxOutputTokens: number;
}

export interface AuthSession {
  accessToken: string;
  expiresAt?: number;          // epoch ms; undefined = no expiry known
  refreshToken?: string;
  region?: string;             // 'global' | 'cn' for minimax, undefined for codex
  raw: unknown;                // original payload, used for atomic write-back
}

export interface Provider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly availableModels: readonly string[];
  loadAuth(): Promise<AuthSession>;
  refreshAuth(session: AuthSession): Promise<AuthSession>;
  send(
    request: ProviderRequest,
    auth: AuthSession,
    signal?: AbortSignal,
  ): AsyncIterable<SseEvent>;
}

// src/runner/types.ts

export interface BenchResult {
  provider: ProviderId;
  model: string;
  workload: 'short' | 'long' | 'code';
  run: number;            // 1-based; warmup is run=0
  warmup: boolean;
  ttftMs: number;
  tps: number;            // 0 if error
  totalTokens: number;    // from usage.output_tokens
  totalTimeMs: number;
  error?: string;
}

export interface BenchAggregate {
  provider: ProviderId;
  model: string;
  workload: 'short' | 'long' | 'code';
  runs: number;           // count of measured (non-warmup) runs
  medianTps: number;
  meanTps: number;
  stdevTps: number;
  medianTtftMs: number;
  meanTtftMs: number;
  totalTokens: number;
  totalTimeMs: number;
  error?: string;
}

// src/workloads/types.ts

export interface Workload {
  readonly id: 'short' | 'long' | 'code';
  readonly description: string;
  readonly maxOutputTokens: number;
  buildMessages(): { system?: string; user: string };
}

// src/history/types.ts

export interface HistoryEntry {
  ts: string;             // ISO 8601 UTC
  provider: ProviderId;
  model: string;
  workload: 'short' | 'long' | 'code';
  run: number;
  warmup: boolean;
  ttftMs: number;
  tps: number;
  totalTokens: number;
  totalTimeMs: number;
  region?: string;
}
```

## 3. Provider adapters

### minimax (`src/providers/minimax.ts`)

**Auth source**: `~/.mmx/config.json`. Two auth shapes supported:

OAuth (preferred for Token Plan):
```json
{
  "region": "global",
  "auth": {
    "type": "oauth",
    "accessToken": "eyJ...",
    "refreshToken": "rt_...",
    "expiresAt": 1717400000000
  }
}
```

API key (fallback — for users with a MiniMax Token Plan key):
```json
{ "region": "global", "auth": { "type": "apikey", "apiKey": "eyJ..." } }
```

If `type === "oauth"` and `expiresAt - 60_000 < Date.now()`, call the mmx OAuth refresh endpoint (port the logic from `mmx-cli/src/auth/oauth.ts`), then write back the file atomically (tmp + rename, mode `0o600`).

**Endpoint**:
```
POST {regionBase}/v1/text/chatcompletion_v2
```

`regionBase` is `api.minimax.io` (global) or `api.minimaxi.com` (cn).

**Request body**:
```json
{
  "model": "MiniMax-M3",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user",   "content": "..." }
  ],
  "max_tokens": 1500,
  "stream": true
}
```

**Headers**: `Authorization: Bearer <token>`, `Content-Type: application/json`.

**SSE format**: `data: {...JSON...}` lines, ending in `data: [DONE]`. Capture `usage.output_tokens` from the last non-`[DONE]` event. If `output_tokens` is missing on a chunk but `total_tokens` and `prompt_tokens` are present, fall back to `total_tokens - prompt_tokens`.

### Codex (`src/providers/codex.ts`)

**Auth source**: `~/.codex/auth.json`. Schema (Codex CLI):

```json
{
  "OPENAI_API_KEY": null,
  "tokens": {
    "id_token": "eyJ...",
    "access_token": "eyJ...",
    "refresh_token": "rt_...",
    "account_id": "acc_...",
    "expires_at": 1717400000
  },
  "last_refresh": "2026-05-30T..."
}
```

If `tokens.access_token` is present, use it. If `expires_at` (epoch **seconds**) is past 60s grace, refresh via `https://auth.openai.com/oauth/token` (port logic from Codex CLI — Rust source, but the OAuth flow is well-known and documented).

If `OPENAI_API_KEY` is set and `tokens` is null, this is a raw-API-key install — **out of scope for v1**; print a friendly error pointing the user at the subscription auth flow.

**Endpoint**:
```
POST https://chatgpt.com/backend-api/codex/responses
```

**Request body** (Responses API shape — exact field naming to be confirmed during Phase 3 by reading Codex CLI source):
```json
{
  "model": "gpt-5-codex",
  "input": "...",
  "stream": true
}
```

When the workload has a system message, prepend it to `input` (e.g., `instructions` field if supported, else inline `<system>\n...\n\n` prefix). Field to be pinned during Phase 3.

**Headers**:
```
Authorization: Bearer <access_token>
ChatGPT-Account-Id: <account_id>
OpenAI-Organization: <org from token JWT or omit>
OpenAI-Project: <project from token JWT or omit>
User-Agent: codex_cli_rs/<version>
Content-Type: application/json
```

**SSE format**: Responses API SSE — `event: response.created`, `event: response.output_text.delta`, `event: response.completed` (the last one carries `response.usage.output_tokens`). Parse `event:` lines to recognize deltas and the final event.

## 4. Runner mechanics

`runner/run.ts` — `runOne(provider, workload, model, runs, { warmup })`:

1. `auth = await provider.loadAuth()` (refresh internally if expired)
2. If `warmup` is true, do 1 warmup call (run=0, `warmup: true`); discard result unless it errors (then abort with that error)
3. For `i = 1..runs`:
   - `t0 = perf_counter()`
   - For each `SseEvent` from `provider.send(...)`:
     - On first `delta`: `ttft = (perf_counter() - t0) * 1000`
     - On `done`: capture `usage.outputTokens`
   - `totalTime = (perf_counter() - t0) * 1000`
   - `tps = outputTokens / ((totalTime - ttft) / 1000)` (0 if ttft >= totalTime)
   - Append `BenchResult { run: i, warmup: false, ... }`
4. If any run errors, capture error in the result and continue (next runs may succeed)
5. Return `BenchResult[]`

`runner/aggregate.ts` — `aggregate(results)`:

- Filter out `warmup: true` and rows with `error`
- Sort by `tps`, take middle value → `medianTps`
- `meanTps = sum / n`, `stdevTps = sqrt(variance)`
- Same for `ttftMs`
- Return `BenchAggregate`

`runner/index.ts` — `runSuite(providers, workloads, options)`:

- For each provider × workload, call `runOne`
- Append successful measured runs to history
- Print per-(provider, workload) `BenchAggregate` to the chosen output format
- Aggregate-level errors are surfaced but don't block other (provider, workload) cells

## 5. Output formatters

All formatters consume `BenchAggregate[]` (and `BenchResult[]` when `--verbose`).

### `output/table.ts`

Native console + ANSI escapes for highlighting the highest median TPS per workload. Layout:

```
LLM TPS Benchmark
Runs: 3 measured (1 warmup) per workload

┌───────────┬──────────────┬──────────┬────────────┬───────────────┬───────────┬─────────────┐
│ Provider  │ Model        │ Workload │ Median TPS │ Mean (σ)      │ TTFT (ms) │ Total t (s) │
├───────────┼──────────────┼──────────┼────────────┼───────────────┼───────────┼─────────────┤
│ minimax   │ MiniMax-M3   │ short    │ 142.3      │ 138.1 (4.2)   │ 310       │ 1.6         │
│ minimax   │ MiniMax-M3   │ long     │ 138.7      │ 135.4 (3.1)   │ 340       │ 11.2        │
│ codex     │ gpt-5-codex  │ long     │  98.1      │  96.0 (2.7)   │ 520       │ 15.8        │
└───────────┴──────────────┴──────────┴────────────┴───────────────┴───────────┴─────────────┘
```

### `output/json.ts`

```json
[
  {
    "provider": "minimax",
    "model": "MiniMax-M3",
    "workload": "short",
    "runs": 3,
    "medianTps": 142.3,
    "meanTps": 138.1,
    "stdevTps": 4.2,
    "medianTtftMs": 310,
    "meanTtftMs": 305,
    "totalTokens": 1200,
    "totalTimeMs": 1600
  }
]
```

### `output/csv.ts`

```csv
provider,model,workload,runs,medianTps,meanTps,stdevTps,medianTtftMs,meanTtftMs,totalTokens,totalTimeMs
minimax,MiniMax-M3,short,3,142.3,138.1,4.2,310,305,1200,1600
```

### `output/markdown.ts`

Pipe table identical to the table formatter, without ANSI codes.

## 6. History store

`history/store.ts`:
- Path: `~/.llm-tps-bench/history.jsonl`
- `appendEntry(entry)`: `fs.appendFile` to the JSONL (POSIX-atomic for small writes — safe for our ~200-byte lines)
- `readEntries(filter)`: stream-parse lines, apply filter, return entries
- File created with mode `0o600` (private)
- The store does **not** trim old entries (disk usage negligible: ~660 KB/year at 9 runs/day)

The token file write-back uses `tmp + rename` for atomicity. The history JSONL uses `fs.appendFile` (different mechanism, different file — no conflict).

## 7. Error handling

```typescript
// src/errors/base.ts
export class TpsError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
  }
}

// src/errors/auth.ts
export class AuthMissingError extends TpsError {}   // ~/.mmx/config.json or ~/.codex/auth.json not found
export class AuthExpiredError extends TpsError {}   // refresh failed
export class AuthScopeError extends TpsError {}     // only raw API key present; not subscription

// src/errors/provider.ts
export class RateLimitError extends TpsError {}     // 429
export class NetworkError extends TpsError {}
export class ProviderHttpError extends TpsError {}   // non-2xx other than 429
```

`errors/handler.ts` — `formatError(err): { exitCode: number; message: string }`:
- `AuthMissingError` / `AuthExpiredError` → exit 3, hint at `mmx auth login` / `codex login`
- `AuthScopeError` → exit 3, hint that this tool only supports subscription auth
- `RateLimitError` → exit 2, suggest waiting and retrying
- All others → exit 4, print stack only with `--verbose`

## 8. Testing

`bun test` with:

- **Fixtures** (`fixtures/`):
  - `sse-minimax.txt` — captured real SSE response (~1500 tokens)
  - `sse-codex.txt` — captured real SSE response
  - `auth-mmx.json` — redacted `~/.mmx/config.json`
  - `auth-codex.json` — redacted `~/.codex/auth.json`

- **Unit tests** (in `test/`):
  - `runner/stream.test.ts` — parse both fixture SSEs, verify typed events
  - `runner/aggregate.test.ts` — median/mean/stdev, error filtering, warmup exclusion
  - `auth/mmx.test.ts`, `auth/codex.test.ts` — load + expiry detection + atomic write
  - `providers/minimax.test.ts` — mocked `fetch` returns fixture, verify request shape + SSE parse
  - `providers/codex.test.ts` — same
  - `output/{table,json,csv,markdown}.test.ts` — golden output tests
  - `history/store.test.ts` — append/read/filter

- **Manual checkpoints** (Phase 3 end, Phase 6): live test on real subscriptions to confirm the captured SSE fixtures match real responses

## 9. Out of scope (deferred)

- Local tokenizers
- Live TUI dashboard
- Custom user prompts / `--prompt-file`
- Anthropic, OpenAI direct, minimax MiniMax API (raw key) — out of scope by design
- Cursor
- Concurrency / burst load
- Cloud-region override flags (use config's region only in v1)
- Web dashboard
- Auto-update of mmx-cli / Codex CLI

## 10. Open items to resolve during implementation

These are *not* spec ambiguity — they are details to be confirmed by reading the actual CLI source files in Phase 3:

1. **Codex Responses API exact field shape** — confirm whether `instructions` is a separate field, or how to embed a system message in `input`.
2. **minimax streaming `usage` event** — confirm whether `output_tokens` appears in the final SSE chunk, or if we need a separate non-streaming follow-up call (we don't want that). If `output_tokens` is missing, fall back to `total_tokens - prompt_tokens`.
3. **minimax `region` field name in `~/.mmx/config.json`** — confirm exact casing (`region` vs `Region` vs `regionCode`).
4. **Codex `last_refresh` format** — ISO string or epoch? Affects the "do we need to refresh" heuristic.

These are written down here so they show up in the implementation plan, not as gaps in the spec.
