import type { MaterialReadinessLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  itemRequestLines,
  lineStatusText,
  readState,
  toSearchParams,
  unitPlan,
  unitQty,
} from './model';

const t = messages.materialReadiness;

const line = (overrides: Partial<MaterialReadinessLine>): MaterialReadinessLine => ({
  productionWarehouseId: 1,
  productionWarehouseCode: 'W',
  productionWarehouseName: '합성 창고',
  itemId: 2,
  itemCode: 'I',
  itemName: '합성 자재',
  uomCode: 'KG',
  requiredQty: 100,
  stockQty: 0,
  inTransitQty: 0,
  pendingIssueQty: 0,
  shortageQty: 100,
  materialWarehouseQty: 5000,
  carryUnit: { unitName: '파렛트', qtyPerUnit: 1000 },
  statusCode: 'SHORT',
  ...overrides,
});

describe('운반 단위', () => {
  it('부족을 운반 단위로 올림한다', () => {
    const plan = unitPlan(line({}), 1550);
    expect(plan.suggested).toBe(2);
    expect(unitQty(plan, plan.suggested)).toBe(2000);
  });

  it('자재 창고 재고로 채울 수 있는 개수까지만 제안한다', () => {
    expect(unitPlan(line({ materialWarehouseQty: 3900 }), 4800).suggested).toBe(3);
  });

  it('소수 단위 수량도 딱 맞으면 한 개를 더 올리지 않는다', () => {
    const carryUnit = { unitName: '팩', qtyPerUnit: 0.1 };
    expect(unitPlan(line({ carryUnit }), 0.3).suggested).toBe(3);
  });

  it('운반 단위가 없으면 부족한 양을 그대로 요청한다', () => {
    const plan = unitPlan(line({ carryUnit: null }), 12.5);
    expect(unitQty(plan, plan.suggested)).toBe(12.5);
  });

  it('운반 단위가 없는 자재는 운반 개수를 null 로 보낸다', () => {
    const [request] = itemRequestLines([
      {
        ...line({ carryUnit: null, shortageQty: 12.5 }),
        arrivalDueDate: null,
        dueCode: null,
        usages: [],
      },
    ]);
    expect(request).toEqual({
      productionWarehouseId: 1,
      itemId: 2,
      requestedQty: 12.5,
      carryUnitCount: null,
      workOrderId: null,
    });
  });
});

describe('자재 상태', () => {
  it('자재 창고에도 모자라면 먼저 알린다', () => {
    expect(lineStatusText(line({ materialWarehouseQty: 10 }), 'OVERDUE')).toBe(
      t.lineStatus.noMaterialStock,
    );
  });

  it('이동 중만으로 채워지면 이동 중, 아니면 출고 대기다', () => {
    const coming = line({ shortageQty: 0, statusCode: 'INCOMING' });
    expect(lineStatusText({ ...coming, inTransitQty: 100 }, 'LATER')).toBe(t.lineStatus.inTransit);
    expect(lineStatusText({ ...coming, inTransitQty: 40, pendingIssueQty: 60 }, 'LATER')).toBe(
      t.lineStatus.pendingIssue,
    );
  });
});

describe('주소', () => {
  it('조건을 주소에 담고 그대로 되읽는다', () => {
    const state = readState(
      new URLSearchParams('view=item&pw=7&from=2026-12-22&to=2026-12-26&st=SHORT&page=2&id=7-3'),
      '2026-12-21',
    );
    expect(readState(toSearchParams(state), '2026-12-21')).toEqual(state);
    expect(state.id).toBe('7-3');
  });

  it('생산일 기간은 31일을 넘기지 않는다', () => {
    const { filters } = readState(
      new URLSearchParams('from=2026-12-01&to=2027-03-01'),
      '2026-12-21',
    );
    expect(filters.to).toBe('2026-12-31');
  });

  it('조건이 없으면 오늘부터 7일을 본다', () => {
    const { filters } = readState(new URLSearchParams(), '2026-12-28');
    expect([filters.from, filters.to]).toEqual(['2026-12-28', '2027-01-03']);
  });
});
