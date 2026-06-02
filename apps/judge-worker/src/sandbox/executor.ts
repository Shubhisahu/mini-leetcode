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

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { prisma } from '@leetcode/database';
import { JobPayload, JobResult, TestCaseRunResult, ExecutionVerdict } from '@leetcode/types';
import { runInDocker } from './docker-runner';
import { publishStatus } from '../infra/publisher';

// ─── Internal language descriptor ─────────────────────────────────────────────
interface LangDescriptor {
  /** File name to write inside the sandbox (e.g. solution.py, solution.cpp, Main.java) */
  fileName: string;
  /**
   * Shell command to compile. NULL for interpreted languages.
   * Runs inside docker BEFORE test-case execution.
   * Uses /sandbox/ paths.
   */
  compileShellCmd: string | null;
  /**
   * Shell command to run the solution.
   * stdin is redirected from /sandbox/input.txt by the executor.
   */
  runShellCmd: string;
  /** Docker image to use for this language */
  dockerImage: string;
  /** Time multiplier from DB, applied on top of problem's base limit */
  timeMultiplier: number;
  /** Memory multiplier from DB */
  memoryMultiplier: number;
}

// Exit codes with special meanings
const EXIT_TIMEOUT = 124;   // `timeout` command (TLE)
const EXIT_OOM    = 137;    // SIGKILL from Docker OOM

// Docker timeout padding on top of the effective time limit (for Docker overhead)
const DOCKER_OVERHEAD_MS = 10_000;

// Max output size we store (truncated for display in UI)
const STDOUT_TRUNCATE = 512;
const STDERR_TRUNCATE = 512;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Normalise output for comparison: trim, normalise CRLF → LF, collapse trailing spaces per line */
function normaliseOutput(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(l => l.trimEnd())
    .join('\n')
    .trim();
}

/** Build the LangDescriptor from the DB LanguageConfig row */
function buildDescriptor(dbLang: {
  identifier: string;
  fileExtension: string;
  compileCmd: string | null;
  runCmd: string;
  dockerImage: string;
  timeMultiplier: number;
  memoryMultiplier: number;
}): LangDescriptor {
  // Determine the canonical file name for each language
  const fileName = dbLang.identifier === 'java' ? 'Main.java'
    : `solution${dbLang.fileExtension}`;

  return {
    fileName,
    compileShellCmd: dbLang.compileCmd ?? null,
    runShellCmd:     dbLang.runCmd,
    dockerImage:     dbLang.dockerImage,
    timeMultiplier:  dbLang.timeMultiplier,
    memoryMultiplier: dbLang.memoryMultiplier,
  };
}

/** Create a fresh temp directory for this execution */
function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'judge-'));
}

/** Best-effort cleanup of temp directory */
function cleanupTempDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    console.warn(`[Executor] Warning: failed to clean up temp dir ${dir}:`, e);
  }
}

