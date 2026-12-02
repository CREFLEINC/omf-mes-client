import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_DRAFT,
  qtyPerPackageOf,
  requiredFilled,
  toBody,
  validateDraft,
  type Draft,
} from './form';
import { defaultLocationOf } from './queries';
import { rowStatusOf, type Location } from './types';

const t = messages.stockDirectRegistration;

const material: Draft = {
  ...EMPTY_DRAFT,
  lotTypeCode: 'MATERIAL',
  itemId: '9101',
  warehouseId: '501',
  locationId: '601',
  quantity: '1000',
  manufacturedOn: '2026-12-02',
  packageUomId: '7102',
  packageCount: '10',
  reasonCode: 'OPENING_STOCK',
  remarks: '  기초 이관  ',
};

describe('rowStatusOf — 목록 상태', () => {
  it('반영이 결재 상태보다 먼저다', () => {
    expect(rowStatusOf({ statusCode: 'POSTED', approvalStatusCode: 'APPROVED' })).toBe('POSTED');
  });

  it('반영 전이면 가장 최근 결재 상태를 따른다', () => {
    expect(rowStatusOf({ statusCode: 'REGISTERED', approvalStatusCode: 'PENDING' })).toBe(
      'PENDING',
    );
    /* 마지막 승인이 곧 반영이라 「승인됐는데 반영 전」은 상태가 아니다. */
    expect(rowStatusOf({ statusCode: 'REGISTERED', approvalStatusCode: 'APPROVED' })).toBeNull();
    expect(rowStatusOf({ statusCode: 'REGISTERED', approvalStatusCode: 'REJECTED' })).toBe(
      'REJECTED',
    );
    expect(rowStatusOf({ statusCode: 'REGISTERED', approvalStatusCode: null })).toBeNull();
  });
});

describe('validateDraft — 필수 칸', () => {
  it('빈 입력은 LOT 종류 · 품목 · 수량 · 사유를 묻는다', () => {
    expect(validateDraft(EMPTY_DRAFT, 1, t.errors)).toEqual({
      lotTypeCode: t.errors.lotType,
      itemId: t.errors.item,
      quantity: t.errors.quantity,
      reasonCode: t.errors.reason,
    });
  });

  it('자재 · 생산은 창고 · 위치를, 반제품은 공장 · 투입할 공정을 묻는다', () => {
    const base = { ...EMPTY_DRAFT, itemId: '1', quantity: '5', reasonCode: 'OTHER' };
    expect(validateDraft({ ...base, lotTypeCode: 'PRODUCTION' }, 1, t.errors)).toEqual({
      warehouseId: t.errors.warehouse,
      locationId: t.errors.location,
    });
    expect(validateDraft({ ...base, lotTypeCode: 'WIP' }, null, t.errors)).toEqual({
      plantId: t.errors.plant,
      targetRoutingOperationId: t.errors.targetOperation,
    });
  });

  it('포장은 하나라도 넣으면 단위 · 포장 수를 함께 묻는다', () => {
    expect(validateDraft({ ...material, packageUomId: '' }, 1, t.errors)).toEqual({
      packageUomId: t.errors.packageUom,
    });
    expect(validateDraft({ ...material, packageCount: '2.5' }, 1, t.errors)).toEqual({
      packageCount: t.errors.packageCount,
    });
    expect(validateDraft({ ...material, packageUomId: '', packageCount: '' }, 1, t.errors)).toEqual(
      {},
    );
  });

  it('수량이 포장 수로 나누어떨어지지 않으면 막는다 — 소수 6자리로 딱 맞으면 받는다', () => {
    expect(validateDraft({ ...material, quantity: '10', packageCount: '3' }, 1, t.errors)).toEqual({
      packageCount: t.errors.packageIndivisible,
    });
    expect(validateDraft({ ...material, quantity: '10', packageCount: '4' }, 1, t.errors)).toEqual(
      {},
    );
    expect(validateDraft({ ...material, quantity: '0.3', packageCount: '3' }, 1, t.errors)).toEqual(
      {},
    );
  });

  it('비고는 500자까지', () => {
    expect(validateDraft({ ...material, remarks: 'a'.repeat(501) }, 1, t.errors)).toEqual({
      remarks: t.errors.remarks(500),
    });
  });
});

describe('toBody — 등록 본문', () => {
  it('자재는 창고 · 위치 · 포장 셋(포장당 수량 = 수량 ÷ 포장 수)을 싣는다', () => {
    expect(qtyPerPackageOf(material)).toBe(100);
    expect(toBody(material, 8401)).toEqual({
      lotTypeCode: 'MATERIAL',
      itemId: 9101,
      quantity: 1000,
      warehouseId: 501,
      locationId: 601,
      manufacturedOn: '2026-12-02',
      packageUomId: 7102,
      packageCount: 10,
      qtyPerPackage: 100,
      reasonCode: 'OPENING_STOCK',
      remarks: '기초 이관',
    });
  });

  it('반제품은 공장 · 투입할 공정만, 창고 · 위치 · 포장은 싣지 않는다', () => {
    expect(
      toBody(
        {
          ...material,
          lotTypeCode: 'WIP',
          targetRoutingOperationId: '7702',
          remarks: '',
        },
        8401,
      ),
    ).toEqual({
      lotTypeCode: 'WIP',
      itemId: 9101,
      quantity: 1000,
      plantId: 8401,
      targetRoutingOperationId: 7702,
      manufacturedOn: '2026-12-02',
      reasonCode: 'OPENING_STOCK',
    });
  });
});

describe('defaultLocationOf — 창고 기본 위치', () => {
  const loc = (locationId: number, systemRoleCode: string | null): Location =>
    ({ locationId, systemRoleCode, isActive: true }) as Location;

  it('사람이 만든 위치가 있으면 적치 대기, 없으면 창고 전체', () => {
    expect(defaultLocationOf([loc(1, 'PUTAWAY_STAGING'), loc(2, null)])?.locationId).toBe(1);
    expect(
      defaultLocationOf([loc(1, 'PUTAWAY_STAGING'), loc(3, 'WAREHOUSE_WHOLE')])?.locationId,
    ).toBe(3);
  });

  it('필수 칸이 다 차야 상신할 수 있다(자재는 창고 · 위치, 반제품은 공정)', () => {
    const material = {
      ...EMPTY_DRAFT,
      lotTypeCode: 'MATERIAL' as const,
      itemId: '1',
      quantity: '5',
      reasonCode: 'OTHER',
      warehouseId: '3',
      locationId: '',
    };
    expect(requiredFilled(EMPTY_DRAFT, 1)).toBe(false);
    expect(requiredFilled(material, 1)).toBe(false);
    expect(requiredFilled({ ...material, locationId: '31' }, 1)).toBe(true);
    const wip = {
      ...material,
      lotTypeCode: 'WIP' as const,
      warehouseId: '',
      targetRoutingOperationId: '',
    };
    expect(requiredFilled(wip, 1)).toBe(false);
    expect(requiredFilled({ ...wip, targetRoutingOperationId: '77' }, 1)).toBe(true);
  });
});
