/**
 * publisher.ts — Redis pub/sub publisher for real-time verdict push.
 *
 * The API's Socket.io server subscribes to Redis channel "submission:<id>"
 * and forwards messages to the browser in real-time.
 *
 * Two message types:
 *   Status update:  { type: 'status',  status: 'COMPILING' | 'RUNNING' | ... }
 *   Final verdict:  { type: 'verdict', status: string, verdict: string, ... }
 */

import IORedis from 'ioredis';

// Separate publisher connection — BullMQ manages its own connections and
// a Redis connection used for blocking operations can't publish.
const publisher = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
  lazyConnect: true,
});

publisher.on('error', (err) => {
  console.error('[Publisher] Redis error:', err.message);
});

/** Publish an intermediate status update (COMPILING, RUNNING, EVALUATING…) */
export async function publishStatus(submissionId: string, status: string): Promise<void> {
  try {
    await publisher.publish(
      `submission:${submissionId}`,
      JSON.stringify({ type: 'status', status }),
    );
  } catch (e) {
    // Non-fatal — polling is the fallback
    console.warn(`[Publisher] Failed to publish status ${status}:`, e);
  }
}

/** Publish the final verdict — matches the GET /api/submissions/:id response shape */
export async function publishVerdict(
  submissionId: string,
  payload: {
    status:          string;
    verdict:         string | null;
    passedTcCount:   number;
    totalTcCount:    number;
    peakTimeMs:      number | null;
    peakMemoryBytes: string | null;
    compileOutput:   string | null;
    stderrTruncated: string | null;
    stdoutTruncated: string | null;
  },
): Promise<void> {
  try {
    await publisher.publish(
      `submission:${submissionId}`,
      JSON.stringify({ type: 'verdict', id: submissionId, ...payload }),
    );
  } catch (e) {
    console.warn('[Publisher] Failed to publish verdict:', e);
  }
}
