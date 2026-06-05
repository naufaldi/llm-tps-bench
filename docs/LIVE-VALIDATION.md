# Live validation playbook

Run these commands after setting credentials. Automated CI does not require live API keys.

## Prepare credentials

| Provider | Preset ID | What you provide |
|----------|-----------|------------------|
| MiniMax | `minimax-plan` and/or `minimax-api` | `~/.mmx/config.json` via `mmx auth login` **or** `MINIMAX_API_KEY` in `.env` |
| Codex | `codex-pro` (alias `codex`) | `~/.codex/auth.json` via `codex login`; default model from `~/.codex/config.toml` (e.g. `gpt-5.5`) |
| Codex ACP | `codex-acp` | Same auth + `bunx`/`codex-acp` on PATH; spawns `@zed-industries/codex-acp` |
| Cursor | `cursor` | `CURSOR_API_KEY` in `.env`; optional dep `@cursor/sdk` installed (`bun install`) |
| OpenCode | `opencode` | `opencode` on PATH; free models only (default `opencode/deepseek-v4-flash-free`) |

Copy `.env.example` to `.env` and fill in keys as needed.

## North-star table (like `docs/plan.md`)

**MiniMax M3** with thinking split (use API key + `minimax-api`):

```bash
bun run dev -- bench --provider minimax-api --model MiniMax-M3 --max-tokens 200,500,1000 --runs 1 --workload long
```

**Cursor** (use `short` workload). The CLI prints **ERROR** warnings: Cursor SDK does not enforce `--max-tokens`; exit code **2** when output exceeds cap.

```bash
bun run dev -- bench --provider cursor --max-tokens 200,500,1000 --runs 1 --workload short
```

Default `bun run dev -- bench` runs all available providers with sweep `200,500,1000` and workload `long`.

## Checklist

### 1. Doctor

```bash
bun run dev -- providers doctor
```

Expect configured providers to show **yes**. Doctor reports `cursor-sdk: @cursor/sdk loaded` and `acp: @agentclientprotocol/sdk loaded` when optional deps are installed.

### 2. Quick bench (1 run, max=200)

```bash
bun run dev -- bench --provider minimax-plan --max-tokens 200 --runs 1 --workload long
bun run dev -- bench --provider codex --max-tokens 200 --runs 1 --no-warmup --workload short
bun run dev -- bench --provider codex-acp --max-tokens 200 --runs 1 --no-warmup --workload short
bun run dev -- bench --provider cursor --max-tokens 200 --runs 1 --workload long
bun run dev -- bench --provider opencode --max-tokens 200 --runs 1 --no-warmup --workload short
```

### 3. Full default sweep (slow)

```bash
bun run dev -- bench --provider minimax-plan,codex,cursor,opencode
```

Uses default `max_tokens` sweep `200,500,1000` (9 rows if both providers are available).

### 4. JSON export

```bash
bun run dev -- bench --provider minimax-plan --runs 1 --max-tokens 200 --output json --out ./bench-$(date +%F).json
```

### 5. History (after measured runs)

```bash
bun run dev -- history --last 5
bun run dev -- history --provider minimax-plan --since 1d
bun run dev -- history --trend
```

## Metrics (how to read the table)

- **TTFT** — time until the first output token (like “time to first word”); not counted in TPS.
- **TPS** — output tokens ÷ (**Total** − **TTFT**). Matches the usual benchmark: only generation time after the first token.
- Details: [docs/METRICS.md](METRICS.md)

## Acceptance criteria

### MiniMax

- Table shows **TPS_final < TPS_total** when `ThinkTok > 0` (M3-style reasoning)
- `tokenSource` is `think-tags` or `provider` (not only `single` on long workload)
- Plausible ranges: TTFT < ~5s; TPS not absurd (< 5 or > 1000 suggests a parser bug)

### Cursor

- Completes without stub/SDK-missing error
- `ThinkTok` may be 0 if SDK emits no thinking blocks
- `tokenSource` likely `channel` or `provider` per SDK usage fields

### Codex (`codex-pro`)

- Requires `~/.codex/auth.json` (exit code 3 if missing)
- Default model: `gpt-5.5` (from `~/.codex/config.toml` when present)
- Hits ChatGPT Codex subscription API directly (not the `codex` CLI subprocess)
- Do **not** use `gpt-5-codex` with ChatGPT OAuth — that slug is API-only
- `ThinkTok` usually 0; `tokenSource` is `single`

### Codex ACP (`codex-acp`)

- Wraps [zed-industries/codex-acp](https://github.com/zed-industries/codex-acp) via ACP
- First run downloads the adapter via `npx` (slower TTFT)
- Measures full agent path (tools/permissions), not raw API streaming

### OpenCode

- Requires `opencode` on PATH
- Default model: `opencode/deepseek-v4-flash-free` (other free: `minimax-m3-free`, `mimo-v2.5-free`, `nemotron-3-ultra-free`)
- Spawns `opencode acp`; sets model via ACP config + `OPENCODE_MODEL` env
- Prefer `--workload short` for smoke tests
- `tokenSource` is `channel` (estimated from streamed text)

## Debug logging

Set `LLM_TPS_DEBUG=1` for verbose JSON logs under `.llm-tps-bench-debug/run.log`.

Cursor SDK HTTP/2 stream teardown errors (`NGHTTP2_FRAME_SIZE_ERROR`) are logged there and suppressed so `bench` still exits 0 when the run completed.

## Troubleshooting

**minimax-plan** (`~/.mmx/config.json`) may use top-level `api_key` (no `auth` object) — supported.

**minimax-api** with `MiniMax-M3` on `long` + low `max_tokens` may spend the whole budget on thinking (`FinalTok` near 0). Use `--max-tokens 500` or higher to see final answer throughput.

If MiniMax shows `ThinkTok = 0` on `long` workload, capture one SSE response and fix think-parser / stream parser:

```bash
bun run dev -- bench --provider minimax-plan --runs 1 --max-tokens 200 --output json --out /tmp/minimax-smoke.json
```

`bun run dev -- bench --provider codex --runs 1 --max-tokens 200 --no-warmup --workload short` requires `~/.codex/auth.json`; default model `gpt-5.5`.

`bun run dev -- bench --provider codex-acp --runs 1 --max-tokens 200 --no-warmup --workload short` requires auth + `bunx` (or `codex-acp` binary).

`bun run dev -- bench --provider opencode --runs 1 --max-tokens 200 --no-warmup --workload short` uses free model `opencode/deepseek-v4-flash-free` by default.
