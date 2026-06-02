/**
 * docker-runner.ts
 *
 * Low-level wrapper around the Docker CLI.
 * Mounts a temp directory as /sandbox and runs a shell command inside.
 * Input is provided via /sandbox/input.txt which is written by the caller.
 */

import { spawn } from 'child_process';

export interface RunResult {
  stdout:     string;
  stderr:     string;
  exitCode:   number;
  wallTimeMs: number;
  timedOut:   boolean;
}

/**
 * Convert a Windows host path to the Docker volume mount format.
 *   C:\Users\foo\bar  →  /c/Users/foo/bar
 * On Linux/macOS this is a no-op.
 */
export function toDockerPath(hostPath: string): string {
  if (process.platform === 'win32') {
    return '/' + hostPath
      .replace(/\\/g, '/')
      .replace(/^([A-Za-z]):\//,
        (_: string, letter: string) => `${letter.toLowerCase()}/`);
  }
  return hostPath;
}

/**
 * Run a shell command inside a Docker container and capture stdout/stderr.
 *
 * @param image      Docker image
 * @param shellCmd   Command passed to `sh -c` inside the container
 * @param hostDir    Host directory mounted as /sandbox (read-write)
 * @param memoryMb   Memory limit in MB
 * @param timeoutMs  Wall-clock kill timeout
 */
export async function runInDocker(
  image:     string,
  shellCmd:  string,
  hostDir:   string,
  memoryMb:  number,
  timeoutMs: number,
): Promise<RunResult> {
  const dockerPath = toDockerPath(hostDir);

  const args = [
    'run', '--rm',
    '-v', `${dockerPath}:/sandbox`,
    '--network', 'none',
    '--memory', `${memoryMb}m`,
    '--memory-swap', `${memoryMb}m`,
    '--cpus', '1',
    // Note: no --user flag — running as root inside container is fine
    // since Docker itself provides isolation.
    image,
    'sh', '-c', shellCmd,
  ];

  return new Promise<RunResult>((resolve) => {
    const startTime = Date.now();
    let stdout   = '';
    let stderr   = '';
    let timedOut = false;

    const proc = spawn('docker', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env:   process.env,   // pass real env so Docker CLI works correctly
    });

    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 1_048_576) {   // 1 MB cap
        stdout = stdout.substring(0, 1_048_576);
        proc.kill('SIGKILL');
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 512_000) {
        stderr = stderr.substring(0, 512_000);
      }
    });

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
    }, timeoutMs);

    proc.on('close', (code: number | null) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 1, wallTimeMs: Date.now() - startTime, timedOut });
    });

    proc.on('error', (err: Error) => {
      clearTimeout(timer);
      resolve({ stdout: '', stderr: `Docker spawn error: ${err.message}`, exitCode: 1, wallTimeMs: Date.now() - startTime, timedOut: false });
    });
  });
}
