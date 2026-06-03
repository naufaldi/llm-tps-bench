# llm-tps — Roadmap & Goals

> Active benchmark CLI that measures real-world streaming TPS, TTFT, and total time for the LLM **subscriptions you actually pay for** (minimax Token Plan + ChatGPT Plus/Pro Codex), so you can compare them side-by-side under identical workloads.

## Goal

A single binary, `llm-tps`, that answers:

> "On my subscriptions, which provider is faster for what kind of work?"

— measured against your actual subscription tier, not raw API access. Same prompt, same workload, same run count; one comparison table.

## Non-goals (v1)

- **No Cursor** — no public API, reverse-engineering risks account ban
- **No raw API keys** — Anthropic, OpenAI direct, minimax MiniMax API are out of scope. We measure *subscription* experience, not API tier
- **No concurrent / burst load** — sequential single-user tool
- **No custom user prompts** — 3 baked-in workloads only (apples-to-apples)
- **No local tokenizers** — trust the provider's `usage.output_tokens`
- **No live TUI dashboard** — terminal table is enough for 9 runs

## Targets

| Provider  | Auth source              | Endpoint                                                | Subscription tier         |
|-----------|--------------------------|---------------------------------------------------------|---------------------------|
| minimax   | `~/.mmx/config.json`     | `POST {regionBase}/v1/text/chatcompletion_v2`           | minimax Token Plan        |
| Codex     | `~/.codex/auth.json`     | `POST https://chatgpt.com/backend-api/codex/responses`  | ChatGPT Plus/Pro/Business |

`regionBase` is `api.minimax.io` (global) or `api.minimaxi.com` (CN), read from `~/.mmx/config.json#region`.

## Workloads (v1)

| ID     | Approx input | Approx output | Description                                     |
|--------|--------------|---------------|-------------------------------------------------|
| short  | ~50          | ~200          | Quick factual answer ("explain mutex in 3 sentences") |
| long   | ~200         | ~1500         | Detailed explainer (CPU fetch-decode-execute)   |
| code   | ~300         | ~800          | "Write a Go LRU cache with tests"               |

These three cover short, long, and code-shaped outputs, identical across providers.

## Metrics

- `ttftMs` — ms from request start to first SSE `delta` event
- `tps` — `output_tokens / ((totalTimeMs - ttftMs) / 1000)` (streaming-only rate)
- `totalTimeMs` — wall clock from request start to stream end

`output_tokens` comes from the provider's `usage` field in the final SSE event — that is the source of truth; we do not tokenize locally.

## Headline display

For each (provider × workload) the runner does **1 warmup + N measured** calls (default N=3 → 4 total calls). Headline TPS is the **median** of the N measured runs; mean and stdev are shown dim underneath. Discarding run 1 prevents cold-cache latency from biasing the number — matches LLMPerf convention.

Use `--no-warmup` to disable the warmup call (not recommended).

## CLI surface

```bash
# default: all providers × all workloads × 3 measured runs (plus 1 warmup)
llm-tps bench

# specific provider / workload
llm-tps bench --provider codex --workload long
llm-tps bench --provider minimax --workload short,code --runs 5

# output format
llm-tps bench --output json
llm-tps bench --output csv --out results.csv
llm-tps bench --output markdown

# persistent history
llm-tps history                 # last 20 runs
llm-tps history --last 50
llm-tps history --provider codex --since 7d
llm-tps history --trend         # per-day medians
```

## Output schemas

### Table (default)
Per provider × workload: model, **median TPS (bold)**, mean TPS + stdev, median TTFT, total time, run count.

### JSON / CSV / Markdown
Flat records (one per provider × workload aggregate), with the same fields as the table.

## History

Append-only JSONL at `~/.llm-tps-bench/history.jsonl`. One line per measured run. Schema:

```json
{
  "ts": "2026-06-03T12:00:00.000Z",
  "provider": "codex",
  "model": "gpt-5-codex",
  "workload": "long",
  "run": 2,
  "warmup": false,
  "ttftMs": 420,
  "tps": 92.4,
  "totalTokens": 1200,
  "totalTimeMs": 13400,
  "region": null
}
```

Atomic writes (`fs.appendFile` for new lines, `tmp + rename` for token file updates). File created with mode `0o600`.

## Stack

- **Language**: TypeScript (strict)
- **Runtime**: Bun
- **Lint**: ESLint + typescript-eslint
- **Tests**: `bun test` with captured SSE fixtures + redacted auth fixtures
- **CLI parsing**: native `Bun.argv` parsing or `commander` (decision during Phase 1)
- **Terminal output**: native console (ANSI colors for highlights; no extra deps unless needed)

## Project layout

