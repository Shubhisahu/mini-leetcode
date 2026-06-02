"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const queue_1 = require("../infra/queue");
const database_1 = require("@leetcode/database");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
// POST /api/submissions
router.post('/', auth_1.requireAuth, async (req, res) => {
    try {
        const { code, language, problemSlug } = req.body;
        const userId = req.user?.id;
        if (!code || !language || !problemSlug) {
            return res.status(400).json({ error: 'Missing required fields: code, language, problemSlug' });
        }
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        // 1. Get Problem
        const problem = await database_1.prisma.problem.findUnique({
            where: { slug: problemSlug }
        });
        if (!problem) {
            return res.status(404).json({ error: 'Problem not found' });
        }
        // 2. Get LanguageConfig
        const langConfig = await database_1.prisma.languageConfig.findUnique({
            where: { identifier: language }
        });
        if (!langConfig) {
            return res.status(404).json({ error: 'Language not supported' });
        }
        // 3. Create Submission in DB
        const submission = await database_1.prisma.submission.create({
            data: {
                userId,
                problemId: problem.id,
                languageId: langConfig.id,
                sourceCode: code,
                codeSizeBytes: Buffer.byteLength(code, 'utf8'),
                status: 'CREATED',
                problemVersion: problem.version,
            }
        });
        const jobPayload = {
            submissionId: submission.id,
            code,
            language,
            problemSlug,
            userId,
        };
        // Add the job to the Redis queue
        const job = await queue_1.submissionQueue.add('execute-code', jobPayload);
        // Update status to QUEUED once added to Redis
        await database_1.prisma.submission.update({
            where: { id: submission.id },
            data: { status: 'QUEUED' }
        });
        console.log(`[Queue] Added job ${job.id} for submission ${submission.id}`);
        // Return the submission ID so the frontend can poll for status later
        res.status(202).json({
            message: 'Submission queued successfully',
            submissionId: submission.id,
            jobId: job.id,
        });
    }
    catch (error) {
        console.error('Failed to queue submission:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});
// GET /api/submissions/:id
router.get('/:id', auth_1.requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.id;
        if (!userId)
            return res.status(401).json({ error: 'Unauthorized' });
        const submission = await database_1.prisma.submission.findUnique({
            where: { id },
            include: {
                judgeRuns: {
                    where: { isCanonical: true },
                    take: 1
                }
            }
        });
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }
        if (submission.userId !== userId) {
            return res.status(403).json({ error: 'Forbidden' });
        }
        const canonicalRun = submission.judgeRuns[0];
        res.status(200).json({
            id: submission.id,
            status: submission.status,
            verdict: canonicalRun?.verdict || null,
            passedTcCount: canonicalRun?.passedTcCount || 0,
            totalTcCount: canonicalRun?.totalTcCount || 0,
            peakTimeMs: canonicalRun?.peakTimeMs || null,
            // Serialize BigInt if present
            peakMemoryBytes: canonicalRun?.peakMemoryBytes ? canonicalRun.peakMemoryBytes.toString() : null,
            compileOutput: canonicalRun?.compileOutput || null,
            stdoutTruncated: canonicalRun?.stdoutTruncated || null,
            stderrTruncated: canonicalRun?.stderrTruncated || null,
        });
    }
    catch (error) {
        console.error('Failed to fetch submission:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});
exports.default = router;
