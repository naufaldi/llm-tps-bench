# Live validation playbook

Run these commands after setting credentials. Automated CI does not require live API keys.

## Prepare credentials

| Provider | Preset ID | What you provide |
|----------|-----------|------------------|
| MiniMax | `minimax-plan` and/or `minimax-api` | `~/.mmx/config.json` via `mmx auth login` **or** `MINIMAX_API_KEY` in `.env` |
| Cursor | `cursor` | `CURSOR_API_KEY` in `.env`; optional dep `@cursor/sdk` installed (`bun install`) |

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

Expect `minimax-plan` (or `minimax-api`) and `cursor` to show **yes** when auth is configured. Doctor also reports `cursor-sdk: @cursor/sdk loaded` when the optional dependency is installed.

### 2. Quick bench (1 run, max=200)

```bash
bun run dev -- bench --provider minimax-plan --max-tokens 200 --runs 1 --workload long
bun run dev -- bench --provider cursor --max-tokens 200 --runs 1 --workload long
```

### 3. Full default sweep (slow)

```bash
bun run dev -- bench --provider minimax-plan,cursor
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

`bun run dev -- bench --provider codex --runs 1 --max-tokens 200 --no-warmup` requires `~/.codex/auth.json`; otherwise expect exit code 3.