/** Helper to build a SYSTEM_ERROR result */
function systemError(submissionId: string, totalTcCount: number, msg: string): JobResult {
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
async function updateStatus(submissionId: string, status: string): Promise<void> {
  try {
    await (prisma.submission as any).update({
      where: { id: submissionId },
      data: { status },
    });
    // Fire-and-forget real-time push
    publishStatus(submissionId, status).catch(() => {});
  } catch (e) {
    console.error(`[Executor] Failed to update status to ${status}:`, e);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN EXECUTOR
// ═══════════════════════════════════════════════════════════════════════════════
export async function executeCode(job: JobPayload): Promise<JobResult> {
  console.log(`\n[Executor] ▶  submissionId=${job.submissionId} lang=${job.language} problem=${job.problemSlug}`);

  // ── 1. Mark submission ASSIGNED ────────────────────────────────────────────
  await updateStatus(job.submissionId, 'ASSIGNED');

  // ── 2. Fetch LanguageConfig from DB ────────────────────────────────────────
  const dbLang = await prisma.languageConfig.findUnique({
    where: { identifier: job.language },
  });
  if (!dbLang) {
    return systemError(job.submissionId, 0, `Unsupported language: ${job.language}`);
  }
  const lang = buildDescriptor(dbLang);

  // ── 3. Fetch Problem + TestCases ───────────────────────────────────────────
  const problem = await prisma.problem.findUnique({ where: { slug: job.problemSlug } });
  if (!problem) {
    return systemError(job.submissionId, 0, `Problem not found: ${job.problemSlug}`);
  }

  const testCases = await prisma.testCase.findMany({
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
  const starterCode = await prisma.starterCode.findUnique({
    where: {
      problemId_languageId: { problemId: problem.id, languageId: dbLang.id },
    },
  });

  let finalSource: string;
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
  } else {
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
    const effectiveTimeLimitMs  = Math.ceil(problem.timeLimitMs  * lang.timeMultiplier);
    const effectiveMemLimitMb   = Math.ceil(problem.memoryLimitMb * lang.memoryMultiplier);
    const timeLimitSec          = Math.ceil(effectiveTimeLimitMs / 1000);

    // ── 6. COMPILE PHASE (C++, Java) ─────────────────────────────────────────
    if (lang.compileShellCmd) {
      await updateStatus(job.submissionId, 'COMPILING');
      console.log(`[Executor] Compiling with: ${lang.compileShellCmd}`);

      const compileResult = await runInDocker(
        lang.dockerImage,
        lang.compileShellCmd,
        tmpDir,
        512,
        30_000,
      );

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

    const tcResults: TestCaseRunResult[] = [];
    let passedCount       = 0;
    let peakTimeMs        = 0;
    let finalVerdict: ExecutionVerdict = 'ACCEPTED';
    let firstFailedIndex: number | undefined;

    for (let i = 0; i < executableTcs.length; i++) {
      const tc = executableTcs[i];

      // Write test case input to /sandbox/input.txt (mounted from tmpDir)
      const inputPath = path.join(tmpDir, 'input.txt');
      fs.writeFileSync(inputPath, tc.inlineInput!, { encoding: 'utf8' });

      // Shell: redirect input.txt to stdin; capture stderr directly via proc.stderr
      const shellCmd = `timeout ${timeLimitSec} ${lang.runShellCmd} < /sandbox/input.txt`;

      console.log(`[Executor] Test case ${i + 1}/${executableTcs.length} ...`);

      const runResult = await runInDocker(
        lang.dockerImage,
        shellCmd,
        tmpDir,
        effectiveMemLimitMb,
        effectiveTimeLimitMs + DOCKER_OVERHEAD_MS,
      );

      peakTimeMs = Math.max(peakTimeMs, runResult.wallTimeMs);

      // Classify verdict
      let tcVerdict: ExecutionVerdict;

      if (runResult.timedOut || runResult.exitCode === EXIT_TIMEOUT) {
        tcVerdict = 'TIME_LIMIT_EXCEEDED';
      } else if (runResult.exitCode === EXIT_OOM) {
        tcVerdict = 'MEMORY_LIMIT_EXCEEDED';
      } else if (runResult.exitCode !== 0) {
        tcVerdict = 'RUNTIME_ERROR';
      } else {
        // Compare output
        const actualOutput   = normaliseOutput(runResult.stdout);
        const expectedOutput = normaliseOutput(tc.inlineOutput!);

        if (actualOutput === expectedOutput) {
          tcVerdict = 'ACCEPTED';
          passedCount++;
        } else {
          tcVerdict = 'WRONG_ANSWER';
          console.log(`[Executor] WA: expected="${expectedOutput}" got="${actualOutput}"`);
        }
      }

      tcResults.push({
        testCaseId:      tc.id,
        verdict:         tcVerdict,
        timeMs:          runResult.wallTimeMs,
        memoryBytes:     0,   // accurate memory tracking requires docker stats; deferred
        stdoutTruncated: runResult.stdout.substring(0, STDOUT_TRUNCATE),
        stderrTruncated: runResult.stderr.substring(0, STDERR_TRUNCATE),
      });

      console.log(`[Executor] TC ${i + 1}: ${tcVerdict} (${runResult.wallTimeMs}ms)`);

      // Fail-fast: stop on first non-AC result
      if (tcVerdict !== 'ACCEPTED') {
        finalVerdict   = tcVerdict;
        firstFailedIndex = i;
        break;
      }
    }

    const errorTcResult = tcResults.find(r => r.verdict !== 'ACCEPTED');
    const errorMsg = errorTcResult?.stderrTruncated || undefined;

    await updateStatus(job.submissionId, 'EVALUATING');

    console.log(`[Executor] ✓ Done: verdict=${finalVerdict} passed=${passedCount}/${executableTcs.length} peakTime=${peakTimeMs}ms`);

    return {
      submissionId:      job.submissionId,
      verdict:           finalVerdict,
      executionTimeMs:   peakTimeMs,
      memoryKb:          0,
      errorMessage:      errorMsg,
      passedTcCount:     passedCount,
      totalTcCount:      executableTcs.length,
      firstFailedTcIndex: firstFailedIndex,
      testCaseResults:   tcResults,
    };

  } finally {
    cleanupTempDir(tmpDir);
  }
}
