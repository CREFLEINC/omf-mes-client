/**
 * 맥의 원시 바이트 전송 — **CUPS 대기열에 `lp -o raw` 로 바이트를 그대로 넣는다**(사용자 지시 2026-12-07).
 *
 * ⭐ **왜 있는가.** 라벨은 대기열의 RAW 자리로만 나간다(`raw-print`). 그 길이 Windows 전용이라 맥에서
 *    셸을 띄우면 실제 프린터가 붙어 있어도 발행이 늘 「인쇄 안 됨」으로 끝났다. 같은 TSPL 바이트를
 *    `lp -o raw` 로 넣으면 랜 · USB 라벨 프린터에서 그대로 찍힌다(TSC TH240 실측 2026-12-07).
 *
 * ⭐ **현장 단말은 그대로 Windows 길이다.** 이 파일은 맥에서만 쓴다 — 개발 · 검증 기계에서 실서버 자료로
 *    종이까지 확인하려는 것이다.
 *
 * ⛔ **여기서도 바이트를 해석하지 않는다.** `-o raw` 를 빼면 CUPS 가 드라이버(PostScript 등)로 그림을
 *    다시 그려 TSPL 명령이 글자로 찍히거나 백지가 나온다.
 *
 * ⛔ **대기열에 넣은 것을 인쇄 성공으로 치지 않는다**(사용자 지적 2026-12-07 「대기열에 들어가기만 해도 출력된
 *    것으로 처리」). `lp` 는 넣자마자 성공으로 끝난다 — 프린터가 꺼져 있어도 그렇다. 그래서 작업이 프린터로
 *    **다 넘어가(CUPS `completed`)** 때까지 기다리고, 시간 안에 안 넘어가면 작업을 지우고 실패로 돌려준다.
 * ⚠ `completed` 는 바이트가 프린터에 닿았다는 뜻까지다 — 용지 · 리본이 떨어진 것은 프린터가 받은 뒤의 일이라
 *    여기서 알 수 없다.
 */
import { execFile } from 'node:child_process';

import type { RawPrintJob } from './raw-print';

/** 명령 하나를 돌려 표준 출력을 받는다. 시험에서 갈아 끼운다. */
export type RunCommand = (file: string, args: readonly string[]) => Promise<string>;

/** 프린터로 다 넘어가기를 기다리는 상한. 라벨 열 장 묶음도 몇 초면 넘어간다. */
export const LP_DELIVERY_TIMEOUT_MS = 20_000;

const POLL_MS = 400;

/** 한 명령의 상한 — 대기열에 넣거나 묻기만 하므로 길 까닭이 없다. */
const COMMAND_TIMEOUT_MS = 10_000;

/**
 * `lp` 에 넘길 인자. 프린터 이름이 없으면 `-d` 를 빼 CUPS 기본 프린터로 보낸다.
 *
 * ⚠ 이름은 CUPS 대기열 이름(`lpstat -p` 의 것, 예: `TSC_TH240_LAN`)이어야 한다 — Electron 의 프린터 목록이
 *   주는 `name` 이 그것이다. 화면에 보이는 설명(`displayName`)으로는 보낼 수 없다.
 */
export function buildLpArgs({ dataPath, deviceName, jobName }: RawPrintJob): string[] {
  const name = deviceName?.trim() ?? '';

  return [...(name === '' ? [] : ['-d', name]), '-t', jobName, '-o', 'raw', dataPath];
}

/**
 * `lp` 가 알려 준 작업 번호(`TSC_TH240_LAN-293`). 못 읽으면 `null`.
 *
 * ⚠ **말투에 기대지 않는다.** macOS 의 `lp` 는 `LC_ALL=C` 를 줘도 시스템 언어로 답한다 —
 *   영문 「request id is X-293 (1 file(s))」 · 한국어 「요청 id는 X-293(1개의 파일)」(실측 2026-12-07).
 *   두 말 모두 «대기열 이름-번호» 바로 뒤에 여는 괄호가 온다. 대기열 이름에는 빈칸 · `/` · `#` 이 들 수 없다(CUPS).
 */
export function parseLpJobId(stdout: string): string | null {
  return /([^\s/#()]+-\d+)\s*\(/.exec(stdout)?.[1] ?? null;
}

/** `lpstat -W …` 목록에 그 작업이 있는가 — 줄 첫 낱말이 작업 번호다. */
export function listsJob(listing: string, jobId: string): boolean {
  return listing.split('\n').some((line) => line.trim().split(/\s+/)[0] === jobId);
}

/** 실패 사유 — 명령이 말한 것이 먼저, 시간에 걸려 끊었으면 그렇다고 말한다. */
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

/** CUPS 명령을 돌린다. 영문을 청하지만(`LC_ALL=C`) macOS 는 무시하기도 한다 — 출력은 말투에 기대지 않고 읽는다. */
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

/**
 * 바이트를 CUPS 대기열에 넣고 **프린터로 다 넘어갈 때까지** 기다린다. 못 넘어가면 사유로 던진다.
 *
 * - 시간 안에 안 넘어가면(프린터 꺼짐 · 선 빠짐 · 대기열 멈춤) 작업을 지운다 — 남겨 두면 프린터가 살아난 뒤
 *   «실패로 보고한 라벨»이 뒤늦게 나와 같은 LOT 의 라벨이 두 장 돈다.
 * - 끝난 목록에도 없으면 누군가 지웠거나 CUPS 가 중단한 것이다 — 그것도 실패다.
 */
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
