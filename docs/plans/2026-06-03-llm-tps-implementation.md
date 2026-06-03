# llm-tps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `llm-tps` — a TypeScript/Bun CLI that benchmarks streaming TPS, TTFT, and total time for the user's minimax Token Plan and ChatGPT Codex CLI subscription under three identical workloads.

**Architecture:** Provider-agnostic runner consumes an `AsyncIterable<SseEvent>` from each `Provider` adapter. Auth loaders read OAuth tokens from existing CLI auth files (`~/.mmx/config.json`, `~/.codex/auth.json`) and refresh them. Output formatters serialize `BenchAggregate[]` to terminal table, JSON, CSV, or Markdown. History is append-only JSONL at `~/.llm-tps-bench/history.jsonl`. TDD throughout with captured SSE fixtures.

**Tech Stack:** TypeScript (strict) · Bun · `bun test` · `fetch` (native) · ESLint + typescript-eslint · zero runtime deps (ANSI escapes for color)

---

## Plan files (one per phase, all committed in same worktree)

- [`phase-0-scaffold.md`](phase-0-scaffold.md) — bun init, strict tsconfig, eslint, skeleton main.ts
- [`phase-1-core-runner.md`](phase-1-core-runner.md) — SSE parser, workloads, aggregate, runOne, table output, suite
- [`phase-2-auth-loaders.md`](phase-2-auth-loaders.md) — mmx/codex auth loaders, refresh, error types, atomic write
- [`phase-3-provider-adapters.md`](phase-3-provider-adapters.md) — minimax + codex adapters, provider errors
- [`phase-4-cli-surface.md`](phase-4-cli-surface.md) — args parser, json/csv/markdown output, full bench command, main wiring
- [`phase-5-history.md`](phase-5-history.md) — history store, runner writes, history subcommand with --trend
- [`phase-6-validation.md`](phase-6-validation.md) — live runs, capture real SSE, README, delete legacy

---

## File structure (created across all phases)

```
llm-tps-bench/
├── docs/
│   ├── plan.md                                  (existing)
│   ├── design.md                                (existing)
│   └── plans/2026-06-03-llm-tps-implementation.md (this file)
│   └── plans/phase-0-scaffold.md
│   └── plans/phase-1-core-runner.md
│   └── plans/phase-2-auth-loaders.md
│   └── plans/phase-3-provider-adapters.md
│   └── plans/phase-4-cli-surface.md
│   └── plans/phase-5-history.md
│   └── plans/phase-6-validation.md
├── legacy/bench.py                              (existing, deleted in phase 6)
├── package.json                                 (phase 0)
├── tsconfig.json                                (phase 0)
├── eslint.config.js                             (phase 0)
├── bun.lock                                     (auto-generated)
├── README.md                                    (phase 6)
├── src/
│   ├── main.ts                                  (phase 0, extended in phase 4)
│   ├── cli/
│   │   ├── args.ts                              (phase 4)
│   │   └── commands/
│   │       ├── bench.ts                         (phase 1, extended in phase 4)
│   │       └── history.ts                       (phase 5)
│   ├── providers/
│   │   ├── types.ts                             (phase 1 stub, phase 3 final)
│   │   ├── minimax.ts                           (phase 3)
│   │   ├── codex.ts                             (phase 3)
│   │   ├── registry.ts                          (phase 3)
│   │   └── errors.ts                            (phase 3)
│   ├── auth/
│   │   ├── types.ts                             (phase 2)
│   │   ├── mmx.ts                               (phase 2)
│   │   ├── codex.ts                             (phase 2)
│   │   ├── refresh.ts                           (phase 2)
│   │   └── atomic-write.ts                      (phase 2)
│   ├── workloads/
│   │   ├── types.ts                             (phase 1)
│   │   ├── short.ts                             (phase 1)
│   │   ├── long.ts                              (phase 1)
│   │   ├── code.ts                              (phase 1)
│   │   └── index.ts                             (phase 1)
│   ├── runner/
│   │   ├── types.ts                             (phase 1)
│   │   ├── stream.ts                            (phase 1)
│   │   ├── aggregate.ts                         (phase 1)
│   │   ├── run.ts                               (phase 1, extended in phase 5)
│   │   └── suite.ts                             (phase 1)
│   ├── output/
│   │   ├── table.ts                             (phase 1)
│   │   ├── json.ts                              (phase 4)
│   │   ├── csv.ts                               (phase 4)
│   │   └── markdown.ts                          (phase 4)
│   ├── history/
│   │   ├── types.ts                             (phase 5)
│   │   └── store.ts                             (phase 5)
│   ├── errors/
│   │   ├── base.ts                              (phase 2)
│   │   ├── auth.ts                              (phase 2)
│   │   └── handler.ts                           (phase 2)
│   └── utils/
│       ├── time.ts                              (phase 1)
│       └── log.ts                               (phase 1)
├── test/                                        (mirrors src/)
└── fixtures/                                    (SSE streams + auth files)
```

---

## How to use this plan

1. Each phase file is **self-contained** — it lists the tasks, files, tests, and step-by-step TDD instructions.
2. Each task ends with a `git commit` so progress is recoverable.
3. Run the full suite (`bun run typecheck && bun run lint && bun test`) at the end of each phase to catch regressions.
4. After all 7 phases: ship `bun run build` produces a single binary in `dist/llm-tps`.

**Total estimated effort:** 12–18 hours, broken into ~30 tasks.
