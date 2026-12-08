import { describe, expect, it } from 'vitest';

import {
  buildLpArgs,
  listsJob,
  lpFailureReason,
  parseLpJobId,
  sendWithLp,
  type RunCommand,
} from './mac-raw-print';

const JOB = { dataPath: '/tmp/a.prn', deviceName: 'TSC_TH240_LAN', jobName: 'OMF 라벨' };

describe('buildLpArgs', () => {
  it('고른 프린터로 RAW 로 보낸다', () => {
    expect(buildLpArgs(JOB)).toEqual([
      '-d',
      'TSC_TH240_LAN',
      '-t',
      'OMF 라벨',
      '-o',
      'raw',
      '/tmp/a.prn',
    ]);
  });

  it('프린터 이름이 없거나 비었으면 -d 를 빼 기본 프린터로 보낸다', () => {
    expect(buildLpArgs({ dataPath: '/tmp/a.prn', jobName: 'OMF 라벨' })).toEqual([
      '-t',
      'OMF 라벨',
      '-o',
      'raw',
      '/tmp/a.prn',
    ]);
    expect(buildLpArgs({ dataPath: '/tmp/a.prn', deviceName: '  ', jobName: 'x' })).not.toContain(
      '-d',
    );
  });
});

describe('parseLpJobId · listsJob', () => {
  it('lp 의 영문 · 한국어 답에서 작업 번호를 읽는다', () => {
    expect(parseLpJobId('request id is TSC_TH240_LAN-293 (1 file(s))\n')).toBe('TSC_TH240_LAN-293');
    expect(parseLpJobId('요청 id는 TSC_TH240_LAN-293(1개의 파일)\n')).toBe('TSC_TH240_LAN-293');
    expect(parseLpJobId('')).toBeNull();
  });

  it('목록 줄의 첫 낱말이 작업 번호와 같을 때만 있다고 본다', () => {
    const listing =
      'TSC_TH240_LAN-2930      woojushin         1024   Mon Dec  7 17:46:46 2026\n' +
      'TSC_TH240_LAN-293       woojushin         1024   Mon Dec  7 17:46:46 2026\n';

    expect(listsJob(listing, 'TSC_TH240_LAN-293')).toBe(true);
    expect(listsJob(listing, 'TSC_TH240_LAN-29')).toBe(false);
  });
});

describe('lpFailureReason', () => {
  it('명령이 말한 사유가 먼저다', () => {
    expect(
      lpFailureReason({
        stderr: 'lp: 대상이 없습니다\n',
        killed: false,
        message: 'Command failed',
      }),
    ).toBe('lp: 대상이 없습니다');
  });

  it('시간에 걸려 끊었으면 그렇다고 말한다', () => {
    expect(lpFailureReason({ stderr: '', killed: true, message: 'Command failed' })).toBe(
      '프린터 대기열이 응답하지 않아 인쇄를 끊었다',
    );
  });

  it('둘 다 없으면 오류 문장을 그대로 쓴다', () => {
    expect(lpFailureReason({ stderr: '', killed: false, message: 'spawn lp ENOENT' })).toBe(
      'spawn lp ENOENT',
    );
  });
});

describe('sendWithLp', () => {
  const ID = 'TSC_TH240_LAN-300';
  const LINE = `${ID}       woojushin         1024   Mon Dec  7 18:00:00 2026\n`;

  /** 대기 목록에 `pendingPolls` 번 보였다가 빠지는 가짜 CUPS. */
  const fakeCups = (
    pendingPolls: number,
    completed: boolean,
  ): { run: RunCommand; calls: string[][] } => {
    const calls: string[][] = [];
    let polls = 0;
    const run: RunCommand = (file, args) => {
      calls.push([file, ...args]);
      if (file === 'lp') return Promise.resolve(`request id is ${ID} (1 file(s))\n`);
      if (file === 'cancel') return Promise.resolve('');
      if (args.includes('not-completed')) {
        polls += 1;
        return Promise.resolve(polls <= pendingPolls ? LINE : '');
      }
      return Promise.resolve(completed ? LINE : '');
    };

    return { run, calls };
  };

  it('프린터로 다 넘어갈 때까지 기다린 뒤 끝난다', async () => {
    const { run, calls } = fakeCups(2, true);

    await expect(sendWithLp(JOB, run, { pollMs: 0 })).resolves.toBeUndefined();
    expect(calls.filter(([, , state]) => state === 'not-completed')).toHaveLength(3);
    expect(calls.some(([file]) => file === 'cancel')).toBe(false);
  });

  it('시간 안에 안 넘어가면 작업을 지우고 실패한다 — 대기열에 넣은 것을 성공으로 치지 않는다', async () => {
    const { run, calls } = fakeCups(Number.POSITIVE_INFINITY, false);

    await expect(sendWithLp(JOB, run, { timeoutMs: 0, pollMs: 0 })).rejects.toThrow(
      '프린터가 응답하지 않아 인쇄를 취소했다',
    );
    expect(calls).toContainEqual(['cancel', ID]);
  });

  it('끝난 목록에도 없으면 취소 · 중단으로 보고 실패한다', async () => {
    const { run } = fakeCups(0, false);

    await expect(sendWithLp(JOB, run, { pollMs: 0 })).rejects.toThrow('끝나지 않고 사라졌다');
  });

  it('작업 번호를 못 받으면 실패한다', async () => {
    const run: RunCommand = () => Promise.resolve('');

    await expect(sendWithLp(JOB, run, { pollMs: 0 })).rejects.toThrow('작업 번호');
  });
});
