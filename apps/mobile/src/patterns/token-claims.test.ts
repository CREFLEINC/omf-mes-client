import { describe, expect, it } from 'vitest';

import { readTerminalClaims, readTerminalIdFromToken } from './token-claims';

const tokenWith = (payload: unknown): string => {
  const body = btoa(JSON.stringify(payload))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

  return `header.${body}.signature`;
};

describe('단말 토큰에서 단말 번호 읽기', () => {
  it('sub 가 단말 번호다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 1001 }))).toBe(1001);
  });

  it('sub 가 글자로 와도 번호로 읽는다 — 서버가 문자열로 싣기도 한다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: '1001' }))).toBe(1001);
  });

  it('terminalCode·plantId 가 없어도 읽는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 1001, iss: 'omf-mes' }))).toBe(1001);
  });

  it('채움 문자 없는 본문도 읽는다 — 실제 토큰에는 붙지 않는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 42, iat: 1757000000 }))).toBe(42);
  });

  it('안전 정수 밖이면 읽지 않는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: '9007199254740993' }))).toBeNull();
  });

  it('0 이하는 단말 번호가 아니다', () => {
    expect(readTerminalIdFromToken(tokenWith({ sub: 0 }))).toBeNull();
    expect(readTerminalIdFromToken(tokenWith({ sub: -1 }))).toBeNull();
  });

  it('sub 가 없으면 읽지 않는다', () => {
    expect(readTerminalIdFromToken(tokenWith({ terminalCode: 'SYN-TERM-01' }))).toBeNull();
  });

  it('토큰이 아닌 QR은 오류가 아니라 null이다', () => {
    expect(readTerminalIdFromToken('https://example.test/anything')).toBeNull();
  });

  it('세 도막이 아니면 읽지 않는다', () => {
    expect(readTerminalIdFromToken('header.body')).toBeNull();
  });

  it('본문이 깨져 있으면 읽지 않는다', () => {
    expect(readTerminalIdFromToken('header.@@@.signature')).toBeNull();
  });
});

describe('단말 토큰에서 보여 줄 값 읽기', () => {
  it('코드와 공장을 읽는다', () => {
    expect(
      readTerminalClaims(tokenWith({ sub: 7, terminalCode: 'SYN-PDA-01', plantId: 3 })),
    ).toEqual({ terminalId: 7, terminalCode: 'SYN-PDA-01', plantId: 3 });
  });

  it('코드가 없어도 번호는 읽는다', () => {
    expect(readTerminalClaims(tokenWith({ sub: 7, plantId: 3 }))).toEqual({
      terminalId: 7,
      terminalCode: null,
      plantId: 3,
    });
  });

  it('공장이 없어도 번호는 읽는다', () => {
    expect(readTerminalClaims(tokenWith({ sub: 7 }))).toEqual({
      terminalId: 7,
      terminalCode: null,
      plantId: null,
    });
  });

  it('번호가 없으면 아무것도 내지 않는다', () => {
    expect(readTerminalClaims(tokenWith({ terminalCode: 'SYN-PDA-01' }))).toBeNull();
  });

  it('토큰이 아니면 아무것도 내지 않는다', () => {
    expect(readTerminalClaims('그냥 문자열')).toBeNull();
  });
});
