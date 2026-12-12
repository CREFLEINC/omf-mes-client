import { execFile } from 'node:child_process';

import type { RawPrintJob } from './raw-print';

export type RunCommand = (file: string, args: readonly string[]) => Promise<string>;

export const LP_DELIVERY_TIMEOUT_MS = 20_000;

const POLL_MS = 400;

const COMMAND_TIMEOUT_MS = 10_000;

export function buildLpArgs({ dataPath, deviceName, jobName }: RawPrintJob): string[] {
  const name = deviceName?.trim() ?? '';

  return [...(name === '' ? [] : ['-d', name]), '-t', jobName, '-o', 'raw', dataPath];
}

export function parseLpJobId(stdout: string): string | null {
  return /([^\s/#()]+-\d+)\s*\(/.exec(stdout)?.[1] ?? null;
}

export function listsJob(listing: string, jobId: string): boolean {
  return listing.split('\n').some((line) => line.trim().split(/\s+/)[0] === jobId);
}

export function lpFailureReason({
  stderr,
  killed,
  message,
}: {
  stderr: string;
  killed: boolean;
  message: string;
}): string {
  if (stderr.trim() !== '') return stderr.trim();
  if (killed) return '프린터 대기열이 응답하지 않아 인쇄를 끊었다';

  return message;
}

export const runCupsCommand: RunCommand = (file, args) =>
  new Promise<string>((resolve, reject) => {
    execFile(
      file,
      [...args],
      {
        timeout: COMMAND_TIMEOUT_MS,
        killSignal: 'SIGKILL',
        env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
      },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve(stdout);
          return;
        }

        reject(
          new Error(
            lpFailureReason({ stderr, killed: error.killed === true, message: error.message }),
          ),
        );
      },
    );
  });

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export async function sendWithLp(
  job: RawPrintJob,
  run: RunCommand = runCupsCommand,
  { timeoutMs = LP_DELIVERY_TIMEOUT_MS, pollMs = POLL_MS } = {},
): Promise<void> {
  const jobId = parseLpJobId(await run('lp', buildLpArgs(job)));

  if (jobId === null) throw new Error('인쇄 작업 번호를 받지 못했다 — 대기열을 확인하세요');

  const deadline = Date.now() + timeoutMs;

  for (;;) {
    if (!listsJob(await run('lpstat', ['-W', 'not-completed', '-o']), jobId)) break;

    if (Date.now() >= deadline) {
      await run('cancel', [jobId]).catch(() => undefined);
      throw new Error(
        `프린터가 응답하지 않아 인쇄를 취소했다(${jobId}) — 프린터 전원과 연결을 확인하세요`,
      );
    }

    await wait(pollMs);
  }

  if (!listsJob(await run('lpstat', ['-W', 'completed', '-o']), jobId)) {
    throw new Error(`인쇄 작업이 끝나지 않고 사라졌다(${jobId}) — 취소되었거나 중단되었다`);
  }
}
