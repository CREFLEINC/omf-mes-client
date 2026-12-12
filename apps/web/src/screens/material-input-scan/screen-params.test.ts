import { describe, expect, it } from 'vitest';

import { readWorkOrderId, WORK_ORDER_PARAM } from './screen-params';

const params = (value: string | null): URLSearchParams =>
  new URLSearchParams(value === null ? '' : `${WORK_ORDER_PARAM}=${value}`);

describe('readWorkOrderId', () => {
  it('양의 정수를 읽는다', () => {
    expect(readWorkOrderId(params('7801'))).toBe(7801);
  });

  it('키가 없으면 null이다', () => {
    expect(readWorkOrderId(params(null))).toBeNull();
  });

  it('빈 값을 0으로 읽지 않는다', () => {
    expect(readWorkOrderId(params(''))).toBeNull();
  });

  it('공백이 섞인 값을 받지 않는다', () => {
    expect(readWorkOrderId(params('%2012%20'))).toBeNull();
  });

  it.each(['0', '-1', '1.5', 'abc', '1e3'])('있을 수 없는 값(%s)은 null이다', (value) => {
    expect(readWorkOrderId(params(value))).toBeNull();
  });

  it('안전 정수 범위를 넘긴 값은 null이다', () => {
    expect(readWorkOrderId(params('9007199254740993'))).toBeNull();
  });
});
