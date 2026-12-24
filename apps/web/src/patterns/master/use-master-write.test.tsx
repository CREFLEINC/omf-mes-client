import { messages } from '@omf-mes/i18n';
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../request';
import { renderHookWithProviders } from '../../test/api-harness';
import { withoutRandomUuid } from '../../test/insecure-context';
import {
  requireIfMatch,
  useMasterWrite,
  type MasterWriteOptions,
  type WriteHeaders,
} from './use-master-write';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DETAIL_PATH = '/probe/1';

interface Variables {
  name: string;
}

interface Recorded {
  variables: Variables;
  headers: WriteHeaders;
}

const okResponse = (): Response => new Response(null, { status: 200 });
const failedResponse = (status: number): Response => new Response(null, { status });

const recordingRequest = (
  calls: Recorded[],
  result: () => { data?: { id: number }; error?: unknown; response: Response },
) => {
  return async (variables: Variables, headers: WriteHeaders) => {
    calls.push({ variables, headers });
    return result();
  };
};

const renderWrite = (options: Partial<MasterWriteOptions<Variables, { id: number }>> = {}) => {
  const calls: Recorded[] = [];
  const defaults: MasterWriteOptions<Variables, { id: number }> = {
    request: recordingRequest(calls, () => ({ data: { id: 1 }, response: okResponse() })),
    etagPath: null,
    invalidateKeys: [],
    knownFields: [],
  };

  const rendered = renderHookWithProviders(() => useMasterWrite({ ...defaults, ...options }));

  return { ...rendered, calls };
};

