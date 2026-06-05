# llm-tps — Roadmap & Goals

> Benchmark CLI that measures **TPS_final**, **TPS_total**, **TTFT**, **FinalTok**, **ThinkTok**, and **Total time** for any LLM API, subscription, or coding agent you configure — with honest thinking-token accounting for models like MiniMax-M3.

## Goal

A single binary, `llm-tps`, that answers:

> "Across my APIs, subscriptions, and coding agents — which is fastest, and how much output is thinking vs final answer?"

Default `llm-tps bench` prints the **north-star table** (model × `max_tokens` sweep). No extra flags required.

## Non-goals (v1)

- **No concurrent / burst load** — sequential single-user tool
- **No custom user prompts** — 3 baked-in workload presets (`short`, `long`, `code`); default is `long`
- **No live TUI dashboard** — terminal table is enough
- **No local tokenizer** — prefer provider `usage` fields; char-estimate (`chars/4`) only as fallback for think/final split

## Default output — north-star table

`llm-tps bench` with no flags:

```bash
llm-tps bench
# → all available providers
# → default max_tokens sweep: 200, 500, 1000
# → default workload: long
# → 1 warmup + 3 measured runs per (provider × max)
# → median of measured runs per row
```

### Table columns

`Provider | Model | max | TPS_final | TPS_total | TTFT | FinalTok | ThinkTok | Total`

When a single provider is benched, the `Provider` column is omitted for a cleaner table. With multiple providers, `Provider` is prepended.

Example (single provider):

```
Model        max   TPS_final  TPS_total  TTFT    FinalTok  ThinkTok  Total
MiniMax-M3   200      10.9      33.3    3.38s       85       175   11.18s
MiniMax-M3   500      17.4      26.4    3.53s      407       211   26.92s
MiniMax-M3  1000      24.0      26.0    2.70s     1190        99   52.29s

TPS_final = final answer tokens only (excludes `` reasoning)
TPS_total = all generated tokens (including internal reasoning)
```

Footer legend is **always** printed after the table.

## Metrics

Standard **TPS** = output tokens ÷ generation seconds, where generation time is **after the first output token** (TTFT excluded). Input/prompt tokens are never counted. See [docs/METRICS.md](METRICS.md).

| Metric | Formula | Notes |
|--------|---------|-------|
| **TTFT** | Request start → first `delta` | Prompt/prefill phase; **not** in TPS denominator |
| **FinalTok** | Final-answer output token count | Excludes thinking |
| **ThinkTok** | Reasoning output token count | `` / `redacted_thinking`, ACP thought, `reasoning_tokens` |
| **TPS_final** | `FinalTok / (Total - TTFT)` | User-visible answer throughput |
| **TPS_total** | `(FinalTok + ThinkTok) / (Total - TTFT)` | All output throughput incl. reasoning |
| **Total** | Wall clock request → stream end | Display as seconds |

### Token counting priority

1. Provider `usage.finalTokens` + `usage.thinkTokens` when reported
2. Adapter-tagged delta channels (`think` vs `final`)
3. Parse `` / `` from streamed text; estimate tokens via `chars/4`
4. Fallback: `ThinkTok = 0`, `FinalTok = outputTokens`, `TPS_final = TPS_total`

`tokenSource` recorded in history: `provider` | `channel` | `think-tags` | `estimated` | `single`

## Targets — adapter tiers

Providers are config-driven. Built-in presets (no config file required):

### Tier 1 — Built-in adapters

| Preset ID | Adapter | Auth |
|-----------|---------|------|
| `openai` | `api-openai-compat` | `OPENAI_API_KEY` |
| `anthropic` | `api-anthropic` | `ANTHROPIC_API_KEY` |
| `minimax-api` | `api-openai-compat` | `MINIMAX_API_KEY` |
| `minimax-plan` | `subscription-oauth` | `~/.mmx/config.json` |
| `codex-pro` | `subscription-oauth` | `~/.codex/auth.json` |
| `cursor` | `cursor-sdk` | `CURSOR_API_KEY` |

ACP-compatible agents use the `acp` adapter via `~/.llm-tps-bench/config.yaml`.

### Tier 2 — Generic configurable adapters

`stdio-ndjson`, `json-rpc-stdio`, `http-sse` — Claude `stream-json`, Codex `app-server`, OpenCode `serve`, etc.

### Tier 3 — Escape hatches

`wrapper-script` (stdin prompt JSON → stdout NDJSON `SseEvent` lines), `plugin` (user `.ts` module).

Config file: `~/.llm-tps-bench/config.yaml` merges with built-in presets.

## Workloads

Workload selects the **prompt text only**. The `max` column comes from `--max-tokens`, not the workload.

| ID | Description | Default |
|----|-------------|---------|
| `short` | Quick factual answer | |
| `long` | Deep explainer (CPU fetch-decode-execute) | **yes** |
| `code` | "Write a Go LRU cache with tests" | |

## Headline display

For each (provider × model × max_tokens): **1 warmup + N measured** runs (default N=3). Each row shows the **median** of measured runs. Use `--verbose` for per-run detail. Use `--no-warmup` to skip warmup (not recommended).

