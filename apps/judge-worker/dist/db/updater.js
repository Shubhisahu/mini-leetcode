"use strict";
/**
 * updater.ts
 *
 * Saves the final execution result to the database.
 *
 * Transaction sequence (CANONICAL VERDICT GUARANTEE):
 *   1. Mark all existing canonical JudgeRuns for this submission as non-canonical
 *   2. Insert new canonical JudgeRun
 *   3. Insert TestCaseResult rows (one per test case executed)
 *   4. Update Submission.status to the final verdict
 *   5. If ACCEPTED and not previously solved, award XP and increment problemsSolved
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveVerdictToDatabase = saveVerdictToDatabase;
const database_1 = require("@leetcode/database");
const publisher_1 = require("../infra/publisher");
async function saveVerdictToDatabase(result, problemSlug, userId) {
    console.log(`[DB Updater] Saving verdict=${result.verdict} for submission=${result.submissionId}` +
        ` (${result.passedTcCount}/${result.totalTcCount} TCs passed)`);
    try {
        await database_1.prisma.$transaction(async (tx) => {
            // ── 1. Determine next executionGeneration ─────────────────────────────
            const lastRun = await tx.judgeRun.findFirst({
                where: { submissionId: result.submissionId },
                orderBy: { executionGeneration: 'desc' },
                select: { executionGeneration: true },
            });
            const nextGen = (lastRun?.executionGeneration ?? 0) + 1;
            // ── 2. Mark previous canonical run(s) as non-canonical ───────────────
            await tx.judgeRun.updateMany({
                where: { submissionId: result.submissionId, isCanonical: true },
                data: { isCanonical: false },
            });
            // ── 3. Insert new canonical JudgeRun ─────────────────────────────────
            const judgeRun = await tx.judgeRun.create({
                data: {
                    submissionId: result.submissionId,
                    executionGeneration: nextGen,
                    workerId: process.env.WORKER_ID ?? 'worker-local-1',
                    verdict: result.verdict,
                    peakTimeMs: result.executionTimeMs,
                    peakMemoryBytes: result.memoryKb ? BigInt(result.memoryKb * 1024) : null,
                    passedTcCount: result.passedTcCount,
                    totalTcCount: result.totalTcCount,
                    firstFailedTcIndex: result.firstFailedTcIndex ?? null,
                    compileOutput: result.verdict === 'COMPILATION_ERROR'
                        ? (result.errorMessage ?? null)
                        : null,
                    stderrTruncated: result.verdict !== 'COMPILATION_ERROR'
                        ? (result.errorMessage?.substring(0, 512) ?? null)
                        : null,
                    isCanonical: true,
                    triggeredBy: 'USER_SUBMIT',
                    startedAt: new Date(Date.now() - result.executionTimeMs),
                    completedAt: new Date(),
                },
            });
            // ── 4. Insert TestCaseResult rows ─────────────────────────────────────
            if (result.testCaseResults.length > 0) {
                await tx.testCaseResult.createMany({
                    data: result.testCaseResults.map(tcr => ({
                        judgeRunId: judgeRun.id,
                        testCaseId: tcr.testCaseId,
                        verdict: tcr.verdict,
                        timeMs: tcr.timeMs,
                        memoryBytes: tcr.memoryBytes ? BigInt(tcr.memoryBytes) : null,
                        stdoutTruncated: tcr.stdoutTruncated ?? null,
                        stderrTruncated: tcr.stderrTruncated ?? null,
                    })),
                });
            }
            // ── 5. Update Submission.status (denormalised) ────────────────────────
            await tx.submission.update({
                where: { id: result.submissionId },
                data: { status: result.verdict },
            });
            // ── 6. Award XP on first-time ACCEPTED ───────────────────────────────
            if (result.verdict === 'ACCEPTED') {
                const problem = await tx.problem.findUnique({
                    where: { slug: problemSlug },
                    select: { id: true, xpReward: true },
                });
                if (problem) {
                    // Check idempotency via UserSolvedProblem
                    const alreadySolved = await tx.userSolvedProblem.findUnique({
                        where: { userId_problemId: { userId, problemId: problem.id } },
                    });
                    if (!alreadySolved) {
                        await tx.userSolvedProblem.create({
                            data: {
                                userId,
                                problemId: problem.id,
                                submissionId: result.submissionId,
                            },
                        });
                        await tx.user.update({
                            where: { id: userId },
                            data: {
                                xp: { increment: problem.xpReward },
                                problemsSolved: { increment: 1 },
                            },
                        });
                        console.log(`[DB Updater] ✓ Awarded ${problem.xpReward} XP to user ${userId}`);
                    }
                }
            }
        });
        console.log(`[DB Updater] ✓ Transaction committed for submission ${result.submissionId}`);
        // ── Publish final verdict to Redis → Socket.io → Browser ─────────────────
        await (0, publisher_1.publishVerdict)(result.submissionId, {
            status: result.verdict,
            verdict: result.verdict,
            passedTcCount: result.passedTcCount,
            totalTcCount: result.totalTcCount,
            peakTimeMs: result.executionTimeMs || null,
            peakMemoryBytes: result.memoryKb ? (result.memoryKb * 1024).toString() : null,
            compileOutput: result.verdict === 'COMPILATION_ERROR' ? (result.errorMessage ?? null) : null,
            stderrTruncated: result.verdict !== 'COMPILATION_ERROR' ? (result.errorMessage?.substring(0, 512) ?? null) : null,
            stdoutTruncated: null,
        }).catch((e) => console.warn('[DB Updater] Failed to publish verdict:', e));
    }
    catch (error) {
        console.error(`[DB Updater] ✗ Transaction failed for submission ${result.submissionId}:`, error);
        // Attempt to at least mark submission as SYSTEM_ERROR so it's not stuck in RUNNING
        try {
            await database_1.prisma.submission.update({
                where: { id: result.submissionId },
                data: { status: 'SYSTEM_ERROR' },
            });
        }
        catch (_) {
            // Best-effort — ignore secondary failure
        }
        throw error;
    }
}
