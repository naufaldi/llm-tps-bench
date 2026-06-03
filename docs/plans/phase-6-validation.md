# Phase 6 — End-to-end validation (Tasks 28–30, ~1h)

> Mostly manual. Live runs, README, delete the legacy Python prototype.

**Goal:** Ship-ready. README explains usage, live numbers look sane, `legacy/` is gone.

---

## Task 26: Live run on real subscriptions

> **Manual checkpoint.** Run the full bench against both real subscriptions. Inspect the numbers. Adjust the spec/defaults if anything is wildly off.

- [ ] **Step 1: Verify both auth files are fresh**

```bash
ls -la ~/.mmx/config.json ~/.codex/auth.json
```

If either is missing or stale, run:
```bash
mmx auth login
codex login
```

- [ ] **Step 2: Run the full default suite**

```bash
bun run dev -- bench
```

Expected: a table with 6 rows (2 providers × 3 workloads). Numbers should be in plausible ranges:
- minimax MiniMax-M3: TPS ~30–150, TTFT < 5s
- Codex `gpt-5-codex`: TPS ~30–150, TTFT < 5s

- [ ] **Step 3: Try each output format**

```bash
bun run dev -- bench --provider codex --runs 1 --output json
bun run dev -- bench --provider codex --runs 1 --output csv --out /tmp/codex.csv
bun run dev -- bench --provider codex --runs 1 --output markdown
```

Expected: each produces well-formed output.

- [ ] **Step 4: Try the history subcommand**

```bash
bun run dev history
bun run dev history --provider codex --since 1d
bun run dev history --trend
```

Expected: at least the rows from step 2 appear in the output.

- [ ] **Step 5: Adjust the spec if anything is off**

If the numbers are implausibly high (e.g. > 1000 tps) or low (< 5 tps), inspect:
- The fixture's `usage.completion_tokens` may not match the actual provider's count
- A bug in tps calculation
- The provider may not be returning `usage` correctly (need to parse it differently)

Fix the parser in `src/runner/stream.ts` and re-run. Do NOT move on until the numbers look right.

- [ ] **Step 6: No commit needed if no changes**

If you made code changes:
```bash
git add -A
git commit -m "fix: align parser with real provider responses" --allow-empty
```

---

## Task 27: Build the production binary

- [ ] **Step 1: Build with `bun build`**

```bash
bun run build
```

Expected: `dist/llm-tps` exists and is executable.

- [ ] **Step 2: Smoke test the built binary**

```bash
./dist/llm-tps --version
./dist/llm-tps help
```

- [ ] **Step 3: Commit `dist/` is NOT in the repo (gitignored)** — confirm:

```bash
git status
```

`dist/` should be ignored by `.gitignore`. If it's tracked, add it to `.gitignore` and `git rm -r --cached dist/`.

- [ ] **Step 4: No commit needed if no `.gitignore` change**

```bash
git status
```

---

## Task 28: Write README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write `README.md`**

```markdown
# llm-tps

Active benchmark CLI that measures real-world streaming TPS, TTFT, and total time for the LLM **subscriptions you actually pay for** — minimax Token Plan and ChatGPT Plus/Pro Codex — under three identical workloads.

## Install

```bash
# requires Bun >= 1.1
git clone <repo>
cd llm-tps-bench
bun install
bun run build
./dist/llm-tps --version
```

## Prerequisites

Authenticate once with the upstream CLIs (we reuse their OAuth tokens):

```bash
mmx auth login        # writes ~/.mmx/config.json
codex login           # writes ~/.codex/auth.json
```

If either file is missing, `llm-tps` prints a clear error pointing at the right command.

## Quick start

```bash
# all providers × all workloads × 3 measured runs (1 warmup + 3 measured)
llm-tps bench

# one provider, one workload, 5 runs
llm-tps bench --provider codex --workload long --runs 5

# different output format
llm-tps bench --output json
llm-tps bench --output csv --out results.csv
llm-tps bench --output markdown

# skip the warmup call
llm-tps bench --no-warmup

# override the default model
llm-tps bench --provider codex --model gpt-5
```

## History

Every successful measured run is appended to `~/.llm-tps-bench/history.jsonl`.

```bash
llm-tps history                 # last 20 runs
llm-tps history --last 50
llm-tps history --provider codex --since 7d
llm-tps history --trend         # per-day medians
```

## Metrics

- **TTFT** — ms from request start to first SSE `delta` event
- **TPS** — `output_tokens / (streaming_time)`, where `output_tokens` is from the provider's `usage` field in the final SSE event (no local tokenizers)
- **Total t** — wall clock from request start to stream end

Headline TPS is the **median** of N measured runs (default 3). Mean and stdev are shown dim underneath. Run 1 is treated as a cold-cache warmup and discarded; pass `--no-warmup` to disable.

## Out of scope (v1)

- Cursor (no public API; reverse-engineered endpoints risk account ban)
- Raw API keys (Anthropic, OpenAI direct, minimax MiniMax API) — we only measure *subscription* experience
- Concurrent / burst load
- Custom user prompts (3 baked-in workloads only)
- Local tokenizers
- Live TUI dashboard

## Development

```bash
bun run dev         # run from source
bun test            # full test suite
bun run typecheck   # tsc --noEmit
bun run lint        # eslint
bun run build       # dist/llm-tps
```

## License

MIT
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add README with quick start, metrics, and out-of-scope"
```

---

## Task 29: Delete the legacy Python prototype

- [ ] **Step 1: Confirm tests still pass**

```bash
bun run typecheck && bun run lint && bun test
```

- [ ] **Step 2: Remove `legacy/`**

```bash
git rm -r legacy/
```

- [ ] **Step 3: Update `.gitignore` to remove the Python-era entries (no longer relevant)**

Replace `.gitignore` with:

```gitignore
node_modules/
bun.lockb
dist/
.env
.env.local
.llm-tps-bench/

# Test
coverage/
.nyc_output/

# Editors
.vscode/
.idea/
*.swp
*.swo
.DS_Store

# OS
Thumbs.db

# Logs
*.log
*.pid
*.seed
*.pid.lock
```

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: delete legacy python prototype, clean .gitignore"
```

---

## End of Phase 6 — Ship it

- [ ] **Step 1: Final verification**

```bash
bun run typecheck && bun run lint && bun test
```

Expected: all green.

- [ ] **Step 2: Build the final binary**

```bash
bun run build
ls -la dist/llm-tps
```

Expected: ~5 MB executable, runs `./dist/llm-tps --version` correctly.

- [ ] **Step 3: Tag a release (optional)**

```bash
git tag -a v0.1.0 -m "v0.1.0: subscription-tier TPS benchmark CLI"
git log --oneline -20
```

🎉 Done.
