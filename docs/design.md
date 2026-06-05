# llm-tps — Design

> Companion to `plan.md`. Interfaces, data structures, mechanics, error handling, and testing.

## 1. CLI surface

Binary: `llm-tps` (Bun, ESM, TypeScript strict). Subcommands: `bench`, `history`, `providers`.

### `llm-tps bench`

| Flag | Default | Description |
|------|---------|-------------|
| `--provider <ids>` | all available | Comma-separated preset IDs or `all` |
| `--model <name>` | provider default | Override model |
| `--max-tokens <list>` | `200,500,1000` | Token limit sweep — one table row per value |
| `--workload <id>` | `long` | `short`, `long`, or `code` (prompt only) |
| `--runs <N>` | `3` | Measured runs; plus 1 warmup unless `--no-warmup` |
| `--adapter <kind>` | all | Filter providers by adapter kind |
| `--output <fmt>` | `table` | `table`, `json`, `csv`, `markdown` |
| `--out <file>` | stdout | Output file for non-table formats |
| `--no-warmup` | warmup on | Skip warmup |
| `--verbose` | off | Per-run detail |

**Exit codes:** `0` success · `2` partial failure · `3` auth missing/expired · `4` network/unknown

### `llm-tps providers`

Lists configured providers with adapter kind, model default, and availability (key/binary/auth present).

`llm-tps providers doctor` — validates config mappings and spawn commands without running a full bench.

### `llm-tps history`

Reads `~/.llm-tps-bench/history.jsonl`. Filters: `--last`, `--provider`, `--since`, `--trend`.

## 2. Data structures

```typescript
// src/config/types.ts

export type AdapterKind =
  | 'api-openai-compat' | 'api-anthropic'
  | 'subscription-oauth' | 'acp' | 'cursor-sdk'
  | 'stdio-ndjson' | 'json-rpc-stdio' | 'http-sse'
  | 'wrapper-script' | 'plugin';

export type ProviderId = string;

export type TokenSource = 'provider' | 'channel' | 'think-tags' | 'estimated' | 'single';

// src/providers/types.ts

export type StreamChannel = 'think' | 'final';

export type SseEvent =
  | { type: 'delta'; text: string; channel?: StreamChannel }
  | { type: 'done'; usage: {
      outputTokens: number;
      inputTokens?: number;
      finalTokens?: number;
      thinkTokens?: number;
    }}
  | { type: 'error'; message: string; code?: string };

export interface Provider {
  readonly id: ProviderId;
  readonly adapter: AdapterKind;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly availableModels: readonly string[];
  available(): Promise<boolean>;
  loadAuth(): Promise<AuthContext>;
  refreshAuth?(session: AuthSession): Promise<AuthSession>;
  send(request: ProviderRequest, auth: AuthContext, signal?: AbortSignal): AsyncIterable<SseEvent>;
}

export type AuthContext =
  | { kind: 'api'; apiKey: string; baseUrl?: string }
  | { kind: 'subscription'; session: AuthSession }
  | { kind: 'acp'; command: string[]; env?: Record<string, string> }
  | { kind: 'cursor-sdk'; apiKey: string; model: string; runtime: 'local' }
  | { kind: 'generic'; config: GenericAdapterConfig }
  | { kind: 'wrapper'; command: string[] }
  | { kind: 'plugin'; modulePath: string };

// src/runner/types.ts

export interface BenchResult {
  provider: ProviderId;
  model: string;
  workload: WorkloadId;
  maxTokens: number;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tpsFinal: number;
  tpsTotal: number;
  finalTokens: number;
  thinkTokens: number;
  totalTimeMs: number;
  tokenSource: TokenSource;
  error?: string;
}

export interface BenchAggregate {
  provider: ProviderId;
  model: string;
  workload: WorkloadId;
  maxTokens: number;
  runs: number;
  medianTpsFinal: number;
  medianTpsTotal: number;
  medianTtftMs: number;
  medianFinalTokens: number;
  medianThinkTokens: number;
  medianTotalTimeMs: number;
  tokenSource: TokenSource;
  error?: string;
}

// src/history/types.ts

export interface HistoryEntry {
  ts: string;
  provider: ProviderId;
  adapter: AdapterKind;
  model: string;
  workload: WorkloadId;
  maxTokens: number;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tpsFinal: number;
  tpsTotal: number;
  finalTokens: number;
  thinkTokens: number;
  totalTimeMs: number;
  tokenSource: TokenSource;
  region?: string;
}
```

## 3. Metrics computation

`src/metrics/compute.ts` — called at end of each `runSingle`:

```typescript
function computeMetrics(input: {
  ttftMs: number;
  totalTimeMs: number;
  doneUsage?: SseEvent & { type: 'done' };
  thinkText: string;
  finalText: string;
  channelThinkChars: number;
  channelFinalChars: number;
}): { tpsFinal, tpsTotal, finalTokens, thinkTokens, tokenSource }
```

Priority:
1. `done.usage.finalTokens` + `done.usage.thinkTokens` → `tokenSource: 'provider'`
2. Channel-tagged deltas summed by chars/4 → `tokenSource: 'channel'`
3. `think-parser.ts` splits accumulated text on `` / `` → `tokenSource: 'think-tags'`
4. `outputTokens` only, no think detected → `tokenSource: 'single'`, `thinkTokens = 0`

`TPS_final = finalTokens / ((totalTimeMs - ttftMs) / 1000)`

