import { describe, expect, it } from 'vitest';

import {
  buildProductionPlanCreate,
  buildProductionPlanUpdate,
  remainingPlanQtyText,
  summarizeProductionPlanQuantities,
  validateProductionPlanDraft,
  type ProductionPlanDraft,
} from './editor-model';

const validDraft = (overrides: Partial<ProductionPlanDraft> = {}): ProductionPlanDraft => ({
  planDate: '2026-08-22',
  plannedQty: '12.5',
  bomId: '9001',
  routingId: '9101',
  plannedLineId: '',
  plannedShiftId: '',
  remarks: '',
  ...overrides,
});

const baseline = {
  planDate: '2026-08-22',
  plannedQty: 12.5,
  bomId: 9001,
  routingId: 9101,
  plannedLineId: 9201,
  plannedShiftId: 9401,
  remarks: '기존 비고',
};

describe('production-plan editor model', () => {
  it('reports only required errors for an empty draft', () => {
    expect(
      validateProductionPlanDraft({
        planDate: ' ',
        plannedQty: '',
        bomId: '\t',
        routingId: '',
        plannedLineId: '',
        plannedShiftId: '',
        remarks: ' ',
      }),
    ).toEqual({
      planDate: 'REQUIRED',
      plannedQty: 'REQUIRED',
      bomId: 'REQUIRED',
      routingId: 'REQUIRED',
    });
  });

  it.each([
    ['calendar rollover', { planDate: '2026-02-30' }, { planDate: 'INVALID_DATE' }],
    ['non-finite quantity', { plannedQty: 'Infinity' }, { plannedQty: 'INVALID_QUANTITY' }],
    ['non-positive quantity', { plannedQty: '0' }, { plannedQty: 'INVALID_QUANTITY' }],
    ['invalid BOM ID', { bomId: '0' }, { bomId: 'INVALID_SELECTION' }],
    ['invalid routing ID', { routingId: '9007199254740992' }, { routingId: 'INVALID_SELECTION' }],
    [
      'invalid optional line ID',
      { plannedLineId: '-1', plannedShiftId: '9401' },
      { plannedLineId: 'INVALID_SELECTION' },
    ],
    ['invalid shift ID', { plannedShiftId: '0' }, { plannedShiftId: 'INVALID_SELECTION' }],
  ])('rejects %s', (_name, draft, errors) => {
    expect(validateProductionPlanDraft(validDraft(draft))).toEqual(errors);
  });

  it('builds the exact generated create body from a valid complete draft', () => {
    expect(
      buildProductionPlanCreate(
        validDraft({
          planDate: ' 2026-08-22 ',
          plannedQty: '12.5',
          bomId: '9001',
          routingId: '9101',
          plannedLineId: '9201',
          plannedShiftId: '9401',
          remarks: ' Preserve this text ',
        }),
        { productionOrderId: 8001, uomId: 8002 },
      ),
    ).toEqual({
      ok: true,
      body: {
        productionOrderId: 8001,
        planDate: '2026-08-22',
        plannedQty: 12.5,
        uomId: 8002,
        bomId: 9001,
        routingId: 9101,
        plannedLineId: 9201,
        plannedShiftId: 9401,
        remarks: ' Preserve this text ',
      },
    });
  });

  it('omits optional create fields and returns errors instead of an invalid partial body', () => {
    expect(
      buildProductionPlanCreate(validDraft(), { productionOrderId: 8001, uomId: 8002 }),
    ).toEqual({
      ok: true,
      body: {
        productionOrderId: 8001,
        planDate: '2026-08-22',
        plannedQty: 12.5,
        uomId: 8002,
        bomId: 9001,
        routingId: 9101,
      },
    });
    expect(
      buildProductionPlanCreate(validDraft({ plannedQty: '0' }), {
        productionOrderId: 8001,
        uomId: 8002,
      }),
    ).toEqual({ ok: false, errors: { plannedQty: 'INVALID_QUANTITY' } });
  });

  it('builds only changed update fields and sends explicit null when optional values are cleared', () => {
    expect(
      buildProductionPlanUpdate(
        validDraft({
          planDate: ' 2026-08-23 ',
          plannedLineId: '',
          remarks: '   ',
        }),
        baseline,
      ),
    ).toEqual({
      ok: true,
      body: { planDate: '2026-08-23', plannedLineId: null, plannedShiftId: null, remarks: null },
    });
  });

  it('distinguishes unchanged optional values from new values in a partial update', () => {
    expect(
      buildProductionPlanUpdate(
        validDraft({ plannedLineId: '9201', plannedShiftId: '9401', remarks: '기존 비고' }),
        baseline,
      ),
    ).toEqual({ ok: true, body: {} });
    expect(
      buildProductionPlanUpdate(
        validDraft({ plannedLineId: '9301', plannedShiftId: '9401', remarks: '새 비고' }),
        baseline,
      ),
    ).toEqual({
      ok: true,
      body: { plannedLineId: 9301, remarks: '새 비고' },
    });
  });

  it('생산 라인을 고르면 교대가 필수이고, 교대는 등록 · 수정 본문에 실린다(사용자 결정 2026-12-02)', () => {
    expect(validateProductionPlanDraft(validDraft({ plannedLineId: '9201' }))).toEqual({
      plannedShiftId: 'REQUIRED',
    });
    expect(validateProductionPlanDraft(validDraft())).toEqual({});
    expect(
      buildProductionPlanCreate(validDraft({ plannedLineId: '9201', plannedShiftId: '9401' }), {
        productionOrderId: 1,
        uomId: 2,
      }),
    ).toMatchObject({ ok: true, body: { plannedLineId: 9201, plannedShiftId: 9401 } });
    expect(
      buildProductionPlanUpdate(
        validDraft({ plannedLineId: '9201', plannedShiftId: '9402', remarks: '기존 비고' }),
        baseline,
      ),
    ).toEqual({ ok: true, body: { plannedShiftId: 9402 } });
  });

  it('교대는 라인과 함께만 보낸다 — 라인을 비우면 교대도 비운다(서버 #1207)', () => {
    const created = buildProductionPlanCreate(validDraft({ plannedShiftId: '9401' }), {
      productionOrderId: 1,
      uomId: 2,
    });
    expect(created.ok && 'plannedShiftId' in created.body).toBe(false);
    expect(
      buildProductionPlanUpdate(
        validDraft({ plannedLineId: '', plannedShiftId: '9401', remarks: '기존 비고' }),
        baseline,
      ),
    ).toEqual({ ok: true, body: { plannedLineId: null, plannedShiftId: null } });
  });

  it('does not build a partial update when the full editable draft is invalid', () => {
    expect(buildProductionPlanUpdate(validDraft({ routingId: '' }), baseline)).toEqual({
      ok: false,
      errors: { routingId: 'REQUIRED' },
    });
  });

  it('summarizes empty, under, matched, and over plan quantities', () => {
    expect(summarizeProductionPlanQuantities(10, [])).toEqual({
      planCount: 0,
      totalPlannedQty: 0,
      remainingQty: 10,
      relation: 'empty',
    });
    expect(summarizeProductionPlanQuantities(10, [3, 2])).toEqual({
      planCount: 2,
      totalPlannedQty: 5,
      remainingQty: 5,
      relation: 'under',
    });
    expect(summarizeProductionPlanQuantities(10, [4, 6])).toEqual({
      planCount: 2,
      totalPlannedQty: 10,
      remainingQty: 0,
      relation: 'matched',
    });
    expect(summarizeProductionPlanQuantities(10, [8, 3])).toEqual({
      planCount: 2,
      totalPlannedQty: 11,
      remainingQty: -1,
      relation: 'over',
    });
  });

  it('matches floating quantities within machine precision and throws for invalid summary input', () => {
    expect(summarizeProductionPlanQuantities(0.3, [0.1, 0.2])).toEqual({
      planCount: 2,
      totalPlannedQty: 0.30000000000000004,
      remainingQty: 0,
      relation: 'matched',
    });
    expect(() => summarizeProductionPlanQuantities(Number.NaN, [])).toThrow(Error);
    expect(() => summarizeProductionPlanQuantities(1, [-1])).toThrow(Error);
  });
});

