import { describe, expect, it } from 'vitest';

import {
  HOME_PATH,
  PASSWORD_CHANGE_PATH,
  readReturnPath,
  resolveReturnPath,
  resolveSignedInPath,
} from './return-path';

describe('readReturnPath — 돌아갈 수 있는 주소만 꺼낸다', () => {
  it('앱 안의 주소는 그대로 꺼낸다', () => {
    expect(readReturnPath({ from: '/master-data/warehouse-location' })).toBe(
      '/master-data/warehouse-location',
    );
  });

  it('질의 문자열이 붙은 주소도 그대로 꺼낸다', () => {
    expect(readReturnPath({ from: '/logistics/stock-adjust?count=9101' })).toBe(
      '/logistics/stock-adjust?count=9101',
    );
  });

  it('실려 온 값이 없으면 꺼낼 것이 없다', () => {
    expect(readReturnPath(undefined)).toBeNull();
    expect(readReturnPath(null)).toBeNull();
    expect(readReturnPath({})).toBeNull();
    expect(readReturnPath({ from: 42 })).toBeNull();
  });

  /**
   * ⛔ **바깥으로 나가는 주소를 그대로 쓰지 않는다.** 이동 상태는 브라우저 히스토리에 남는
   * 값이라 이 앱이 쓴 것이라고 단정할 수 없다 — 검사 없이 넘기면 로그인 직후 남의 사이트로
   * 나가는 길이 되고, 그 화면은 방금 로그인한 사람에게 우리 화면처럼 보인다.
   */
  it('절대 주소로 나가지 않는다', () => {
    expect(readReturnPath({ from: 'https://evil.example/steal' })).toBeNull();
    expect(readReturnPath({ from: 'http://evil.example' })).toBeNull();
  });

  /**
   * ⚠ **`//`로 시작하는 값이 함정이다.** 「`/`로 시작하면 내부 주소」라는 검사 하나만 두면
   * 프로토콜 상대 주소가 그대로 통과해 바깥으로 나간다.
   */
  it('프로토콜 상대 주소로 나가지 않는다', () => {
    expect(readReturnPath({ from: '//evil.example/steal' })).toBeNull();
  });

  it('상대 주소는 받지 않는다', () => {
    expect(readReturnPath({ from: 'dashboard' })).toBeNull();
  });

  /** 자기 자신으로 돌려보내면 로그인이 끝나지 않는다. */
  it('로그인 화면으로 되돌리지 않는다', () => {
    expect(readReturnPath({ from: '/login' })).toBeNull();
    expect(readReturnPath({ from: '/login?next=/dashboard' })).toBeNull();
  });
});

/** 합성 사용자 번호 — 계약 예시값을 쓰지 않는다(공개 저장소 경계). */
const SIGNED_IN = 8101;
const SOMEONE_ELSE = 8102;

describe('resolveReturnPath — 없으면 첫 화면으로', () => {
  it('막힌 주소가 있으면 그리로 간다', () => {
    expect(resolveReturnPath({ from: '/quality/lot-status' }, SIGNED_IN)).toBe(
      '/quality/lot-status',
    );
  });

  it('막힌 주소가 없으면 첫 화면으로 간다', () => {
    expect(resolveReturnPath(null, SIGNED_IN)).toBe(HOME_PATH);
  });

  it('돌아갈 수 없는 주소가 실려 와도 첫 화면으로 간다', () => {
    expect(resolveReturnPath({ from: '//evil.example' }, SIGNED_IN)).toBe(HOME_PATH);
  });
});

describe('resolveReturnPath — 보던 사람이 다르면 첫 화면으로(omf-all-around#188)', () => {
  it('같은 사람이 다시 로그인하면 하던 화면으로 돌아간다', () => {
    expect(resolveReturnPath({ from: '/system/users-roles', userId: SIGNED_IN }, SIGNED_IN)).toBe(
      '/system/users-roles',
    );
  });

  it('다른 사람이 로그인하면 첫 화면으로 간다', () => {
    expect(
      resolveReturnPath({ from: '/system/users-roles', userId: SOMEONE_ELSE }, SIGNED_IN),
    ).toBe(HOME_PATH);
  });

  it('누가 보던 주소인지 모르면 그 주소로 간다 — 즐겨찾기로 처음 연 경우다', () => {
    expect(resolveReturnPath({ from: '/system/users-roles' }, SIGNED_IN)).toBe(
      '/system/users-roles',
    );
  });

  it('보던 사람 칸의 모양이 틀리면 모르는 것으로 본다', () => {
    expect(resolveReturnPath({ from: '/system/users-roles', userId: '8102' }, SIGNED_IN)).toBe(
      '/system/users-roles',
    );
  });
});

/**
 * 로그인 화면과 그 라우트의 가드가 함께 쓰는 「갈 곳」(omf-mes-client#1903 재발). 두 자리가 다른
 * 답을 내면 가드의 답이 나중에 걸려 이긴다.
 */
describe('resolveSignedInPath — 비밀번호를 바꿔야 하면 변경 화면이 먼저', () => {
  const USER = 8101;

  it('mustChangePassword 가 true 면 비밀번호 변경으로 간다', () => {
    expect(resolveSignedInPath(null, { userId: USER, mustChangePassword: true })).toBe(
      PASSWORD_CHANGE_PATH,
    );
  });

  it('true 면 같은 사람이 보던 주소가 있어도 비밀번호 변경이 먼저다', () => {
    expect(
      resolveSignedInPath(
        { from: '/system/users-roles', userId: USER },
        { userId: USER, mustChangePassword: true },
      ),
    ).toBe(PASSWORD_CHANGE_PATH);
  });

  it('false 면 지금까지처럼 돌아갈 주소를 고른다', () => {
    const state = { from: '/system/users-roles', userId: USER };

    expect(resolveSignedInPath(state, { userId: USER, mustChangePassword: false })).toBe(
      resolveReturnPath(state, USER),
    );
    expect(resolveSignedInPath(state, { userId: USER + 1, mustChangePassword: false })).toBe(
      HOME_PATH,
    );
    expect(resolveSignedInPath(null, { userId: USER, mustChangePassword: false })).toBe(HOME_PATH);
  });
});
