import type { BenchAggregate } from '../runner/types';
export function renderJson(aggregates: BenchAggregate[]): string {
  return JSON.stringify(aggregates, null, 2);
}