describe('remainingPlanQtyText — 새 계획 줄의 수량 기본값', () => {
  it('오더 수량에서 이미 잡은 계획을 뺀 잔량이다', () => {
    expect(remainingPlanQtyText(1000, [])).toBe('1000');
    expect(remainingPlanQtyText(1000, ['300', '200.5'])).toBe('499.5');
  });

  it('잔량이 없거나 넘쳤으면 비운다 — 0 을 넣으면 저장이 막힌다', () => {
    expect(remainingPlanQtyText(1000, ['1000'])).toBe('');
    expect(remainingPlanQtyText(1000, ['1200'])).toBe('');
  });

  it('숫자가 아니거나 빈 칸이 있으면 합계를 믿을 수 없어 비운다', () => {
    expect(remainingPlanQtyText(1000, [''])).toBe('');
    expect(remainingPlanQtyText(1000, ['abc'])).toBe('');
  });
});

it('자동 날짜 출처를 생성·날짜 수정 본문에 싣고 날짜 외 수정에는 출처를 덮어쓰지 않는다', () => {
  const created = buildProductionPlanCreate(validDraft({ planDateSourceCode: 'SYSTEM' }), {
    productionOrderId: 1,
    uomId: 2,
  });
  expect(created).toMatchObject({ ok: true, body: { planDateSourceCode: 'SYSTEM' } });
  const updated = buildProductionPlanUpdate(
    validDraft({
      planDate: '2026-08-23',
      planDateSourceCode: 'USER',
      plannedLineId: '9201',
      plannedShiftId: '9401',
      remarks: '기존 비고',
    }),
    baseline,
  );
  expect(updated).toMatchObject({
    ok: true,
    body: { planDate: '2026-08-23', planDateSourceCode: 'USER' },
  });
  const quantity = buildProductionPlanUpdate(
    validDraft({
      plannedQty: '13',
      planDateSourceCode: 'SYSTEM',
      plannedLineId: '9201',
      plannedShiftId: '9401',
      remarks: '기존 비고',
    }),
    baseline,
  );
  expect(quantity).toEqual({ ok: true, body: { plannedQty: 13 } });
});

