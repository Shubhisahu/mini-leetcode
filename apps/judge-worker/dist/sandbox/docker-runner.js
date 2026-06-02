"use strict";
/**
 * docker-runner.ts
 *
 * Low-level wrapper around the Docker CLI.
 * Uses child_process.spawn to run `docker` commands so we need
 * zero extra npm dependencies — just Node.js built-ins.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.toDockerPath = toDockerPath;
exports.runInDocker = runInDocker;
const child_process_1 = require("child_process");
/**
 * Convert a Windows host path to the Docker volume mount format.
 *   C:\Users\foo\bar  →  /c/Users/foo/bar
 * On Linux/macOS this is a no-op.
 */
function toDockerPath(hostPath) {
    if (process.platform === 'win32') {
        return '/' + hostPath
            .replace(/\\/g, '/')
            .replace(/^([A-Za-z]):\//, (_, letter) => `${letter.toLowerCase()}/`);
    }
    return hostPath;
}
/**
 * Run a `docker run --rm` command and capture stdout / stderr.
 *
 * @param image         Docker image to use
 * @param shellCmd      Shell command to run inside the container (passed to `sh -c`)
 * @param hostDir       Absolute path on the host to mount as /sandbox (read-write)
 * @param memoryMb      Container memory limit in MB (also disables swap)
 * @param timeoutMs     Wall-clock timeout. Container is killed if exceeded.
 */
async function runInDocker(image, shellCmd, hostDir, memoryMb, timeoutMs) {
    const dockerMountPath = toDockerPath(hostDir);
    const args = [
        'run', '--rm',
        // Volume mount: host dir → /sandbox inside container
        '-v', `${dockerMountPath}:/sandbox`,
        // Network isolation — no internet access
        '--network', 'none',
        // Memory limit + disable swap (memory-swap == memory → no swap)
        '--memory', `${memoryMb}m`,
        '--memory-swap', `${memoryMb}m`,
        // CPU throttle to 1 core
        '--cpus', '1',
        // Use a non-root user where available (security)
        '--user', '1000:1000',
        image,
        'sh', '-c', shellCmd,
    ];
    return new Promise((resolve) => {
        const startTime = Date.now();
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const proc = (0, child_process_1.spawn)('docker', args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            // Don't inherit parent env — keep containers isolated
            env: {},
        });
        proc.stdout?.on('data', (chunk) => {
            stdout += chunk.toString('utf8');
            // Hard cap: don't accumulate more than 1 MB of output
            if (stdout.length > 1_048_576) {
                stdout = stdout.substring(0, 1_048_576);
                proc.kill('SIGKILL');
            }
        });
        proc.stderr?.on('data', (chunk) => {
            stderr += chunk.toString('utf8');
        });
        const timer = setTimeout(() => {
            timedOut = true;
            proc.kill('SIGKILL');
        }, timeoutMs);
        proc.on('close', (code) => {
            clearTimeout(timer);
            resolve({
                stdout,
                stderr,
                exitCode: code ?? 1,
                wallTimeMs: Date.now() - startTime,
                timedOut,
            });
        });
        proc.on('error', (err) => {
            clearTimeout(timer);
            resolve({
                stdout: '',
                stderr: `Docker spawn error: ${err.message}`,
                exitCode: 1,
                wallTimeMs: Date.now() - startTime,
                timedOut: false,
            });
        });
    });
}
