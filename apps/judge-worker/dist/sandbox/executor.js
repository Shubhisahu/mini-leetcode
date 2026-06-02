"use strict";
/**
 * executor.ts
 *
 * Real Docker-based code execution engine.
 *
 * Pipeline per submission:
 *   1. Fetch LanguageConfig + Problem + TestCases from DB
 *   2. Inject user code into driver template
 *   3. Write merged source file to a temp directory
 *   4. [COMPILE] Run docker container to compile (C++, Java)
 *      → COMPILATION_ERROR if non-zero exit
 *   5. [RUN] For each test case:
 *      a. Write inlineInput to input.txt in temp dir
 *      b. Run docker container: <runCmd> < input.txt
 *      c. Compare stdout (whitespace-normalised) to inlineOutput
 *      d. Classify verdict: ACCEPTED / WRONG_ANSWER / TLE / MLE / RE
 *      e. Fail-fast: stop on first failure
 *   6. Return JobResult with per-test-case details
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.executeCode = executeCode;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const os = __importStar(require("os"));
const database_1 = require("@leetcode/database");
const docker_runner_1 = require("./docker-runner");
const publisher_1 = require("../infra/publisher");
// Exit codes with special meanings
const EXIT_TIMEOUT = 124; // `timeout` command (TLE)
const EXIT_OOM = 137; // SIGKILL from Docker OOM
// Docker timeout padding on top of the effective time limit (for Docker overhead)
const DOCKER_OVERHEAD_MS = 10_000;
// Max output size we store (truncated for display in UI)
const STDOUT_TRUNCATE = 512;
const STDERR_TRUNCATE = 512;
// ─── Helpers ──────────────────────────────────────────────────────────────────
/** Normalise output for comparison: trim, normalise CRLF → LF, collapse trailing spaces per line */
function normaliseOutput(s) {
    return s
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(l => l.trimEnd())
        .join('\n')
        .trim();
}
/** Build the LangDescriptor from the DB LanguageConfig row */
function buildDescriptor(dbLang) {
    // Determine the canonical file name for each language
    const fileName = dbLang.identifier === 'java' ? 'Main.java'
        : `solution${dbLang.fileExtension}`;
    return {
        fileName,
        compileShellCmd: dbLang.compileCmd ?? null,
        runShellCmd: dbLang.runCmd,
        dockerImage: dbLang.dockerImage,
        timeMultiplier: dbLang.timeMultiplier,
        memoryMultiplier: dbLang.memoryMultiplier,
    };
}
/** Create a fresh temp directory for this execution */
function createTempDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'judge-'));
}
/** Best-effort cleanup of temp directory */
function cleanupTempDir(dir) {
    try {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    catch (e) {
        console.warn(`[Executor] Warning: failed to clean up temp dir ${dir}:`, e);
    }
}
/** Helper to build a SYSTEM_ERROR result */
function systemError(submissionId, totalTcCount, msg) {
    return {
        submissionId,
        verdict: 'SYSTEM_ERROR',
        executionTimeMs: 0,
        memoryKb: 0,
        errorMessage: msg,
        passedTcCount: 0,
        totalTcCount,
        testCaseResults: [],
    };
}
// ─── Status transition helper ─────────────────────────────────────────────────
/** Update submission status in DB AND push real-time update via Redis */
async function updateStatus(submissionId, status) {
    try {
        await database_1.prisma.submission.update({
            where: { id: submissionId },
            data: { status },
        });
        // Fire-and-forget real-time push
        (0, publisher_1.publishStatus)(submissionId, status).catch(() => { });
    }
    catch (e) {
        console.error(`[Executor] Failed to update status to ${status}:`, e);
    }
}
// ═══════════════════════════════════════════════════════════════════════════════
// MAIN EXECUTOR
// ═══════════════════════════════════════════════════════════════════════════════
async function executeCode(job) {
    console.log(`\n[Executor] ▶  submissionId=${job.submissionId} lang=${job.language} problem=${job.problemSlug}`);
    // ── 1. Mark submission ASSIGNED ────────────────────────────────────────────
    await updateStatus(job.submissionId, 'ASSIGNED');
    // ── 2. Fetch LanguageConfig from DB ────────────────────────────────────────
    const dbLang = await database_1.prisma.languageConfig.findUnique({
        where: { identifier: job.language },
    });
    if (!dbLang) {
        return systemError(job.submissionId, 0, `Unsupported language: ${job.language}`);
    }
    const lang = buildDescriptor(dbLang);
    // ── 3. Fetch Problem + TestCases ───────────────────────────────────────────
    const problem = await database_1.prisma.problem.findUnique({ where: { slug: job.problemSlug } });
    if (!problem) {
        return systemError(job.submissionId, 0, `Problem not found: ${job.problemSlug}`);
    }
    const testCases = await database_1.prisma.testCase.findMany({
        where: { problemId: problem.id },
        orderBy: { orderIndex: 'asc' },
    });
    if (testCases.length === 0) {
        return systemError(job.submissionId, 0, 'No test cases found for this problem');
    }
    // Filter to only test cases that have inline data
    const executableTcs = testCases.filter(tc => tc.inlineInput !== null && tc.inlineOutput !== null);
    if (executableTcs.length === 0) {
        return systemError(job.submissionId, testCases.length, 'Test cases have no inline data');
    }
    // ── 4. Build merged source (driver + user code) ────────────────────────────
    const starterCode = await database_1.prisma.starterCode.findUnique({
        where: {
            problemId_languageId: { problemId: problem.id, languageId: dbLang.id },
        },
    });
    let finalSource;
    if (starterCode?.driverTemplate && starterCode.driverTemplate.includes('{USER_CODE}')) {
        // ── Java: strip 'public' from class/interface declarations ──────────────
        // Our driver file is Main.java with 'public class Main'.
        // Java only allows one public top-level class per file, so user writing
        // 'public class Solution' would cause a compile error.
        let userCode = job.code;
        if (job.language === 'java') {
            userCode = userCode.replace(/\bpublic\s+(class|interface|enum|record)\s+/g, '$1 ');
        }
        finalSource = starterCode.driverTemplate.replace('{USER_CODE}', userCode);
        console.log(`[Executor] ✓ Injected user code into driver template (${lang.fileName})`);
    }
    else {
        // Fallback: run user code directly (no driver template)
        finalSource = job.code;
        console.log(`[Executor] ⚠ No driver template found — running user code directly`);
    }
    // ── 5. Create temp directory & write source file ───────────────────────────
    const tmpDir = createTempDir();
    console.log(`[Executor] Temp dir: ${tmpDir}`);
    try {
        const srcPath = path.join(tmpDir, lang.fileName);
        fs.writeFileSync(srcPath, finalSource, { encoding: 'utf8' });
        // Effective resource limits
        const effectiveTimeLimitMs = Math.ceil(problem.timeLimitMs * lang.timeMultiplier);
        const effectiveMemLimitMb = Math.ceil(problem.memoryLimitMb * lang.memoryMultiplier);
        const timeLimitSec = Math.ceil(effectiveTimeLimitMs / 1000);
        // ── 6. COMPILE PHASE (C++, Java) ─────────────────────────────────────────
        if (lang.compileShellCmd) {
            await updateStatus(job.submissionId, 'COMPILING');
            console.log(`[Executor] Compiling with: ${lang.compileShellCmd}`);
            const compileResult = await (0, docker_runner_1.runInDocker)(lang.dockerImage, lang.compileShellCmd, tmpDir, 512, // Give compiler more memory
            30_000);
            if (compileResult.exitCode !== 0) {
                const compileOutput = (compileResult.stderr || compileResult.stdout).substring(0, 2000);
                console.log(`[Executor] ✗ COMPILATION_ERROR:\n${compileOutput}`);
                return {
                    submissionId: job.submissionId,
                    verdict: 'COMPILATION_ERROR',
                    executionTimeMs: 0,
                    memoryKb: 0,
                    errorMessage: compileOutput,
                    passedTcCount: 0,
                    totalTcCount: executableTcs.length,
                    testCaseResults: [],
                };
            }
            console.log('[Executor] ✓ Compilation successful');
        }
        // ── 7. RUN PHASE — per test case ──────────────────────────────────────────
        await updateStatus(job.submissionId, 'RUNNING');
        const tcResults = [];
        let passedCount = 0;
        let peakTimeMs = 0;
        let finalVerdict = 'ACCEPTED';
        let firstFailedIndex;
        for (let i = 0; i < executableTcs.length; i++) {
            const tc = executableTcs[i];
            // Write test case input to file
            const inputPath = path.join(tmpDir, 'input.txt');
            fs.writeFileSync(inputPath, tc.inlineInput, { encoding: 'utf8' });
            // Build the shell command: timeout <T> <runCmd> < /sandbox/input.txt
            // Pipe stderr to stdout so we can capture it
            const shellCmd = `timeout ${timeLimitSec} ${lang.runShellCmd} < /sandbox/input.txt 2>/sandbox/stderr.txt; EXIT_CODE=$?; cat /sandbox/stderr.txt >&2; exit $EXIT_CODE`;
            console.log(`[Executor] Test case ${i + 1}/${executableTcs.length} ...`);
            const runResult = await (0, docker_runner_1.runInDocker)(lang.dockerImage, shellCmd, tmpDir, effectiveMemLimitMb, effectiveTimeLimitMs + DOCKER_OVERHEAD_MS);
            peakTimeMs = Math.max(peakTimeMs, runResult.wallTimeMs);
            // Classify verdict
            let tcVerdict;
            if (runResult.timedOut || runResult.exitCode === EXIT_TIMEOUT) {
                tcVerdict = 'TIME_LIMIT_EXCEEDED';
            }
            else if (runResult.exitCode === EXIT_OOM) {
                tcVerdict = 'MEMORY_LIMIT_EXCEEDED';
            }
            else if (runResult.exitCode !== 0) {
                tcVerdict = 'RUNTIME_ERROR';
            }
            else {
                // Compare output
                const actualOutput = normaliseOutput(runResult.stdout);
                const expectedOutput = normaliseOutput(tc.inlineOutput);
                if (actualOutput === expectedOutput) {
                    tcVerdict = 'ACCEPTED';
                    passedCount++;
                }
                else {
                    tcVerdict = 'WRONG_ANSWER';
                    console.log(`[Executor] WA: expected="${expectedOutput}" got="${actualOutput}"`);
                }
            }
            tcResults.push({
                testCaseId: tc.id,
                verdict: tcVerdict,
                timeMs: runResult.wallTimeMs,
                memoryBytes: 0, // accurate memory tracking requires docker stats; deferred
                stdoutTruncated: runResult.stdout.substring(0, STDOUT_TRUNCATE),
                stderrTruncated: runResult.stderr.substring(0, STDERR_TRUNCATE),
            });
            console.log(`[Executor] TC ${i + 1}: ${tcVerdict} (${runResult.wallTimeMs}ms)`);
            // Fail-fast: stop on first non-AC result
            if (tcVerdict !== 'ACCEPTED') {
                finalVerdict = tcVerdict;
                firstFailedIndex = i;
                break;
            }
        }
        const errorTcResult = tcResults.find(r => r.verdict !== 'ACCEPTED');
        const errorMsg = errorTcResult?.stderrTruncated || undefined;
        await updateStatus(job.submissionId, 'EVALUATING');
        console.log(`[Executor] ✓ Done: verdict=${finalVerdict} passed=${passedCount}/${executableTcs.length} peakTime=${peakTimeMs}ms`);
        return {
            submissionId: job.submissionId,
            verdict: finalVerdict,
            executionTimeMs: peakTimeMs,
            memoryKb: 0,
            errorMessage: errorMsg,
            passedTcCount: passedCount,
            totalTcCount: executableTcs.length,
            firstFailedTcIndex: firstFailedIndex,
            testCaseResults: tcResults,
        };
    }
    finally {
        cleanupTempDir(tmpDir);
    }
}
