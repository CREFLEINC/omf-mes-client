import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useLabelPrintRunner, type PrintTarget } from './flow-print';

const TARGET: PrintTarget = { documentIssueLogId: 44001, label: 'LOT-SYN-0001' };
const NEXT_TARGET: PrintTarget = { documentIssueLogId: 44002, label: 'LOT-SYN-0002' };
const OVERLAPPING_TARGET: PrintTarget = { documentIssueLogId: 44003, label: 'LOT-SYN-0003' };
const WORKER_NO = '100029';

interface ReportCall {
  idempotencyKey: string;
  outcome: string;
  failureReason?: string;
}

interface SetupOptions {
  raw?: boolean;
  renditionFails?: boolean;
  save?: () => Promise<string>;
  reportFailures?: number;
  reportResponse?: (attempt: number) => Response | Promise<Response>;
}

const pathOf = (request: Request): string => new URL(request.url).pathname;

const savedFormats = (save: { mock: { calls: unknown[][] } }): unknown[] =>
  save.mock.calls.map((call) => call[3]);

const setup = (options: SetupOptions = {}) => {
  const save = vi.fn(options.save ?? (async () => '/tmp/lot.prn'));
  const reports: ReportCall[] = [];
  const formats: string[] = [];
  let renditionCalls = 0;

  Object.defineProperty(window, 'pop', {
    configurable: true,
    value: {
      rendition: { save },
      printers: { capabilities: async () => ({ raw: options.raw === true }) },
    },
  });

  const fetch = createStubFetch([
    {
      match: (request) => pathOf(request).endsWith('/rendition'),
      respond: (request) => {
        renditionCalls += 1;
        formats.push(new URL(request.url).searchParams.get('format') ?? '');
        return options.renditionFails === true
          ? jsonResponse({ errors: [{ message: '렌디션 실패' }] }, { status: 500 })
          : new Response(new Uint8Array([1, 2, 3]));
      },
    },
    {
      match: (request) => pathOf(request).endsWith(':report-print'),
      respond: () =>
        reports.length <= (options.reportFailures ?? 0)
          ? jsonResponse({ errors: [{ message: '보고 실패' }] }, { status: 500 })
          : new Response(null, { status: 204 }),
    },
  ]);

  const observedFetch = async (request: Request): Promise<Response> => {
    if (pathOf(request).endsWith(':report-print')) {
      const body = (await request.clone().json()) as {
        outcome: string;
        failureReason?: string;
      };
      reports.push({
        idempotencyKey: request.headers.get('Idempotency-Key') ?? '',
        outcome: body.outcome,
        ...(body.failureReason === undefined ? {} : { failureReason: body.failureReason }),
      });

      if (options.reportResponse !== undefined) {
        return options.reportResponse(reports.length);
      }
    }

    return fetch(request);
  };

  const rendered = renderHookWithProviders(() => useLabelPrintRunner(WORKER_NO), {
    fetch: observedFetch,
  });

  return {
    ...rendered,
    renditionCalls: () => renditionCalls,
    reports,
    save,
    formats,
    reportKeys: () => reports.map((each) => each.idempotencyKey),
  };
};

afterEach(() => {
  Reflect.deleteProperty(window, 'pop');
  vi.restoreAllMocks();
});

