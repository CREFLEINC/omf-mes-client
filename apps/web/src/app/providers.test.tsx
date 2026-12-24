import { afterEach, describe, expect, it } from 'vitest';
import { appQueryDefaults } from './providers';

const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true });
};

afterEach(() => {
  setVisibility('visible');
});

describe('앱 캐시 기본값 — 조회 실패의 종결', () => {
  it('조회 재시도를 자동으로 하지 않는다 — 재시도는 「다시 시도」로 사용자가 고른다', () => {
    expect(appQueryDefaults.queries?.retry).toBe(0);
  });

  it('주기 재조회를 전역으로 걸지 않는다 — 대시보드만 예외다(omf-all-around#115)', () => {
    expect(appQueryDefaults.queries?.refetchInterval).toBeUndefined();
    expect(appQueryDefaults.queries?.refetchOnWindowFocus).toBe(false);
  });

  it('첫 요청은 오프라인 보고와 무관하게 나간다', () => {
    expect(appQueryDefaults.queries?.networkMode).toBe('always');
    expect(appQueryDefaults.mutations?.networkMode).toBe('always');
  });
});
