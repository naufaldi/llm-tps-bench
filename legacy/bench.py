#!/usr/bin/env python3
"""LLM TPS Benchmark CLI - Measure streaming tokens/sec across providers."""

import argparse
import os
import time
from dataclasses import dataclass, field
from typing import Optional

from dotenv import load_dotenv
from rich.console import Console
from rich.table import Table

load_dotenv()

console = Console()

DEFAULT_PROMPT = "Explain how a CPU works in detail. Cover the fetch-decode-execute cycle, pipelining, and cache hierarchy."

PROVIDER_DEFAULTS = {
    "claude": "claude-sonnet-4-20250514",
    "openai": "gpt-4o-mini",
    "minimax": "MiniMax-M1",
}


@dataclass
class BenchResult:
    provider: str
    model: str
    ttft_ms: float  # time to first token
    tps: float  # tokens per second (streaming)
    total_tokens: int
    total_time_s: float
    error: Optional[str] = None


def bench_claude(model: str, prompt: str) -> BenchResult:
    import anthropic

    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        return BenchResult("Claude", model, 0, 0, 0, 0, error="ANTHROPIC_API_KEY not set")

    client = anthropic.Anthropic(api_key=api_key)
    token_count = 0
    ttft = 0.0
    start = time.perf_counter()

    try:
        with client.messages.stream(
            model=model,
            max_tokens=1024,
            messages=[{"role": "user", "content": prompt}],
        ) as stream:
            for text in stream.text_stream:
                if token_count == 0:
                    ttft = (time.perf_counter() - start) * 1000
                token_count += len(text.split())

        total_time = time.perf_counter() - start
        streaming_duration = total_time - (ttft / 1000)
        tps = token_count / streaming_duration if streaming_duration > 0 else 0

        return BenchResult("Claude", model, ttft, tps, token_count, total_time)
    except Exception as e:
        return BenchResult("Claude", model, 0, 0, 0, 0, error=str(e))


def bench_openai(model: str, prompt: str) -> BenchResult:
    from openai import OpenAI

    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return BenchResult("OpenAI", model, 0, 0, 0, 0, error="OPENAI_API_KEY not set")

    client = OpenAI(api_key=api_key)
    token_count = 0
    ttft = 0.0
    start = time.perf_counter()

    try:
        stream = client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=1024,
            stream=True,
        )

        for chunk in stream:
            delta = chunk.choices[0].delta if chunk.choices else None
            if delta and delta.content:
                if token_count == 0:
                    ttft = (time.perf_counter() - start) * 1000
                token_count += len(delta.content.split())

        total_time = time.perf_counter() - start
        streaming_duration = total_time - (ttft / 1000)
        tps = token_count / streaming_duration if streaming_duration > 0 else 0

        return BenchResult("OpenAI", model, ttft, tps, token_count, total_time)
    except Exception as e:
        return BenchResult("OpenAI", model, 0, 0, 0, 0, error=str(e))


def bench_minimax(model: str, prompt: str) -> BenchResult:
    from openai import OpenAI

    api_key = os.getenv("MINIMAX_API_KEY")
    if not api_key:
        return BenchResult("MiniMax", model, 0, 0, 0, 0, error="MINIMAX_API_KEY not set")

    client = OpenAI(api_key=api_key, base_url="https://api.minimaxi.chat/v1")
    token_count = 0
    ttft = 0.0
    start = time.perf_counter()

    try:
        stream = client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=1024,
            stream=True,
        )

        for chunk in stream:
            delta = chunk.choices[0].delta if chunk.choices else None
            if delta and delta.content:
                if token_count == 0:
                    ttft = (time.perf_counter() - start) * 1000
                token_count += len(delta.content.split())

        total_time = time.perf_counter() - start
        streaming_duration = total_time - (ttft / 1000)
        tps = token_count / streaming_duration if streaming_duration > 0 else 0

        return BenchResult("MiniMax", model, ttft, tps, token_count, total_time)
    except Exception as e:
        return BenchResult("MiniMax", model, 0, 0, 0, 0, error=str(e))


PROVIDERS = {
    "claude": bench_claude,
    "openai": bench_openai,
    "minimax": bench_minimax,
}


def run_benchmark(provider: str, model: str, prompt: str, runs: int) -> list[BenchResult]:
    results = []
    bench_fn = PROVIDERS[provider]
    for i in range(runs):
        console.print(f"  Run {i + 1}/{runs}...", style="dim")
        result = bench_fn(model, prompt)
        results.append(result)
        if result.error:
            console.print(f"  [red]Error: {result.error}[/red]")
            break
    return results


def aggregate(results: list[BenchResult]) -> BenchResult:
    valid = [r for r in results if not r.error]
    if not valid:
        return results[0]
    return BenchResult(
        provider=valid[0].provider,
        model=valid[0].model,
        ttft_ms=sum(r.ttft_ms for r in valid) / len(valid),
        tps=sum(r.tps for r in valid) / len(valid),
        total_tokens=round(sum(r.total_tokens for r in valid) / len(valid)),
        total_time_s=sum(r.total_time_s for r in valid) / len(valid),
    )


def main():
    parser = argparse.ArgumentParser(description="LLM TPS Benchmark")
    parser.add_argument("--provider", choices=list(PROVIDERS.keys()), help="Provider to benchmark")
    parser.add_argument("--model", help="Model name (uses default per provider if omitted)")
    parser.add_argument("--prompt", default=DEFAULT_PROMPT, help="Prompt to send")
    parser.add_argument("--runs", type=int, default=3, help="Number of runs (default: 3)")
    parser.add_argument("--all", action="store_true", help="Benchmark all providers")
    args = parser.parse_args()

    if not args.all and not args.provider:
        parser.error("Specify --provider or --all")

    providers_to_run = list(PROVIDERS.keys()) if args.all else [args.provider]

    console.print("\n[bold]LLM TPS Benchmark[/bold]", style="cyan")
    console.print(f"Runs: {args.runs} | Prompt: {args.prompt[:60]}...\n")

    table = Table(title=f"Results (avg of {args.runs} runs)")
    table.add_column("Provider", style="bold")
    table.add_column("Model")
    table.add_column("TTFT (ms)", justify="right")
    table.add_column("TPS", justify="right", style="green")
    table.add_column("Tokens", justify="right")
    table.add_column("Time (s)", justify="right")
    table.add_column("Status")

    for provider in providers_to_run:
        model = args.model if args.model else PROVIDER_DEFAULTS[provider]
        console.print(f"[bold]{provider.upper()}[/bold] ({model})")

        results = run_benchmark(provider, model, args.prompt, args.runs)
        avg = aggregate(results)

        if avg.error:
            table.add_row(avg.provider, avg.model, "-", "-", "-", "-", f"[red]{avg.error}[/red]")
        else:
            table.add_row(
                avg.provider,
                avg.model,
                f"{avg.ttft_ms:.0f}",
                f"{avg.tps:.1f}",
                str(avg.total_tokens),
                f"{avg.total_time_s:.1f}",
                "[green]OK[/green]",
            )
        console.print()

    console.print(table)
    console.print("\n[dim]Note: TPS = output tokens/sec (word-based estimate from streaming chunks)[/dim]")


if __name__ == "__main__":
    main()