describe('생산 라벨 인쇄 절차', () => {
  it('인쇄는 됐는데 보고만 실패하면 재시도가 그 보고만 다시 보낸다', async () => {
    const { result, renditionCalls, reports, save } = setup({ reportFailures: 1 });

    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(renditionCalls()).toBe(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current.state).toMatchObject({ phase: 'reportFailed', printed: 1 });
    expect(reports).toMatchObject([{ outcome: 'SUCCEEDED' }]);

    await act(async () => {
      await result.current.retryReport();
    });

    expect(result.current.state).toMatchObject({ phase: 'succeeded', printed: 1 });
    expect(save).toHaveBeenCalledTimes(1);
    expect(reports).toMatchObject([{ outcome: 'SUCCEEDED' }, { outcome: 'SUCCEEDED' }]);
  });

  it('실행 중에 겹쳐 부른 run은 무시된다 — 보고를 두 번 보태지 않는다', async () => {
    const { result, reports, save } = setup();

    await act(async () => {
      const first = result.current.run([TARGET, NEXT_TARGET]);
      const overlapping = result.current.run([OVERLAPPING_TARGET]);
      await Promise.all([first, overlapping]);
    });

    expect(result.current.state.phase).toBe('succeeded');
    expect(save).toHaveBeenCalledTimes(2);
    expect(reports).toMatchObject([{ outcome: 'SUCCEEDED' }, { outcome: 'SUCCEEDED' }]);
  });

  it('보고 재시도 뒤에도 잠금이 풀려 다음 run을 받아들인다', async () => {
    const { result, reports, save } = setup();

    await act(async () => {
      await result.current.run([TARGET]);
    });
    await act(async () => {
      await result.current.retryReport();
    });
    await act(async () => {
      await result.current.run([NEXT_TARGET]);
    });

    expect(result.current.state.phase).toBe('succeeded');
    expect(save).toHaveBeenCalledTimes(2);
    expect(reports).toHaveLength(2);
  });

  it('끝난 실행 뒤에는 잠금을 풀어 다음 명시적 실행을 허용한다', async () => {
    const { result, reports, save } = setup();

    await act(async () => {
      await result.current.run([TARGET]);
    });
    await act(async () => {
      await result.current.run([NEXT_TARGET]);
    });

    expect(result.current.state.phase).toBe('succeeded');
    expect(save).toHaveBeenCalledTimes(2);
    expect(reports).toHaveLength(2);
  });

  it('렌디션 수신 실패는 물리 인쇄 실패와 구분하고 실패를 보고한다', async () => {
    const { result, reports, save } = setup({ renditionFails: true });

    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(result.current.state.phase).toBe('renditionFailed');
    expect(save).not.toHaveBeenCalled();
    expect(reports).toMatchObject([{ outcome: 'FAILED' }]);
  });

  it('그림을 받지 못하면 셸이 정상이어도 부르지 않는다 — printFailed 로 갈리지 않는다', async () => {
    let saveAttempts = 0;
    const { result, reports, save } = setup({
      renditionFails: true,
      save: async () => {
        saveAttempts += 1;

        return '/tmp/lot.prn';
      },
    });

    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(result.current.state).toMatchObject({ phase: 'renditionFailed', printed: 0 });
    expect(reports).toMatchObject([{ outcome: 'FAILED' }]);
    expect(saveAttempts).toBe(0);
    expect(save).not.toHaveBeenCalled();
  });

  it('명령형 인쇄를 못 하는 셸에는 그림을 받아 넘긴다', async () => {
    const { result, save, formats } = setup({ raw: false });

    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(formats).toEqual(['png']);
    expect(savedFormats(save)).toEqual(['png']);
    expect(result.current.state.phase).toBe('succeeded');
  });

  it('명령형 인쇄를 하는 셸에는 명령형을 받아 넘긴다', async () => {
    const { result, save, formats } = setup({ raw: true });

    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(formats).toEqual(['tspl']);
    expect(savedFormats(save)).toEqual(['tspl']);
  });

  it('실패 사유가 다르면 보고 멱등 키도 다르다', async () => {
    let attempt = 0;
    const { result, reportKeys } = setup({
      raw: false,
      save: async () => {
        attempt += 1;
        throw new Error(attempt === 1 ? '프린터를 찾을 수 없다' : '용지가 없다');
      },
    });

    await act(async () => {
      await result.current.run([TARGET]);
    });
    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(reportKeys()).toHaveLength(2);
    expect(reportKeys()[0]).not.toBe(reportKeys()[1]);
  });

  it('같은 실패 사유의 재시도는 같은 키를 쓴다', async () => {
    const { result, reportKeys } = setup({
      raw: false,
      save: async () => {
        throw new Error('프린터를 찾을 수 없다');
      },
    });

    await act(async () => {
      await result.current.run([TARGET]);
    });
    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(reportKeys()).toHaveLength(2);
    expect(reportKeys()[0]).toBe(reportKeys()[1]);
  });

  const alreadySucceeded = (): Response =>
    jsonResponse(
      {
        errors: [
          {
            scope: 'field',
            field: 'outcome',
            code: 'STATE_LOCKED',
            message: '이미 인쇄 성공으로 보고된 발행 기록입니다.',
          },
        ],
      },
      { status: 400 },
    );

  it('이미 성공으로 보고된 발행이라는 거절은 보고가 끝난 것으로 본다', async () => {
    const { result, reports } = setup({ reportResponse: () => alreadySucceeded() });

    await act(async () => {
      await result.current.run([TARGET, NEXT_TARGET]);
    });

    expect(result.current.state).toMatchObject({ phase: 'succeeded', printed: 2 });
    expect(reports).toHaveLength(2);
  });

  it('보고 재시도가 「이미 성공으로 보고됨」을 받으면 성공으로 끝나고 남은 대상을 이어 찍는다', async () => {
    const { result, reports, save } = setup({
      reportResponse: (attempt) =>
        attempt === 1
          ? jsonResponse({ errors: [{ message: '보고 실패' }] }, { status: 500 })
          : attempt === 2
            ? alreadySucceeded()
            : new Response(null, { status: 204 }),
    });

    await act(async () => {
      await result.current.run([TARGET, NEXT_TARGET]);
    });
    expect(result.current.state).toMatchObject({ phase: 'reportFailed', printed: 1 });

    await act(async () => {
      await result.current.retryReport();
    });

    expect(result.current.state).toMatchObject({ phase: 'succeeded', printed: 2 });
    expect(save).toHaveBeenCalledTimes(2);
    expect(reports).toHaveLength(3);
  });

  it('다른 칸의 잠김 거절은 그대로 보고 실패다', async () => {
    const { result } = setup({
      reportResponse: () =>
        jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '취소된 발행 기록입니다.' }],
          },
          { status: 400 },
        ),
    });

    await act(async () => {
      await result.current.run([TARGET]);
    });

    expect(result.current.state).toMatchObject({ phase: 'reportFailed', printed: 1 });
  });
});
