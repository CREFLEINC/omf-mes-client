import { describe, expect, it } from 'vitest';

import { appendDigit } from './numeric-keypad';

describe('appendDigit — 기본(식별자 칸)', () => {
  it('0 으로 시작하는 값을 그대로 쌓는다 — 사번을 칠 수 있어야 한다', () => {
    expect(appendDigit('0', '1')).toBe('01');
    expect(appendDigit('01', '2')).toBe('012');
  });

  it('0 이 아닌 값에도 그대로 붙는다', () => {
    expect(appendDigit('1', '1')).toBe('11');
    expect(appendDigit('', '5')).toBe('5');
  });
});

describe('appendDigit — 켰을 때(수량 칸)', () => {
  it('0 뒤에 숫자를 누르면 그 숫자로 바뀐다', () => {
    expect(appendDigit('0', '1', true)).toBe('1');
  });

  it('0 을 두 번 눌러도 0 하나다', () => {
    expect(appendDigit('0', '0', true)).toBe('0');
  });

  it('0 이 아닌 값에는 그대로 붙는다', () => {
    expect(appendDigit('1', '1', true)).toBe('11');
    expect(appendDigit('', '5', true)).toBe('5');
  });

  it('소수점 뒤에는 0 도 그대로 붙는다', () => {
    expect(appendDigit('0.', '5', true)).toBe('0.5');
    expect(appendDigit('0.', '0', true)).toBe('0.0');
  });
});
