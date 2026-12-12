import { describe, expect, it } from 'vitest';

import { toLoginOutcome } from './login-outcome';

describe('toLoginOutcome', () => {
  it('401은 로그인 정보 오류다', () => {
    expect(toLoginOutcome(401)).toEqual({ kind: 'credentials' });
  });

  it.each([400, 403, 404, 409, 422, 423, 429, 500, 502, 503])('%i는 서버 오류다', (status) => {
    expect(toLoginOutcome(status)).toEqual({ kind: 'server' });
  });

  it('200이어도 자격이 틀렸다고 말하지 않는다', () => {
    expect(toLoginOutcome(200)).toEqual({ kind: 'server' });
  });
});
