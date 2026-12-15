import { describe, expect, it } from 'vitest';

import {
  buildSessionEnd,
  fetchOpenSession,
  isRetryableEndFailure,
  judgeSessionEnd,
  pickOwnOpenSession,
  pickSessionToEnd,
  type EndDecision,
} from './session';

const base: EndDecision = {
  triggered: true,
  isFetching: false,
  hasLot: false,
  gate: 'allowed',
  hasSession: true,
  isSessionAbsent: false,
  isSessionPending: false,
  hasWorkerNo: true,
};

describe('judgeSessionEnd', () => {
  it('마지막 LOT 을 마감하고 더 남지 않았으면 보낸다', () => {
    expect(judgeSessionEnd(base)).toBe('send');
  });

  it('방아쇠가 없으면 LOT 이 비어 있어도 닫지 않는다', () => {
    expect(judgeSessionEnd({ ...base, triggered: false })).toBe('wait');
  });

  it('생산할 LOT 이 남아 있으면 닫지 않는다', () => {
    expect(judgeSessionEnd({ ...base, hasLot: true })).toBe('wait');
  });

  it('현재 LOT 을 다시 읽는 중이면 판정하지 않는다 — 그 구간에는 옛 값이 나온다', () => {
    expect(judgeSessionEnd({ ...base, isFetching: true, hasLot: true })).toBe('wait');
  });

  it('작업 완료 권한이 거부되면 닫지 않고 사유를 낸다', () => {
    expect(judgeSessionEnd({ ...base, gate: 'denied' })).toBe('denied');
  });

  it.each(['unavailable', 'unidentified'] as const)(
    '권한 판정이 %s 면 「권한 없음」이 아니라 「못 닫았다」다',
    (gate) => {
      expect(judgeSessionEnd({ ...base, gate })).toBe('unknown');
    },
  );

  it('권한을 확인하는 중이면 기다린다', () => {
    expect(judgeSessionEnd({ ...base, gate: 'checking' })).toBe('wait');
  });

  it('단말 미식별이면 세션 조회가 안 돌아도 「못 닫았다」로 떨어진다', () => {
    expect(
      judgeSessionEnd({ ...base, gate: 'unidentified', hasSession: false, isSessionPending: true }),
    ).toBe('unknown');
  });

  it('세션 조회가 아직 답을 주지 않았으면 기다린다', () => {
    expect(judgeSessionEnd({ ...base, hasSession: false, isSessionPending: true })).toBe('wait');
  });

  it('세션을 끝내 찾지 못했으면 조용히 넘어가지 않고 「못 닫았다」로 낸다', () => {
    expect(judgeSessionEnd({ ...base, hasSession: false })).toBe('unknown');
  });

  it('닫을 세션이 없다고 확인됐으면 보내지도 경고하지도 않는다', () => {
    expect(judgeSessionEnd({ ...base, hasSession: false, isSessionAbsent: true })).toBe('none');
    expect(judgeSessionEnd({ ...base, hasSession: false, isSessionAbsent: false })).toBe('unknown');
  });

  it('없다고 확인됐어도 권한이 거부되면 거부를 말하고, 조회 중이면 기다린다', () => {
    expect(
      judgeSessionEnd({ ...base, gate: 'denied', hasSession: false, isSessionAbsent: true }),
    ).toBe('denied');
    expect(
      judgeSessionEnd({
        ...base,
        hasSession: false,
        isSessionAbsent: true,
        isSessionPending: true,
      }),
    ).toBe('wait');
  });

  it('사번이 없으면 보내지 않는다 — 서버가 귀속 헤더 없이는 거부한다', () => {
    expect(judgeSessionEnd({ ...base, hasWorkerNo: false })).toBe('unknown');
  });
});

