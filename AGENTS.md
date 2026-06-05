# AGENTS.md

Guide for AI agents and human contributors working on **llm-tps**.

## What this is

A Bun CLI that benchmarks LLM streaming throughput: **TPS_final**, **TPS_total**, **TTFT**, think vs final token counts, and total wall time. It measures APIs, subscriptions, and coding-agent adapters you configure — not a load tester.

Default `llm-tps bench` prints the **north-star table** (model × `max_tokens` sweep).

## Commands

```bash
bun install
bun test                    # full suite (bun:test)
bun run typecheck           # tsc --noEmit
bun run lint                # eslint src test
bun run build               # dist/llm-tps
bun run dev -- bench ...    # run from source
```

## Architecture

```
src/providers/*     → Provider adapters (OAuth, API, cursor-sdk, ACP)
src/runner/*        → Stream consumption, metrics, suite orchestration
src/metrics/*       → TPS/TTFT computation, think-parser, warnings
src/output/*        → table, json, csv, markdown formatters
src/cli/commands/*  → bench, providers, history
src/config/*        → presets, user config (~/.llm-tps-bench/config.yaml)
src/auth/*          → OAuth token loaders (mmx, codex)
src/history/*       → append-only JSONL at ~/.llm-tps-bench/history.jsonl
```

Data flow: CLI → `resolveProviders()` → `runBench()` → provider `send()` yields `SseEvent` → metrics → output.

## Conventions

- **Runtime**: Bun only (`#!/usr/bin/env bun`). Do not port to Node without an explicit task.
- **TypeScript**: strict mode, `exactOptionalPropertyTypes`, match surrounding file style.
- **Tests**: TDD with `bun:test`. Use fixtures in `fixtures/` for SSE streams and auth JSON.
- **Scope**: Minimal diffs. No unrelated refactors. No unnecessary comments.
- **Secrets**: Never commit `.env`, auth files, or API keys. Use `.env.example` for templates.

## Key docs

| Doc | Purpose |
|-----|---------|
| [docs/design.md](docs/design.md) | CLI surface, types, error codes |
| [docs/METRICS.md](docs/METRICS.md) | TPS formula and token counting |
| [docs/LIVE-VALIDATION.md](docs/LIVE-VALIDATION.md) | Manual live-run checklist |
| [docs/plan.md](docs/plan.md) | Roadmap and north-star table spec |

## Provider adapters

Built-in presets live in `src/config/presets.ts`. Each adapter implements `Provider`:

- `available()` — check auth/env present
- `loadAuth()` — return `AuthContext`
- `send()` — `AsyncIterable<SseEvent>` with `delta` and `done` events

Adding a provider: preset entry → adapter in `src/providers/` → wire in `src/config/load.ts` → tests with fixtures.

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | Success |
| 2 | Partial failure (some rows failed) |
| 3 | Auth missing/expired |
| 4 | Network/unknown error |

## Do not

- Commit `.env`, `~/.mmx/config.json`, `~/.codex/auth.json`, or live credentials
- Add local tokenizers (prefer provider `usage` fields)
- Add concurrent/burst load (out of scope for v1)
- Claim work is done without running `bun test` and `bun run typecheck`
