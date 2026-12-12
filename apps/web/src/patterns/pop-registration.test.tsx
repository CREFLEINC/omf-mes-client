import { describe, expect, it } from 'vitest';

import { readTerminalIdFromToken } from './pop-registration';

const tokenWith = (payload: Record<string, unknown>): string =>
  `header.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.signature`;

describe('readTerminalIdFromToken', () => {
  it('sub 가 단말 번호다 — 정수로 읽는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 1001, kind: 'terminal' }))).toBe(1001);
  });

  it('문자열로 온 sub 도 번호로 읽는다 — 계약은 정수이고 발급기 구현이 갈릴 수 있다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: '1001' }))).toBe(1001);
  });

  it('⛔ 안전 정수 밖이면 거부한다 — 반올림된 번호는 다른 단말을 가리킨다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: '9007199254740993' }))).toBeNull();
  });

  it('⛔ 0 과 음수는 어떤 단말도 가리키지 않는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 0 }))).toBeNull();
    expect(readTerminalIdFromToken(tokenWith({ sub: -1 }))).toBeNull();
  });

  it('⛔ 단말 «코드»(문자열)를 번호로 추측하지 않는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 'POP-01' }))).toBeNull();
  });

  it('토큰 모양이 아니면 null 이다 — 붙여넣기 실수를 등록 시도로 만들지 않는다', () => {
    expect(readTerminalIdFromToken('그냥-문자열')).toBeNull();
    expect(readTerminalIdFromToken('')).toBeNull();
    expect(readTerminalIdFromToken('header..signature')).toBeNull();
  });

  it('sub 가 없으면 null 이다', () => {
    expect(readTerminalIdFromToken(tokenWith({ kind: 'terminal' }))).toBeNull();
  });
});