describe('pickOwnOpenSession', () => {
  const session = (over: Partial<Parameters<typeof pickOwnOpenSession>[0][number]>) => ({
    workSessionId: 1,
    workOrderId: 701,
    sessionNo: 1,
    terminalId: 10,
    startedAt: '2026-09-16T09:00:00+09:00',
    statusCode: 'RUNNING',
    ...over,
  });

  it('다른 단말의 세션이 더 늦게 시작했어도 내 단말 것을 고른다', () => {
    const picked = pickOwnOpenSession(
      [
        session({ workSessionId: 100, terminalId: 10, startedAt: '2026-09-16T09:00:00+09:00' }),
        session({ workSessionId: 200, terminalId: 11, startedAt: '2026-09-16T09:30:00+09:00' }),
      ],
      10,
    );

    expect(picked?.workSessionId).toBe(100);
  });

  it('중단 중인 세션은 고르지 않는다', () => {
    expect(pickOwnOpenSession([session({ statusCode: 'STOPPED' })], 10)).toBeNull();
  });

  it('내 단말의 열린 세션이 없으면 아무것도 고르지 않는다', () => {
    expect(pickOwnOpenSession([session({ terminalId: 11 })], 10)).toBeNull();
  });

  it('끝 시각이 null 이면 열린 세션이다', () => {
    const picked = pickOwnOpenSession(
      [session({ workSessionId: 100, endedAt: null as unknown as undefined })],
      10,
    );

    expect(picked?.workSessionId).toBe(100);
  });

  it('이미 닫힌 세션은 고르지 않는다', () => {
    const picked = pickOwnOpenSession(
      [session({ workSessionId: 100, endedAt: '2026-09-16T10:00:00+09:00' })],
      10,
    );

    expect(picked).toBeNull();
  });

  it('오프셋이 섞여도 실제로 늦게 시작한 것을 고른다', () => {
    const picked = pickOwnOpenSession(
      [
        session({ workSessionId: 100, startedAt: '2026-09-16T09:00:00+09:00' }),
        session({ workSessionId: 200, startedAt: '2026-09-16T01:00:00Z' }),
      ],
      10,
    );

    expect(picked?.workSessionId).toBe(200);
  });
});

describe('pickSessionToEnd (#381)', () => {
  const session = (over: Partial<Parameters<typeof pickSessionToEnd>[0][number]>) => ({
    workSessionId: 1,
    workOrderId: 701,
    sessionNo: 1,
    terminalId: 10,
    startedAt: '2026-11-16T09:00:00+09:00',
    statusCode: 'RUNNING',
    ...over,
  });

  it('이 단말 세션이 있으면 그것을 고른다 — 옆 단말 것이 더 늦어도', () => {
    const picked = pickSessionToEnd(
      [
        session({ workSessionId: 1, terminalId: 10 }),
        session({ workSessionId: 2, terminalId: 99, startedAt: '2026-11-16T10:00:00+09:00' }),
      ],
      10,
    );
    expect(picked?.workSessionId).toBe(1);
  });

  it('이 단말 세션이 없으면 옆 단말의 진행 중 세션을 고른다 — 가장 늦게 시작한 것', () => {
    const picked = pickSessionToEnd(
      [
        session({ workSessionId: 2, terminalId: 99 }),
        session({ workSessionId: 3, terminalId: 98, startedAt: '2026-11-16T10:00:00+09:00' }),
      ],
      10,
    );
    expect(picked?.workSessionId).toBe(3);
  });

  it('옆 단말 세션도 중단 중이거나 닫혔으면 고르지 않는다', () => {
    expect(
      pickSessionToEnd(
        [
          session({ terminalId: 99, statusCode: 'STOPPED' }),
          session({ terminalId: 98, endedAt: '2026-11-16T10:00:00+09:00' }),
        ],
        10,
      ),
    ).toBeNull();
  });
});

describe('buildSessionEnd', () => {
  it('본문은 끝 시각 하나뿐이다', () => {
    const body = buildSessionEnd(new Date('2026-09-16T10:00:00+09:00'));

    expect(Object.keys(body)).toEqual(['endedAt']);
    expect(body.endedAt).toBe('2026-09-16T01:00:00.000Z');
  });
});

