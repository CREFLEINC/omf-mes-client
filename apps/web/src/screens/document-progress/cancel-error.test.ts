import type { ApiError, ErrorItem } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { isSuccessorBlocked, SUCCESSOR_EXISTS_CODE } from './cancel-error';

const item = (code: string, message = '서버가 준 문구'): ErrorItem => ({
  scope: 'screen',
  code,
  message,
});

describe('SUCCESSOR_EXISTS_CODE', () => {
  it('계약이 적은 코드 문자열과 같다', () => {
    expect(SUCCESSOR_EXISTS_CODE).toBe('SUCCESSOR_EXISTS');
  });
});

describe('isSuccessorBlocked', () => {
  it('후속 코드가 실려 오면 참이다', () => {
    expect(isSuccessorBlocked({ kind: 'validation', errors: [item(SUCCESSOR_EXISTS_CODE)] })).toBe(
      true,
    );
  });

  it('다른 코드의 400은 거짓이다', () => {
    expect(isSuccessorBlocked({ kind: 'validation', errors: [item('ALREADY_CANCELLED')] })).toBe(
      false,
    );
  });

  it('상태 잠김으로 옮겨진 응답에서도 후속 코드를 읽는다', () => {
    expect(
      isSuccessorBlocked({
        kind: 'stateLocked',
        errors: [item('STATE_LOCKED'), item(SUCCESSOR_EXISTS_CODE)],
      }),
    ).toBe(true);
  });

  it('후속 코드가 없는 상태 잠김은 거짓이다', () => {
    expect(isSuccessorBlocked({ kind: 'stateLocked', errors: [item('STATE_LOCKED')] })).toBe(false);
  });

  it.each<[string, ApiError]>([
    ['권한·서버 오류', { kind: 'http', status: 403 }],
    ['연결 실패', { kind: 'network' }],
    ['저장 충돌', { kind: 'conflict', cause: 'user', message: '' }],
  ])('%s는 후속 갈래가 아니다', (_label, error) => {
    expect(isSuccessorBlocked(error)).toBe(false);
  });

  it('항목이 비어 있으면 거짓이다', () => {
    expect(isSuccessorBlocked({ kind: 'validation', errors: [] })).toBe(false);
  });
});
