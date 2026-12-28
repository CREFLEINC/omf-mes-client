import { afterEach, describe, expect, it, vi } from 'vitest';

import { NETWORK_ERROR, normalizeApiError } from './errors';
import {
  READ_RETRY_LIMIT,
  isRetryableReadFailure,
  readRetryDelayMs,
  shouldRetryRead,
} from './read-retry';

const timeout = (): Error => {
  const error = new Error('No response');
  error.name = 'TimeoutError';
  return error;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isRetryableReadFailure — 다시 물어볼 만한 조회 실패', () => {
  it('통신 오류는 다시 묻는다', () => {
    expect(isRetryableReadFailure(NETWORK_ERROR, new TypeError('Failed to fetch'))).toBe(true);
  });

  it('시간 제한으로 끊긴 요청은 다시 묻지 않는다 — 느린 서버에 같은 조회를 겹치지 않는다', () => {
    expect(isRetryableReadFailure(NETWORK_ERROR, timeout())).toBe(false);
  });

  it.each([408, 429, 502, 503, 504])('일시 오류 %i 는 다시 묻는다', (status) => {
    expect(isRetryableReadFailure(normalizeApiError(status, null))).toBe(true);
  });

  it.each([400, 401, 403, 404, 409, 422, 500])(
    '%i 는 다시 물어도 같으므로 묻지 않는다',
    (status) => {
      expect(isRetryableReadFailure(normalizeApiError(status, null))).toBe(false);
    },
  );
});

describe('shouldRetryRead — 재시도 횟수와 조건', () => {
  it('두 번까지만 다시 묻는다', () => {
    expect(READ_RETRY_LIMIT).toBe(2);
    expect(shouldRetryRead(0, NETWORK_ERROR)).toBe(true);
    expect(shouldRetryRead(1, NETWORK_ERROR)).toBe(true);
    expect(shouldRetryRead(2, NETWORK_ERROR)).toBe(false);
  });

  it('기기가 오프라인이면 다시 묻지 않고 바로 실패를 알린다', () => {
    vi.stubGlobal('navigator', { onLine: false });

    expect(shouldRetryRead(0, NETWORK_ERROR)).toBe(false);
  });

  it('문서가 숨겨져 있으면 다시 묻지 않는다 — 재시도가 보류돼 화면이 로딩에 갇히지 않게 한다', () => {
    vi.stubGlobal('document', { visibilityState: 'hidden' });

    expect(shouldRetryRead(0, NETWORK_ERROR)).toBe(false);
  });

  it('1초, 3초 뒤에 다시 묻는다', () => {
    expect(readRetryDelayMs(0)).toBe(1_000);
    expect(readRetryDelayMs(1)).toBe(3_000);
    expect(readRetryDelayMs(5)).toBe(3_000);
  });
});
