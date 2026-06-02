// ═══════════════════════════════════════════════════════════
// @leetcode/types — Shared interfaces for the job queue
// ═══════════════════════════════════════════════════════════

/** Payload pushed into BullMQ by the API server */
export interface JobPayload {
  submissionId: string;
  code: string;
  language: 'python' | 'cpp' | 'java';
  problemSlug: string;
  userId: string;
}

/** Per-test-case execution result returned by the executor */
export interface TestCaseRunResult {
  testCaseId: string;
  verdict: ExecutionVerdict;
  timeMs: number;
  memoryBytes: number;
  stdoutTruncated?: string;
  stderrTruncated?: string;
}

/** Terminal verdict types — must match Prisma ExecutionVerdict enum */
export type ExecutionVerdict =
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'RUNTIME_ERROR'
  | 'COMPILATION_ERROR'
  | 'SYSTEM_ERROR';

/** Final result returned by the executor and consumed by the DB updater */
export interface JobResult {
  submissionId: string;
  verdict: ExecutionVerdict;
  executionTimeMs: number;
  memoryKb: number;
  errorMessage?: string;
  passedTcCount: number;
  totalTcCount: number;
  firstFailedTcIndex?: number;
  testCaseResults: TestCaseRunResult[];
}