```
llm-tps-bench/
├── docs/
│   ├── plan.md            # this file
│   └── design.md          # interfaces, data structures, mechanics
├── legacy/
│   └── bench.py           # original Python prototype, kept briefly for reference
├── package.json
├── tsconfig.json
├── eslint.config.js
├── bun.lock
├── README.md
├── src/
│   ├── main.ts
│   ├── cli/
│   │   ├── args.ts
│   │   └── commands/
│   │       ├── bench.ts
│   │       └── history.ts
│   ├── providers/
│   │   ├── types.ts
│   │   ├── minimax.ts
│   │   ├── codex.ts
│   │   └── registry.ts
│   ├── auth/
│   │   ├── types.ts
│   │   ├── mmx.ts
│   │   ├── codex.ts
│   │   └── refresh.ts
│   ├── workloads/
│   │   ├── types.ts
│   │   ├── short.ts
│   │   ├── long.ts
│   │   ├── code.ts
│   │   └── index.ts
│   ├── runner/
│   │   ├── types.ts
│   │   ├── stream.ts
│   │   ├── run.ts
│   │   └── aggregate.ts
│   ├── output/
│   │   ├── table.ts
│   │   ├── json.ts
│   │   ├── csv.ts
│   │   └── markdown.ts
│   ├── history/
│   │   ├── types.ts
│   │   └── store.ts
│   ├── errors/
│   │   ├── base.ts
│   │   ├── auth.ts
│   │   ├── provider.ts
│   │   └── handler.ts
│   └── utils/
│       ├── fs.ts
│       ├── time.ts
│       └── log.ts
├── test/...
└── fixtures/...
```

## Phased roadmap

Each phase ends in a runnable, demonstrable state. Total **~12–18 hours**.

### Phase 0 — Scaffold (≈1–2 h)
- `bench.py` → `legacy/`
- `bun init`, set `bin: llm-tps`
- ESLint + strict TS
- Skeleton `main.ts` prints version, exits 0
- Verify: `bun run dev`, `bun run lint`, `bun run typecheck`, `bun test` all green
- **Done when:** scripts succeed

### Phase 1 — Core runner & SSE parser (TDD, ≈3–4 h)
- Test-first: SSE parser against `fixtures/sse-minimax.txt`
- SSE parser: `data:`, `event:`, blank-line, multi-line, `[DONE]`
- `Workload` interface + `short`, `long`, `code` presets
- `run.ts` does 1 warmup + N measured; `aggregate.ts` returns median/mean/stdev
- `output/table.ts` prints `BenchAggregate[]`
- **Done when:** `llm-tps bench --workload short --runs 3` works end-to-end with a mock `send`

### Phase 2 — Auth loaders (TDD, ≈2–3 h)
- Test with redacted `fixtures/auth-{mmx,codex}.json`
- `auth/mmx.ts`: read `~/.mmx/config.json`, support `oauth` + `apikey` types, refresh if expired
- `auth/codex.ts`: read `~/.codex/auth.json`, refresh if expired
- `auth/refresh.ts`: token-expiry check (60s grace), atomic write-back
- `errors/auth.ts`: typed `AuthExpiredError` with `mmx auth login` / `codex login` hint
- **Done when:** fixtures load and yield a valid `AuthSession`

### Phase 3 — Provider adapters (TDD, ≈3–4 h)
- `providers/types.ts`: `Provider` interface
- `providers/minimax.ts`: chatcompletion_v2, port Workload → messages
- `providers/codex.ts`: Codex Responses API, with all required headers
- Capture TTFT on first `delta`; final `usage.output_tokens` is source of truth
- Mocked `fetch` in unit tests returns fixture SSE
- `providers/registry.ts` exports `[minimax, codex]` with default models
- **Done when:** unit tests pass; manual live test on your real subs shows plausible numbers

### Phase 4 — CLI surface (≈2 h)
- `cli/commands/bench.ts` + `cli/commands/history.ts`
- `output/{json,csv,markdown}.ts` serializers
- Help text explicit about "1 warmup + 3 measured"
- **Done when:** every documented flag works; all four output formats succeed

### Phase 5 — Persistent history (≈1–2 h)
- JSONL appender to `~/.llm-tps-bench/history.jsonl`
- `llm-tps history` reads; `--trend` shows per-day medians
- **Done when:** `bench` runs show up in `history`

### Phase 6 — End-to-end validation (≈1 h)
- Live runs on real Codex + minimax subscriptions
- Capture one real SSE stream from each → freeze into `fixtures/sse-*.txt`
- README documents quirks (`ChatGPT-Account-Id` header, region auto-detect, warmup behavior)
- Delete `legacy/bench.py`
- **Done when:** tool is shippable, README explains usage, `legacy/` is gone

## How to use this document

- `plan.md` (this file) — the **what** and **why** (roadmap, goals, non-goals, stack)
- `design.md` — the **how** (interfaces, data structures, mechanics, errors, tests)
- After spec approval, the `writing-plans` skill will produce a step-by-step implementation plan