describe('준비 시간', () => {
  const base = {
    planDate: '2026-12-29',
    plannedQty: '10',
    bomId: '1',
    routingId: '1',
    plannedLineId: '31',
    plannedShiftId: '41',
    remarks: '',
  };
  const baseline = {
    planDate: '2026-12-29',
    plannedQty: 10,
    bomId: 1,
    routingId: 1,
    plannedLineId: 31,
    plannedShiftId: 41,
    remarks: null,
  };

  it('등록할 때 비우면 보내지 않고, 0은 그대로 보낸다', () => {
    const body = (setupMinutes: string) => {
      const built = buildProductionPlanCreate(
        { ...base, setupMinutes },
        { productionOrderId: 1, uomId: 1 },
      );
      return built.ok ? built.body : null;
    };
    expect(body('')).not.toHaveProperty('setupMinutes');
    expect(body('0')).toMatchObject({ setupMinutes: 0 });
  });

  it('수정할 때 바뀐 값만 보내고, 비우면 자동으로 되돌린다', () => {
    const body = (setupMinutes: string, saved?: number) => {
      const built = buildProductionPlanUpdate(
        { ...base, setupMinutes },
        saved === undefined ? baseline : { ...baseline, setupMinutes: saved },
      );
      return built.ok ? built.body : null;
    };
    expect(body('')).toEqual({});
    expect(body('60', 60)).toEqual({});
    expect(body('30', 60)).toEqual({ setupMinutes: 30 });
    expect(body('', 60)).toEqual({ setupMinutes: null });
  });

  it.each(['-1', '1441', '1.5', 'abc'])('「%s」은 거부한다', (setupMinutes) => {
    expect(validateProductionPlanDraft({ ...base, setupMinutes })).toEqual({
      setupMinutes: 'INVALID_SETUP_MINUTES',
    });
  });
});