describe('useMasterWrite', () => {
  it('성공하면 지정한 캐시 키를 무효화하고 onSuccess를 부른다', async () => {
    const onSuccess = vi.fn();
    const { result, queryClient, calls } = renderWrite({
      invalidateKeys: [['probe'], ['probe', 'detail', 1]],
      onSuccess,
    });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => {
      result.current.write({ name: '값' });
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith({ id: 1 });
    });
    expect(calls).toHaveLength(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['probe'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['probe', 'detail', 1] });
    expect(result.current.error).toBeNull();
  });

  it('보낼 값이 바뀌면 새 키를 만든다 — 다른 쓰기다 (결정 #10 ⓐ · 형식은 UUID)', async () => {
    const { result, calls } = renderWrite();

    act(() => {
      result.current.write({ name: '첫 시도' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    act(() => {
      result.current.write({ name: '두 번째 시도' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[0]?.headers['Idempotency-Key']).toMatch(UUID_PATTERN);
    expect(calls[1]?.headers['Idempotency-Key']).toMatch(UUID_PATTERN);
    expect(calls[0]?.headers['Idempotency-Key']).not.toBe(calls[1]?.headers['Idempotency-Key']);
  });

  it('기본은 실패한 뒤 다시 보내도 새 키다 — 되돌릴 수 있는 쓰기와 본문이 빈 액션의 수명이다', async () => {
    const calls: Recorded[] = [];

    const { result } = renderWrite({
      request: async (variables, headers) => {
        calls.push({ variables, headers });
        return { error: {}, response: failedResponse(400) };
      },
    });

    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[1]?.headers['Idempotency-Key']).not.toBe(calls[0]?.headers['Idempotency-Key']);
  });

  it('until-applied · 통신이 실패한 뒤 같은 값으로 다시 보내면 같은 키를 쓴다 — 적용됐는지 모른다 (ⓑ)', async () => {
    const calls: Recorded[] = [];
    let shouldFail = true;

    const { result } = renderWrite({
      keyLifetime: 'until-applied',
      request: async (variables, headers) => {
        calls.push({ variables, headers });

        if (shouldFail) throw new Error('연결 끊김');

        return { data: { id: 1 }, response: okResponse() };
      },
    });

    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    shouldFail = false;
    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[1]?.headers['Idempotency-Key']).toBe(calls[0]?.headers['Idempotency-Key']);
  });

  it.each([500, 400, 401])(
    'until-applied · %i 뒤 같은 값으로 다시 보내면 같은 키를 쓴다 (ⓑ)',
    async (status) => {
      const calls: Recorded[] = [];
      let current = status;

      const { result } = renderWrite({
        keyLifetime: 'until-applied',
        request: async (variables, headers) => {
          calls.push({ variables, headers });

          return current === 200
            ? { data: { id: 1 }, response: okResponse() }
            : { error: {}, response: failedResponse(current) };
        },
      });

      act(() => {
        result.current.write({ name: '같은 값' });
      });
      await waitFor(() => {
        expect(calls).toHaveLength(1);
      });

      current = 200;
      act(() => {
        result.current.write({ name: '같은 값' });
      });
      await waitFor(() => {
        expect(calls).toHaveLength(2);
      });

      expect(calls[1]?.headers['Idempotency-Key']).toBe(calls[0]?.headers['Idempotency-Key']);
    },
  );

  it('until-applied · 성공하면 키를 버린다 — 끝난 키로 다시 보내면 서버가 실행 없이 앞 응답을 되돌려 준다 (ⓒ)', async () => {
    const { result, calls } = renderWrite({ keyLifetime: 'until-applied' });

    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[1]?.headers['Idempotency-Key']).not.toBe(calls[0]?.headers['Idempotency-Key']);
  });

  it('until-applied · reset 은 키를 버리지 않는다 — 오류 표시를 지우는 것과 적용 여부를 모르는 것은 다른 사실이다', async () => {
    const calls: Recorded[] = [];

    const { result } = renderWrite({
      keyLifetime: 'until-applied',
      request: async (variables, headers) => {
        calls.push({ variables, headers });
        return { error: {}, response: failedResponse(500) };
      },
    });

    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    act(() => {
      result.current.reset();
    });
    act(() => {
      result.current.write({ name: '같은 값' });
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[1]?.headers['Idempotency-Key']).toBe(calls[0]?.headers['Idempotency-Key']);
  });

  it('until-applied · 키 순서만 다른 같은 값은 같은 쓰기로 본다 — 지문이 순서에 흔들리면 이중 실행을 막지 못한다', async () => {
    const calls: { headers: WriteHeaders }[] = [];

    const { result } = renderWrite({
      keyLifetime: 'until-applied',
      request: async (_variables, headers) => {
        calls.push({ headers });
        return { error: {}, response: failedResponse(500) };
      },
    });

    act(() => {
      result.current.write({ a: 1, b: 2 } as unknown as Variables);
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    act(() => {
      result.current.write({ b: 2, a: 1 } as unknown as Variables);
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[1]?.headers['Idempotency-Key']).toBe(calls[0]?.headers['Idempotency-Key']);
  });

  it('수명을 고르지 않았으면 보낼 값을 «읽지» 않는다 — 옛 경로는 variables 를 건드리지 않았다', async () => {
    const calls: { headers: WriteHeaders }[] = [];
    let readCount = 0;

    const { result } = renderWrite({
      request: async (_variables, headers) => {
        calls.push({ headers });
        return { data: { id: 1 }, response: okResponse() };
      },
    });

    const watched = {
      get name(): string {
        readCount += 1;
        return '읽힘';
      },
    };

    act(() => {
      result.current.write(watched as Variables);
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    expect(readCount).toBe(0);
    expect(calls[0]?.headers['Idempotency-Key']).toMatch(UUID_PATTERN);
  });

  it('수명을 고르지 않았으면 직렬화할 수 없는 값에도 요청이 나간다', async () => {
    const calls: { headers: WriteHeaders }[] = [];

    const { result } = renderWrite({
      request: async (_variables, headers) => {
        calls.push({ headers });
        return { data: { id: 1 }, response: okResponse() };
      },
    });

    const cyclic: Record<string, unknown> = { name: '순환' };
    cyclic.self = cyclic;

    act(() => {
      result.current.write(cyclic as unknown as Variables);
    });

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.headers['Idempotency-Key']).toMatch(UUID_PATTERN);
  });

  it('until-applied 인데 지문을 못 만들면 새 키로 간다 — 모를 때 같은 키로 묶는 것보다 안전하다', async () => {
    const calls: { headers: WriteHeaders }[] = [];

    const { result } = renderWrite({
      keyLifetime: 'until-applied',
      request: async (_variables, headers) => {
        calls.push({ headers });
        return { error: {}, response: failedResponse(500) };
      },
    });

    const cyclic = (): Record<string, unknown> => {
      const value: Record<string, unknown> = { name: '순환' };
      value.self = value;
      return value;
    };

    act(() => {
      result.current.write(cyclic() as unknown as Variables);
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    act(() => {
      result.current.write(cyclic() as unknown as Variables);
    });
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });

    expect(calls[0]?.headers['Idempotency-Key']).toMatch(UUID_PATTERN);
    expect(calls[1]?.headers['Idempotency-Key']).not.toBe(calls[0]?.headers['Idempotency-Key']);
  });

  it('etagPath에 보관된 토큰을 If-Match로 싣는다', async () => {
    const { result, apiClient, calls } = renderWrite({ etagPath: DETAIL_PATH });
    apiClient.etags.capture(DETAIL_PATH, '"7"');

    act(() => {
      result.current.write({ name: '값' });
    });

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.headers['If-Match']).toBe('"7"');
  });

  it('etagPath가 null이면 If-Match를 싣지 않는다 — 등록 요청에는 낙관적 잠금이 없다', async () => {
    const { result, calls } = renderWrite({ etagPath: null });

    act(() => {
      result.current.write({ name: '값' });
    });

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.headers['If-Match']).toBeUndefined();
  });

  it('토큰이 없으면 요청을 보내지 않고 다시 저장하라는 안내를 세운다 — 빈 If-Match는 계약 위반이다', async () => {
    const { result, calls } = renderWrite({ etagPath: DETAIL_PATH });

    act(() => {
      result.current.write({ name: '값' });
    });

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(calls).toHaveLength(0);
    expect(result.current.error).toEqual({
      kind: 'validation',
      errors: [{ scope: 'screen', code: 'STALE_TOKEN', message: messages.save.staleToken }],
    });
  });
});

describe('useMasterWrite — 평문 HTTP 배포본', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('crypto.randomUUID가 없어도 요청이 나가고 멱등 키가 UUID다', async () => {
    withoutRandomUuid();

    const { result, calls } = renderWrite();

    act(() => {
      result.current.write({ name: '값' });
    });

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]?.headers['Idempotency-Key']).toMatch(UUID_PATTERN);
  });
});

describe('requireIfMatch', () => {
  it('토큰이 있으면 그대로 준다', () => {
    expect(requireIfMatch({ 'Idempotency-Key': 'key-1', 'If-Match': '7' })).toBe('7');
  });

  it('⛔ 토큰이 없으면 값을 지어내지 않고 멈춘다', () => {
    expect(() => requireIfMatch({ 'Idempotency-Key': 'key-1' })).toThrow(ApiRequestError);
  });
});

describe('useMasterWrite — 부품이 사라진 뒤에 응답이 와도', () => {
  it('성공 처리기를 버리지 않는다', async () => {
    const onSuccess = vi.fn();
    let settle = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      settle = resolve;
    });

    const { result, unmount } = renderWrite({
      onSuccess,
      request: async () => {
        await held;

        return { data: { id: 1 }, response: okResponse() };
      },
    });

    act(() => {
      result.current.write({ name: '가' });
    });

    unmount();
    settle();

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith({ id: 1 });
    });
  });
});
