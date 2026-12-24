import { describe, expect, it } from 'vitest';
import { LOT_PARAM, readLotId } from './screen-params';

describe('주소가 실은 생산LOT', () => {
  it('양의 정수만 읽는다 — 없거나 0 이하면 조회 자체가 서지 않는다', () => {
    expect(readLotId(new URLSearchParams(`${LOT_PARAM}=90202`))).toBe(90202);
    expect(readLotId(new URLSearchParams())).toBeNull();
    expect(readLotId(new URLSearchParams(`${LOT_PARAM}=0`))).toBeNull();
    expect(readLotId(new URLSearchParams(`${LOT_PARAM}=-3`))).toBeNull();
    expect(readLotId(new URLSearchParams(`${LOT_PARAM}=abc`))).toBeNull();
  });
});