describe('isRetryableEndFailure', () => {
  it('연결이 끊긴 실패는 다시 보낼 값이 있다', () => {
    expect(isRetryableEndFailure({ kind: 'network' })).toBe(true);
  });

  it('서버가 잠시 넘어진 것도 다시 보낼 값이 있다', () => {
    expect(isRetryableEndFailure({ kind: 'http', status: 503 })).toBe(true);
  });

  it.each([
    ['상태 잠김', { kind: 'stateLocked' as const, errors: [], status: 400 }],
    ['충돌', { kind: 'conflict' as const, cause: 'user' as const, message: '', status: 409 }],
    ['없는 대상', { kind: 'http' as const, status: 404 }],
    ['권한 거부', { kind: 'http' as const, status: 403 }],
    ['검증 실패', { kind: 'validation' as const, errors: [], status: 400 }],
  ])('%s 는 다시 보내도 같다', (_label, error) => {
    expect(isRetryableEndFailure(error)).toBe(false);
  });

  it('오류가 없으면 재시도 대상도 아니다', () => {
    expect(isRetryableEndFailure(null)).toBe(false);
  });
});

describe('fetchOpenSession', () => {
  const row = (terminalId: number, statusCode: string) => ({
    workSessionId: terminalId * 10,
    workOrderId: 701,
    sessionNo: 1,
    terminalId,
    startedAt: '2026-11-16T09:00:00+09:00',
    statusCode,
  });
  const clientWith = (items: unknown[] | null) => {
    const queries: unknown[] = [];
    const client = {
      GET: (_path: string, init: { params: { query: unknown } }) => {
        queries.push(init.params.query);
        if (items === null) return Promise.reject(new TypeError('offline'));

        return Promise.resolve({
          data: { items, page: { page: 1, size: 100, total: items.length } },
          response: new Response(null, { status: 200 }),
        });
      },
    };

    return { client: client as unknown as Parameters<typeof fetchOpenSession>[0], queries };
  };

  it('단말로 좁혀 묻지 않는다', async () => {
    const { client, queries } = clientWith([]);
    await fetchOpenSession(client, 701, 10, 5);
    expect(queries[0]).toEqual({ workOrderId: 701, open: true, size: 100 });
  });

  it('열린 세션이 하나도 없을 때만 «없다»다', async () => {
    expect(await fetchOpenSession(clientWith([]).client, 701, 10, 5)).toEqual({
      session: null,
      endTarget: null,
      isAbsent: true,
    });
  });

  it('옆 단말이 연 설비 없는 작업에 실적을 붙이고, 진행 중이면 자동 종료 대상이다 (#381)', async () => {
    const answer = await fetchOpenSession(clientWith([row(99, 'RUNNING')]).client, 701, 10, 5);
    expect(answer).toMatchObject({ isAbsent: false });
    expect(answer.session?.workSessionId).toBe(990);
    expect(answer.endTarget?.workSessionId).toBe(990);
  });

  it('옆 단말이 다른 설비로 연 작업에는 실적을 붙이지 않는다', async () => {
    const answer = await fetchOpenSession(
      clientWith([{ ...row(99, 'RUNNING'), equipmentId: 6 }]).client,
      701,
      10,
      5,
    );
    expect(answer).toMatchObject({ session: null, isAbsent: false });
  });

  it('옆 단말이 같은 설비로 연 작업에는 실적을 붙인다', async () => {
    const answer = await fetchOpenSession(
      clientWith([{ ...row(99, 'RUNNING'), equipmentId: 5 }]).client,
      701,
      10,
      5,
    );
    expect(answer.session?.workSessionId).toBe(990);
  });

  it('설비 없는 단말은 설비가 있는 남의 작업에 붙지 않는다', async () => {
    const answer = await fetchOpenSession(
      clientWith([{ ...row(99, 'RUNNING'), equipmentId: 6 }]).client,
      701,
      10,
      null,
    );
    expect(answer.session).toBeNull();
  });

  it('이 단말 세션이 중단 중이면 닫지 않고 «없다»도 아니다', async () => {
    const answer = await fetchOpenSession(clientWith([row(10, 'STOPPED')]).client, 701, 10, 5);
    expect(answer).toEqual({ session: null, endTarget: null, isAbsent: false });
  });

  it('조회가 실패하면 답을 주지 않는다(던진다)', async () => {
    await expect(fetchOpenSession(clientWith(null).client, 701, 10, 5)).rejects.toThrow();
  });
});