## CLI surface

```bash
# Default — north-star table
llm-tps bench

# Overrides
llm-tps bench --provider minimax-plan,openai
llm-tps bench --model MiniMax-M3 --max-tokens 200,500,1000
llm-tps bench --workload code --runs 5
llm-tps bench --adapter subscription-oauth
llm-tps bench --output json

# Provider management
llm-tps providers
llm-tps providers doctor

# History
llm-tps history
llm-tps history --provider minimax-plan --since 7d
llm-tps history --trend
```

| Flag | Default | Description |
|------|---------|-------------|
| `--provider <ids>` | all available | Subset of configured providers |
| `--model <name>` | provider default | Override model |
| `--max-tokens <list>` | `200,500,1000` | Token limit sweep (table rows) |
| `--workload <id>` | `long` | Prompt preset |
| `--runs <N>` | `3` | Measured runs (+ 1 warmup) |
| `--adapter <kind>` | all | Filter by adapter type |
| `--no-warmup` | warmup on | Skip warmup call |
| `--output <fmt>` | `table` | `table`, `json`, `csv`, `markdown` |
| `--verbose` | off | Per-run details |

## Output schemas

### Table (default)

North-star layout per provider × model × max_tokens. See [Default output](#default-output--north-star-table).

### JSON / CSV / Markdown

Flat records per aggregate row with: `provider`, `model`, `maxTokens`, `workload`, `medianTpsFinal`, `medianTpsTotal`, `medianTtftMs`, `medianFinalTokens`, `medianThinkTokens`, `medianTotalTimeMs`, `runs`, `tokenSource`.

## History

Append-only JSONL at `~/.llm-tps-bench/history.jsonl`:

```json
{
  "ts": "2026-06-03T12:00:00.000Z",
  "provider": "minimax-plan",
  "adapter": "subscription-oauth",
  "model": "MiniMax-M3",
  "workload": "long",
  "maxTokens": 500,
  "run": 2,
  "warmup": false,
  "ttftMs": 3530,
  "tpsFinal": 17.4,
  "tpsTotal": 26.4,
  "finalTokens": 407,
  "thinkTokens": 211,
  "totalTimeMs": 26920,
  "tokenSource": "think-tags"
}
```

File created with mode `0o600`.

## Stack

- **Language**: TypeScript (strict)
- **Runtime**: Bun
- **Lint**: ESLint + typescript-eslint
- **Tests**: `bun test` with SSE fixtures + redacted auth fixtures
- **Runtime deps**: `@agentclientprotocol/sdk` (ACP), `@cursor/sdk` (Cursor) — optional, loaded only when those adapters are used
- **CLI parsing**: native `Bun.argv` via `cli/args.ts`
- **Terminal output**: native console (ANSI for highlights)

## Project layout

```
llm-tps-bench/
├── docs/
│   ├── plan.md
│   └── design.md
├── legacy/bench.py
├── src/
│   ├── main.ts
│   ├── cli/
│   │   ├── args.ts
│   │   └── commands/
│   │       ├── bench.ts
│   │       ├── history.ts
│   │       └── providers.ts
│   ├── config/
│   │   ├── presets.ts
│   │   ├── load.ts
│   │   └── types.ts
│   ├── providers/
│   │   ├── types.ts
│   │   ├── minimax.ts          # subscription-oauth
│   │   ├── codex.ts
│   │   ├── openai-compat.ts    # api-openai-compat
│   │   ├── anthropic.ts
│   │   ├── acp.ts
│   │   ├── cursor-sdk.ts
│   │   ├── generic.ts          # stdio-ndjson, json-rpc, http-sse
│   │   └── registry.ts
│   ├── auth/
│   ├── metrics/
│   │   ├── think-parser.ts
│   │   └── compute.ts
│   ├── workloads/
│   ├── runner/
│   ├── output/
│   ├── history/
│   └── errors/
├── test/...
└── fixtures/...
```

## Phased roadmap

| Phase | Focus | Status |
|-------|-------|--------|
| **0** Scaffold | bun init, ESLint, strict TS, skeleton CLI | Done |
| **1** Core runner | SSE parser, workloads, aggregate, warmup | Done |
| **1b** Dual TPS metrics | think-parser, north-star table, max_tokens sweep | **Current** |
| **2** Auth loaders | mmx/codex OAuth, refresh, atomic write | Done |
| **3** Subscription adapters | minimax-plan, codex-pro | Done |
| **4** API adapters | openai-compat, anthropic | In progress |
| **5** Adapter framework | config.yaml, ACP, Cursor SDK, generic, wrapper/plugin | Planned |
| **6** CLI + history | providers doctor, extended JSONL, README | Planned |

**Priority:** Phase 1b (north-star metrics) before expanding adapters.

## How to use this document

- `plan.md` (this file) — the **what** and **why**
- `design.md` — the **how** (interfaces, mechanics, errors, tests)
- `docs/plans/` — step-by-step implementation plans per phase
