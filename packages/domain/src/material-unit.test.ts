import { describe, expect, it } from 'vitest';

import { isMaterialItemType, materialUnitOf } from './index';

const INBOUND = 'RM-2041|25|261216|V0031|0003';
const SHARED = 'M00000320261216000105QZC4A8SQPKAJU';

describe('materialUnitOf', () => {
  it('입하 번호는 꼬리를 보고 박스와 소포장을 가린다', () => {
    expect(materialUnitOf(INBOUND)).toBe('box');
    expect(materialUnitOf(`${INBOUND}-S1`)).toBe('smallPack');
    expect(materialUnitOf(`${INBOUND}-S1-S2`)).toBe('smallPack');
  });

  it('생산 LOT 과 모양이 같은 번호는 자재라고 알 때만 가린다', () => {
    expect(materialUnitOf(SHARED)).toBeNull();
    expect(materialUnitOf(`${SHARED}-S1`)).toBeNull();
    expect(materialUnitOf(SHARED, true)).toBe('box');
    expect(materialUnitOf(`${SHARED}-S1`, true)).toBe('smallPack');
  });
});

describe('isMaterialItemType', () => {
  it('반제품은 생산할 수도 있어 자재로 보지 않는다', () => {
    expect(isMaterialItemType('RAW_MATERIAL')).toBe(true);
    expect(isMaterialItemType('SUBSIDIARY_MATERIAL')).toBe(true);
    expect(isMaterialItemType('SEMI_FINISHED')).toBe(false);
    expect(isMaterialItemType(undefined)).toBe(false);
  });
});
