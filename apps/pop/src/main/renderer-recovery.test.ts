import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CALM_AFTER_MS,
  HANG_GRACE_MS,
  type RecoveryHost,
  createRendererRecovery,
  reloadDelayMs,
} from './renderer-recovery';

const hostOf = (over: Partial<RecoveryHost> = {}) => {
  const lines: string[] = [];
  const host = {
    reload: vi.fn(),
    loadHome: vi.fn(),
    killRenderer: vi.fn(),
    isLeaving: vi.fn(() => false),
    log: (text: string) => {
      lines.push(text);
    },
    ...over,
  };

  return { host, lines, recovery: createRendererRecovery(host) };
};

const crashed = { reason: 'crashed', exitCode: 5 };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('화면 프로세스가 죽으면 다시 띄운다', () => {
  it('죽은 지 1초 뒤 화면을 다시 띄우고 이유를 기록한다', () => {
    const { host, lines, recovery } = hostOf();

    recovery.processGone(crashed);
    vi.advanceTimersByTime(999);
    expect(host.reload).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(host.reload).toHaveBeenCalledTimes(1);
    expect(lines).toEqual([
      'pop-shell event=renderer-gone reason=crashed exitCode=5 attempt=1 delayMs=1000',
    ]);
  });

  it('메모리 부족으로 죽어도 다시 띄운다', () => {
    const { host, recovery } = hostOf();

    recovery.processGone({ reason: 'oom', exitCode: -536870904 });
    vi.advanceTimersByTime(1_000);

    expect(host.reload).toHaveBeenCalledTimes(1);
  });

  it('정상 종료는 다시 띄우지 않는다', () => {
    const { host, lines, recovery } = hostOf();

    recovery.processGone({ reason: 'clean-exit', exitCode: 0 });
    vi.advanceTimersByTime(60_000);

    expect(host.reload).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  it('앱을 끄는 중이면 다시 띄우지 않는다', () => {
    const { host, recovery } = hostOf({ isLeaving: () => true });

    recovery.processGone(crashed);
    vi.advanceTimersByTime(60_000);

    expect(host.reload).not.toHaveBeenCalled();
  });

  it('기다리는 사이 앱을 끄면 다시 띄우지 않는다', () => {
    let leaving = false;
    const { host, recovery } = hostOf({ isLeaving: () => leaving });

    recovery.processGone(crashed);
    leaving = true;
    vi.advanceTimersByTime(1_000);

    expect(host.reload).not.toHaveBeenCalled();
  });

  it('잇달아 죽으면 간격을 1초, 1초, 5초, 30초로 늘려 끝없이 빠르게 돌지 않는다', () => {
    const { host, recovery } = hostOf();
    const waits = [1_000, 1_000, 5_000, 30_000, 30_000];

    waits.forEach((wait, index) => {
      recovery.processGone(crashed);
      vi.advanceTimersByTime(wait - 1);
      expect(host.reload).toHaveBeenCalledTimes(index);

      vi.advanceTimersByTime(1);
      expect(host.reload).toHaveBeenCalledTimes(index + 1);
    });
    expect(reloadDelayMs(99)).toBe(30_000);
  });

  it('1분 넘게 멀쩡했으면 다음 고장은 다시 1초 뒤에 띄운다', () => {
    const { host, lines, recovery } = hostOf();

    for (const wait of [1_000, 1_000, 5_000]) {
      recovery.processGone(crashed);
      vi.advanceTimersByTime(wait);
    }
    vi.advanceTimersByTime(CALM_AFTER_MS + 1);
    recovery.processGone(crashed);
    vi.advanceTimersByTime(1_000);

    expect(host.reload).toHaveBeenCalledTimes(4);
    expect(lines.at(-1)).toContain('attempt=1 delayMs=1000');
  });

  it('다시 띄우기를 기다리는 동안 또 알림이 와도 한 번만 띄운다', () => {
    const { host, recovery } = hostOf();

    recovery.processGone(crashed);
    recovery.processGone(crashed);
    recovery.loadFailed({ errorCode: -2, errorDescription: 'ERR_FAILED', isMainFrame: true });
    vi.advanceTimersByTime(1_000);

    expect(host.reload).toHaveBeenCalledTimes(1);
    expect(host.loadHome).not.toHaveBeenCalled();
  });
});

describe('화면이 멈추면 죽이고 다시 띄운다', () => {
  it(`멈춘 뒤 ${String(HANG_GRACE_MS / 1_000)}초 안에 돌아오지 않으면 화면 프로세스를 죽인다`, () => {
    const { host, recovery } = hostOf();

    recovery.hung();
    vi.advanceTimersByTime(HANG_GRACE_MS - 1);
    expect(host.killRenderer).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(host.killRenderer).toHaveBeenCalledTimes(1);
  });

  it('그 안에 돌아오면 죽이지 않는다', () => {
    const { host, recovery } = hostOf();

    recovery.hung();
    vi.advanceTimersByTime(HANG_GRACE_MS - 1);
    recovery.responsive();
    vi.advanceTimersByTime(60_000);

    expect(host.killRenderer).not.toHaveBeenCalled();
  });

  it('개발 중에는 멈춰도 죽이지 않고 기록만 한다 — 중단점에 세워 둔 화면을 지킨다', () => {
    const { host, lines, recovery } = hostOf({ killsHungRenderer: false });

    recovery.hung();
    vi.advanceTimersByTime(60_000);

    expect(host.killRenderer).not.toHaveBeenCalled();
    expect(lines).toEqual(['pop-shell event=renderer-unresponsive']);
  });
});

describe('화면 파일을 읽지 못하면 첫 화면을 다시 읽는다', () => {
  it('본문 읽기가 실패하면 1초 뒤 첫 화면을 다시 읽는다', () => {
    const { host, recovery } = hostOf();

    recovery.loadFailed({
      errorCode: -6,
      errorDescription: 'ERR_FILE_NOT_FOUND',
      isMainFrame: true,
    });
    vi.advanceTimersByTime(1_000);

    expect(host.loadHome).toHaveBeenCalledTimes(1);
  });

  it('화면 이동으로 끊긴 읽기(-3)와 안쪽 프레임 실패는 넘긴다', () => {
    const { host, recovery } = hostOf();

    recovery.loadFailed({ errorCode: -3, errorDescription: 'ERR_ABORTED', isMainFrame: true });
    recovery.loadFailed({
      errorCode: -6,
      errorDescription: 'ERR_FILE_NOT_FOUND',
      isMainFrame: false,
    });
    vi.advanceTimersByTime(60_000);

    expect(host.loadHome).not.toHaveBeenCalled();
  });

  it('다시 읽기가 예외를 내도 셸은 죽지 않고 기록한다', () => {
    const { lines, recovery } = hostOf({
      loadHome: () => {
        throw new Error('window destroyed');
      },
    });

    recovery.loadFailed({
      errorCode: -6,
      errorDescription: 'ERR_FILE_NOT_FOUND',
      isMainFrame: true,
    });

    expect(() => vi.advanceTimersByTime(1_000)).not.toThrow();
    expect(lines.at(-1)).toContain('event=recovery-failed');
  });
});
