// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { appendPopDiag, startPopDiagWatch, timedFetch } from './pop-request-diag';

const T0 = Date.parse('2026-12-23T06:12:49.000Z');

const clock = (...times: number[]): (() => number) => {
  const queue = [...times];
  return () => queue.shift() ?? T0;
};

const post = (): Request =>
  new Request('http://pop.test/api/production/production-results?token=secret', {
    method: 'POST',
    body: '{"qty":200}',
  });

describe('#2673 POP 요청 시각 기록', () => {
  it('1초 이상 걸린 요청은 시작 시각 · 걸린 시간 · 상태를 남긴다 (쿼리 · 본문은 빼고)', async () => {
    const log = vi.fn();
    const fetch = timedFetch(async () => new Response(null, { status: 201 }), {
      log,
      now: clock(T0, T0 + 12_400),
    });

    const response = await fetch(post());

    expect(response.status).toBe(201);
    expect(log).toHaveBeenCalledWith(
      'pop-request method=POST path=/api/production/production-results status=201 outcome=ok startedAt=2026-12-23T06:12:49.000Z ms=12400',
      new Date(T0 + 12_400),
    );
  });

  it('1초보다 빠르고 성공한 요청은 남기지 않는다', async () => {
    const log = vi.fn();
    const fetch = timedFetch(async () => new Response(null, { status: 409 }), {
      log,
      now: clock(T0, T0 + 999),
    });

    await fetch(post());

    expect(log).not.toHaveBeenCalled();
  });

  it('5xx 는 빨라도 남긴다', async () => {
    const log = vi.fn();
    const fetch = timedFetch(async () => new Response(null, { status: 503 }), {
      log,
      now: clock(T0, T0 + 30),
    });

    await fetch(post());

    expect(log.mock.calls[0]?.[0]).toBe(
      'pop-request method=POST path=/api/production/production-results status=503 outcome=http startedAt=2026-12-23T06:12:49.000Z ms=30',
    );
  });

  it('네트워크 실패는 남기고 오류는 그대로 던진다', async () => {
    const log = vi.fn();
    const failure = new TypeError('Failed to fetch');
    const fetch = timedFetch(
      async () => {
        throw failure;
      },
      { log, now: clock(T0, T0 + 7_000) },
    );

    await expect(fetch(post())).rejects.toBe(failure);
    expect(log.mock.calls[0]?.[0]).toBe(
      'pop-request method=POST path=/api/production/production-results status=- outcome=network startedAt=2026-12-23T06:12:49.000Z ms=7000',
    );
  });

  it('취소(AbortError)는 남기지 않는다', async () => {
    const log = vi.fn();
    const fetch = timedFetch(
      async () => {
        throw new DOMException('aborted', 'AbortError');
      },
      { log, now: clock(T0, T0 + 5_000) },
    );

    await expect(fetch(post())).rejects.toThrow('aborted');
    expect(log).not.toHaveBeenCalled();
  });
});

describe('#2673 POP 네트워크 변화 · 화면 멈춤 기록', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('1초 타이머가 3초 넘게 늦으면 멈춘 시간을 남긴다', () => {
    vi.useFakeTimers();
    const log = vi.fn();
    const times = [T0, T0 + 1_000, T0 + 5_500];
    const stop = startPopDiagWatch({ log, now: () => times.shift() ?? T0 });

    vi.advanceTimersByTime(1_000);
    expect(log).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(log).toHaveBeenCalledWith('pop-stall gapMs=4500', new Date(T0 + 5_500));
    stop();
  });

  it('늦음이 3초 이하(간격 4초 이하)면 남기지 않는다', () => {
    vi.useFakeTimers();
    const log = vi.fn();
    const times = [T0, T0 + 4_000];
    const stop = startPopDiagWatch({ log, now: () => times.shift() ?? T0 });

    vi.advanceTimersByTime(1_000);
    expect(log).not.toHaveBeenCalled();
    stop();
  });

  it('온라인 · 오프라인 변화를 남기고, 멈추면 더 남기지 않는다', () => {
    const log = vi.fn();
    const stop = startPopDiagWatch({ log, now: () => T0 });

    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    stop();
    window.dispatchEvent(new Event('offline'));

    expect(log.mock.calls.map((call) => call[0])).toEqual([
      'pop-network online=false',
      'pop-network online=true',
    ]);
  });
});

describe('#2673 POP 셸에서만 flow.log 에 쓴다', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('POP 셸이면 시각을 붙여 flow.log 로 보낸다', () => {
    const append = vi.fn(async () => undefined);
    vi.stubGlobal('pop', { diag: { append } });

    appendPopDiag('pop-stall gapMs=4500', new Date(T0));

    expect(append).toHaveBeenCalledWith('2026-12-23T06:12:49.000Z pop-stall gapMs=4500');
  });

  it('POP 셸 기록 통로가 바로 예외를 던져도 밖으로 새지 않는다', () => {
    vi.stubGlobal('pop', {
      diag: {
        append: () => {
          throw new Error('ipc closed');
        },
      },
    });

    expect(() => {
      appendPopDiag('pop-stall gapMs=4500', new Date(T0));
    }).not.toThrow();
  });

  it('웹 브라우저(POP 셸 아님)에서는 아무것도 남기지 않는다', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    expect(() => {
      appendPopDiag('pop-stall gapMs=4500', new Date(T0));
    }).not.toThrow();
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
