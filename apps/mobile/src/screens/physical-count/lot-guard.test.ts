import { describe, expect, it } from 'vitest';

import { allowedItemTypesOf, lotRefusalOf } from './lot-guard';

const MATERIAL_WH = { warehouseTypeCode: 'MATERIAL', handledItemTypeCodes: [] as string[] };
const base = {
  lot: { lifecycleStatusCode: 'ACTIVE' },
  itemTypeCode: 'RAW_MATERIAL' as string | undefined,
  warehouseId: 1,
  warehouse: MATERIAL_WH as typeof MATERIAL_WH | null,
  stocks: [{ warehouseId: 1, onHandQty: 50 }],
};

describe('allowedItemTypesOf', () => {
  it('창고에 다루는 품목 유형이 채워져 있으면 그것을 따른다', () => {
    expect(
      allowedItemTypesOf({ warehouseTypeCode: 'MATERIAL', handledItemTypeCodes: ['FINISHED'] }),
    ).toEqual(['FINISHED']);
  });

  it('비어 있으면 창고 유형으로 정한다 — 자재 · 생산은 원부자재, 제품은 완제품 · 상품', () => {
    expect(allowedItemTypesOf({ warehouseTypeCode: 'MATERIAL', handledItemTypeCodes: [] })).toEqual(
      ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL'],
    );
    expect(allowedItemTypesOf({ warehouseTypeCode: 'PRODUCTION' })).toEqual([
      'RAW_MATERIAL',
      'SUBSIDIARY_MATERIAL',
    ]);
    expect(allowedItemTypesOf({ warehouseTypeCode: 'PRODUCT' })).toEqual([
      'FINISHED',
      'MERCHANDISE',
    ]);
  });

  it('일반 · 재공 · 재작업 창고는 품목 유형을 보지 않는다', () => {
    expect(allowedItemTypesOf({ warehouseTypeCode: 'GENERAL' })).toBeNull();
    expect(allowedItemTypesOf({ warehouseTypeCode: 'IN_PROCESS' })).toBeNull();
    expect(allowedItemTypesOf(null)).toBeNull();
  });
});

describe('lotRefusalOf', () => {
  it('이 창고에만 재고가 있는 정상 LOT 은 받는다(다른 위치여도)', () => {
    expect(lotRefusalOf(base)).toBeNull();
  });

  it('입고 검사 대기 · 취소 LOT 은 막는다', () => {
    expect(lotRefusalOf({ ...base, lot: { lifecycleStatusCode: 'WAITING' } })).toEqual({
      kind: 'waiting',
    });
    expect(lotRefusalOf({ ...base, lot: { lifecycleStatusCode: 'VOIDED' } })).toEqual({
      kind: 'voided',
    });
  });

  it('이 창고에 두는 품목 유형이 아니면 막는다', () => {
    expect(lotRefusalOf({ ...base, itemTypeCode: 'FINISHED' })).toEqual({
      kind: 'itemType',
      itemTypeCode: 'FINISHED',
    });
  });

  it('다른 창고에 재고가 있으면 막는다 — 이 창고에도 있어도 막는다', () => {
    expect(
      lotRefusalOf({
        ...base,
        stocks: [
          { warehouseId: 1, onHandQty: 10 },
          { warehouseId: 7, onHandQty: 5 },
          { warehouseId: 8, onHandQty: 0 },
        ],
      }),
    ).toEqual({ kind: 'otherWarehouse', warehouseIds: [7] });
  });

  it('어디에도 재고가 없으면(생산 투입 · 출고 완료) 막는다', () => {
    expect(lotRefusalOf({ ...base, stocks: [] })).toEqual({ kind: 'noStock' });
    expect(lotRefusalOf({ ...base, stocks: [{ warehouseId: 1, onHandQty: 0 }] })).toEqual({
      kind: 'noStock',
    });
  });

  it('창고 설정을 받지 못해도 같은 창고 재고는 받는다 — 실사 창고 번호로 가른다', () => {
    expect(lotRefusalOf({ ...base, warehouse: null, itemTypeCode: 'FINISHED' })).toBeNull();
  });

  it('창고를 알 수 없는 재고 줄이 있으면 확인 실패로 막는다', () => {
    expect(
      lotRefusalOf({
        ...base,
        stocks: [
          { warehouseId: 1, onHandQty: 50 },
          { warehouseId: null, onHandQty: 30 },
        ],
      }),
    ).toEqual({ kind: 'stockFailed' });
  });

  it('품목 유형을 모르면 유형 검사는 건너뛴다', () => {
    expect(lotRefusalOf({ ...base, itemTypeCode: undefined })).toBeNull();
  });
});
