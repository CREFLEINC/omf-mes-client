import { describe, expect, it } from 'vitest';

import { readEquipmentId } from './screen-params';

const params = (query: string): URLSearchParams => new URLSearchParams(query);

describe('readEquipmentId', () => {
  it('주소의 설비 번호를 읽는다', () => {
    expect(readEquipmentId(params('equipmentId=5101'))).toBe(5101);
  });

  it('없으면 조회할 것이 없다', () => {
    expect(readEquipmentId(params(''))).toBeNull();
  });

  it('있을 수 없는 값은 조회에 싣지 않는다 — 서버가 거절할 요청을 화면이 한 번 더 만든다', () => {
    expect(readEquipmentId(params('equipmentId='))).toBeNull();
    expect(readEquipmentId(params('equipmentId=%20'))).toBeNull();
    expect(readEquipmentId(params('equipmentId=0'))).toBeNull();
    expect(readEquipmentId(params('equipmentId=-3'))).toBeNull();
    expect(readEquipmentId(params('equipmentId=1.5'))).toBeNull();
    expect(readEquipmentId(params('equipmentId=abc'))).toBeNull();
  });

  it('안전한 정수 범위를 넘는 값도 받지 않는다', () => {
    expect(readEquipmentId(params('equipmentId=99999999999999999999'))).toBeNull();
  });

  it('숫자처럼 «읽히는» 글자를 번호로 삼지 않는다', () => {
    expect(readEquipmentId(params('equipmentId=0x10'))).toBeNull();
    expect(readEquipmentId(params('equipmentId=1e3'))).toBeNull();
    expect(readEquipmentId(params('equipmentId=%2B5101'))).toBeNull();
  });
});
