export type WorkloadId = 'short' | 'long' | 'code';

export interface Workload {
  readonly id: WorkloadId;
  readonly description: string;
  readonly maxOutputTokens: number;
  buildMessages(): { system?: string; user: string };
}