`TPS_total = (finalTokens + thinkTokens) / ((totalTimeMs - ttftMs) / 1000)`

### Think tag parser (`src/metrics/think-parser.ts`)

Streaming-safe state machine:
- Tracks `inThink` boolean across delta chunks
- Splits text on `` (case-insensitive, MiniMax M3 style)
- Returns `{ thinkText, finalText }` accumulated strings
- Token estimate: `Math.max(1, Math.round(text.length / 4))` per segment when provider usage unavailable

## 4. Runner mechanics

### Suite loop (`src/runner/suite.ts`)

For each provider × maxToken in sweep:
1. `runOne(provider, workload, model, { runs, warmup, maxTokens })`
2. `aggregate(results)` → one `BenchAggregate` per row

Default sweep: `[200, 500, 1000]`. Single workload default: `long`.

### `runSingle`

1. Build `ProviderRequest` with `maxOutputTokens: maxTokens` (from sweep, not workload default)
2. Stream events; TTFT on first `delta`
3. Accumulate channel-tagged text + feed think-parser
4. On `done`, call `computeMetrics`
5. Append `HistoryEntry` (non-warmup, no error)

## 5. Default table formatter (`src/output/table.ts`)

North-star layout:

```
Model        max   TPS_final  TPS_total  TTFT    FinalTok  ThinkTok  Total
```

- Omit `Provider` column when `aggregates` share one `provider`
- Include `Provider` when multiple providers present
- TTFT and Total formatted as seconds with 2 decimal places
- Footer legend always appended

## 6. Provider adapters

### Built-in presets (`src/config/presets.ts`)

| ID | Adapter | Notes |
|----|---------|-------|
| `minimax-plan` | `subscription-oauth` | `src/providers/minimax.ts` |
| `codex-pro` | `subscription-oauth` | `src/providers/codex.ts` |
| `openai` | `api-openai-compat` | `OPENAI_API_KEY` |
| `anthropic` | `api-anthropic` | `ANTHROPIC_API_KEY` |
| `minimax-api` | `api-openai-compat` | `MINIMAX_API_KEY`, base `api.minimaxi.chat` |
| `cursor` | `cursor-sdk` | `CURSOR_API_KEY`, local runtime |

Legacy aliases: `minimax` → `minimax-plan`, `codex` → `codex-pro`.

### subscription-oauth — minimax-plan

Auth: `~/.mmx/config.json`. Endpoint: `POST {regionBase}/v1/text/chatcompletion_v2`.

Think split: parse `` from streamed `delta.content` when usage lacks split fields.

### subscription-oauth — codex-pro

Auth: `~/.codex/auth.json`. Endpoint: `POST chatgpt.com/backend-api/codex/responses`.

Typically no think tags; `tokenSource: 'single'`.

### api-openai-compat

`POST {baseUrl}/chat/completions` with `stream: true`. Usage from final chunk `completion_tokens`.

OpenAI o-series: read `usage.completion_tokens_details.reasoning_tokens` when present.

### api-anthropic

`POST /v1/messages` with `stream: true`. Deltas tagged via event type. Usage in `message_delta`.

### acp

`@agentclientprotocol/sdk` client. Spawn `command`, `session/new`, `session/prompt`. Map `thought_message_chunk` → `channel: 'think'`, `agent_message_chunk` → `channel: 'final'`.

### cursor-sdk

`@cursor/sdk` `Agent.create` + `run.stream()`. Map `thinking` blocks → think, `text` blocks → final. Local runtime only for bench.

### Generic adapters (`src/providers/generic.ts`)

Config-driven NDJSON / JSON-RPC / HTTP-SSE with JSON path mappings for delta, done, error.

### wrapper-script / plugin

Wrapper: spawn command, write prompt JSON stdin, read NDJSON `SseEvent` lines stdout.

Plugin: dynamic `import()` of user module exporting `Provider`.

## 7. Config loader (`src/config/load.ts`)

1. Load built-in presets
2. Merge `~/.llm-tps-bench/config.yaml` overrides
3. Skip providers where `available()` is false (missing env key, binary, auth file)
4. Return `Provider[]` for registry

## 8. Error handling

Unchanged hierarchy: `TpsError` → `AuthMissingError`, `AuthExpiredError`, `AuthScopeError`, `RateLimitError`, `NetworkError`, `ProviderHttpError`.

Subscription hints: `mmx auth login`, `codex login`. API hints: set `OPENAI_API_KEY`, etc.

## 9. Testing

| Area | Fixtures / approach |
|------|---------------------|
| Think parser | `test/metrics/think-parser.test.ts` — partial tags, multi-chunk |
| Compute metrics | `test/metrics/compute.test.ts` — priority chain |
| North-star table | `test/output/table.test.ts` — column layout, legend, multi-provider |
| Suite sweep | `test/integration/suite.test.ts` — one row per max_tokens |
| SSE streams | `fixtures/sse-minimax.txt`, `fixtures/sse-minimax-think.txt` |
| Auth | `fixtures/auth-*.json` (redacted) |
| API adapters | mocked `fetch` returning fixture SSE |

## 10. Open items

1. ACP usage reporting in `session/prompt` final response — confirm per agent
2. Cursor SDK `RunResult` usage fields after `run.wait()`
3. OpenCode / Codex CLI exact spawn commands for ACP and generic adapters
4. Optional community adapter pack repo with tested `config.yaml` snippets
