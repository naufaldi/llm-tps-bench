import type { Workload, WorkloadId } from './types';
import { short } from './short';
import { long } from './long';
import { code } from './code';

export const workloads: Record<WorkloadId, Workload> = { short, long, code };

export function getWorkload(id: WorkloadId): Workload {
  const w = workloads[id];
  if (!w) throw new Error(`Unknown workload: ${id}`);
  return w;
}

export function listWorkloadIds(): WorkloadId[] {
  return ['short', 'long', 'code'];
}

export type { Workload, WorkloadId } from './types';
