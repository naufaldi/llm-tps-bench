# How we measure TPS

Reference: standard **tokens per second (TPS)** for LLM output — count **output tokens only** (not prompt/input), and measure speed over the **generation phase** after the first token arrives.

## Basic formula

\[
\text{TPS} = \frac{\text{output tokens generated}}{\text{generation time (seconds)}}
\]

**Generation time** = from the **first output token** to the **last output token** — not from when you sent the request.

That matches separating **TTFT** (time to first token) from throughput:

| Phase | Timer | Included in TPS? |
|-------|--------|------------------|
| Prompt / prefill | Request start → first `delta` | No → reported as **TTFT** |
| Streaming output | First `delta` → stream end | Yes → **Total − TTFT** |

In code ([`src/metrics/compute.ts`](../src/metrics/compute.ts)):

```text
generationSec = (totalTimeMs - ttftMs) / 1000
TPS_final     = finalTokens / generationSec
TPS_total     = (finalTokens + thinkTokens) / generationSec
```

- **Input tokens** from the provider are never used in TPS.
- **TPS_final** — user-visible answer tokens only (excludes hidden reasoning).
- **TPS_total** — all output tokens including reasoning (`think`, `redacted_thinking`, `reasoning_tokens`, etc.).

## Example (textbook)

- 150 output tokens
- First token at 0.8s, last token at 3.8s → generation time = **3.0s**
- TPS = 150 / 3 = **50 TPS**
- TTFT = **0.8s** (shown separately, not in the denominator)

## Token counting

We prefer provider `usage` on the final SSE chunk. If the provider does not split think vs final, we parse think tags or estimate with `chars / 4` ([`src/metrics/think-parser.ts`](../src/metrics/think-parser.ts)).

## Comparing to OpenRouter (~24 tps on MiniMax M3)

OpenRouter’s **throughput** is closer to **end-to-end** speed:

\[
\text{TPS}_{e2e} \approx \frac{\text{output tokens}}{\text{total wall time (seconds)}}
\]

That includes TTFT in the denominator, so it is **lower** than generation-phase TPS when TTFT is large.

Some providers (e.g. **minimax-plan**) send only a few SSE chunks but report full `usage` at the end. Counting 200 tokens over a 0.7s “generation window” would show **100+ tps** even though wall time was ~7s. We detect that **batch delivery** and switch to `provider-e2e` (wall-clock TPS with provider token counts), which lines up with OpenRouter (~24 tps).

## Edge cases

- **No first token** (`ttftMs = 0`, no deltas): generation time is undefined → TPS = 0 unless `provider-e2e` applies.
- **Batch delivery** (`tokenSource: provider-e2e`): TPS uses **Total** wall clock, not **Total − TTFT**.
- **Well-streamed APIs** (many deltas, think tags): generation-phase TPS (`think-tags` / `provider`) — standard benchmark formula.
