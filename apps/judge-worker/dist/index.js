"use strict";
/**
 * index.ts — Judge Worker entry point
 *
 * Boots a BullMQ Worker that:
 *   1. Pulls submission jobs from the Redis queue
 *   2. Delegates to executeCode() (real Docker-based executor)
 *   3. Calls saveVerdictToDatabase() to persist the result
 *
 * Status transitions during processing:
 *   QUEUED → ASSIGNED (worker picks up job)
 *             ↓
 *         COMPILING  (C++/Java compile phase)
 *             ↓
 *           RUNNING  (executing against test cases)
 *             ↓
 *         EVALUATING (comparing outputs — brief phase)
 *             ↓
 *     <FINAL VERDICT>  (saved by updater.ts)
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const executor_1 = require("./sandbox/executor");
const updater_1 = require("./db/updater");
const database_1 = require("@leetcode/database");
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const WORKER_ID = process.env.WORKER_ID ?? 'worker-local-1';
const QUEUE_NAME = process.env.QUEUE_NAME ?? 'submissions';
const redisConnection = new ioredis_1.default(REDIS_URL, {
    maxRetriesPerRequest: null,
});
console.log(`[Worker] 🚀 Judge Worker "${WORKER_ID}" booting...`);
console.log(`[Worker] Redis: ${REDIS_URL}`);
console.log(`[Worker] Queue: ${QUEUE_NAME}`);
// ─── BullMQ Worker ────────────────────────────────────────────────────────────
const worker = new bullmq_1.Worker(QUEUE_NAME, async (job) => {
    const payload = job.data;
    console.log(`\n${'═'.repeat(60)}`);
    console.log(`[Worker] 📦 Job ${job.id} — submissionId: ${payload.submissionId}`);
    console.log(`[Worker]    lang=${payload.language} problem=${payload.problemSlug}`);
    try {
        // ── Execute ─────────────────────────────────────────────────────────────
        const result = await (0, executor_1.executeCode)(payload);
        // ── Persist result ──────────────────────────────────────────────────────
        await (0, updater_1.saveVerdictToDatabase)(result, payload.problemSlug, payload.userId);
        console.log(`[Worker] ✅ Job ${job.id} complete — verdict: ${result.verdict}`);
        return result;
    }
    catch (error) {
        console.error(`[Worker] ❌ Job ${job.id} failed with unhandled error:`, error);
        // Try to mark submission as SYSTEM_ERROR so it doesn't stay stuck
        try {
            await database_1.prisma.submission.update({
                where: { id: payload.submissionId },
                data: { status: 'SYSTEM_ERROR' },
            });
        }
        catch (dbErr) {
            console.error('[Worker] Also failed to mark SYSTEM_ERROR:', dbErr);
        }
        throw error; // Re-throw so BullMQ marks job as failed
    }
}, {
    connection: redisConnection,
    concurrency: 2, // Process up to 2 jobs simultaneously
});
// ─── Worker event handlers ─────────────────────────────────────────────────────
worker.on('active', (job) => {
    console.log(`[Worker] ⏳ Job ${job.id} is now active`);
});
worker.on('completed', (job) => {
    console.log(`[Worker] ✓ Job ${job.id} completed`);
});
worker.on('failed', (job, err) => {
    if (job) {
        console.error(`[Worker] ✗ Job ${job.id} failed (attempt ${job.attemptsMade}): ${err.message}`);
    }
    else {
        console.error(`[Worker] ✗ Unknown job failed:`, err);
    }
});
worker.on('error', (err) => {
    console.error('[Worker] Worker error:', err);
});
// ─── Graceful shutdown ────────────────────────────────────────────────────────
async function shutdown() {
    console.log('\n[Worker] 🛑 Shutdown signal received. Draining...');
    await worker.close();
    await redisConnection.quit();
    await database_1.prisma.$disconnect();
    console.log('[Worker] 👋 Goodbye.');
    process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
console.log(`[Worker] ✓ Listening for jobs on queue "${QUEUE_NAME}"...`);
