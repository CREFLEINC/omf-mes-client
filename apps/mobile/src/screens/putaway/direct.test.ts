import type { InboundLotDetail } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  addVerdictOf,
  totalQtyText,
  groupPendingLots,
  modeTextOf,
  pendingSectionsOf,
  putawayProgressOf,
  reasonTextOf,
  toDirectDraft,
  verdictKindOf,
  verdictTextOf,
  type PendingLot,
} from './direct';

const d = messages.putaway.direct;

const lot = (overrides: Partial<PendingLot> = {}): PendingLot => ({
  lotId: 41,
  lotNo: 'RM-LOT-0101',
  itemId: 31,
  itemCode: 'RM-1001',
  itemName: '수지A',
  qty: 1000,
  uomCode: 'EA',
  lotStatusCode: 'NORMAL',
  inboundLotId: 5,
  inboundLotNo: 'IL-0005',
  supplierName: '대성정밀',
  inboundClosedAt: '2026-11-17T09:00:00Z',
  shortageQty: 0,
  shortageDate: null,
  ...overrides,
});

describe('적치 대기 LOT 묶음(피처 009)', () => {
  it('US1-1 입하 LOT · 품목으로 묶고 서버가 준 차례를 지킨다', () => {
    const groups = groupPendingLots([
      lot({ lotId: 1, lotNo: 'A-1' }),
      lot({ lotId: 2, lotNo: 'B-1', itemId: 32, itemCode: 'RM-2002', inboundLotNo: 'IL-0007' }),
      lot({ lotId: 3, lotNo: 'A-2' }),
    ]);

    expect(groups.map((group) => group.lots.map((each) => each.lotNo))).toEqual([
      ['A-1', 'A-2'],
      ['B-1'],
    ]);
    expect(groups[0]?.supplierName).toBe('대성정밀');
    expect(groups[0]?.inboundLotId).toBe(5);
  });

  it('입하 LOT 이 없는 이전 흐름 LOT 은 「입하 LOT 없음(이전 흐름)」 묶음', () => {
    const [group] = groupPendingLots([
      lot({ inboundLotId: undefined, inboundLotNo: undefined, supplierName: undefined }),
    ]);

    expect(group?.supplierName).toBe(d.noInboundLot);
    expect(group?.inboundLotId).toBeUndefined();
  });

  it('생산에 부족한 자재를 필요일 순으로 맨 위에 모으고 나머지는 공급사별로 묶는다', () => {
    const sections = pendingSectionsOf(
      groupPendingLots([
        lot({ lotId: 1, itemId: 1, itemCode: 'A' }),
        lot({
          lotId: 2,
          itemId: 2,
          itemCode: 'B',
          supplierName: '한빛케미칼',
          shortageQty: 5,
          shortageDate: '2026-12-29',
        }),
        lot({ lotId: 3, itemId: 3, itemCode: 'C', shortageQty: 9, shortageDate: '2026-12-26' }),
        lot({ lotId: 4, itemId: 4, itemCode: 'D', supplierName: '한빛케미칼' }),
      ]),
    );

    expect(
      sections.map(({ title, groups }) => [title, groups.map((group) => group.itemCode)]),
    ).toEqual([
      [messages.common.shortage.label, ['C', 'B']],
      ['대성정밀', ['A']],
      ['한빛케미칼', ['D']],
    ]);
  });

  it('불량 LOT 만 남은 자재는 부족해도 먼저 적치할 자재로 올리지 않는다', () => {
    const [section] = pendingSectionsOf(
      groupPendingLots([
        lot({ lotStatusCode: 'DEFECTIVE', shortageQty: 5, shortageDate: '2026-12-26' }),
      ]),
    );

    expect(section?.title).toBe('대성정밀');
  });
});

describe('적치 진척(사용자 지시 2026-11-23)', () => {
  const detail = (lots: Partial<InboundLotDetail['lots'][number]>[]): InboundLotDetail =>
    ({
      lots: lots.map((each, index) => ({
        lotId: index,
        lotNo: `L-${String(index)}`,
        lotQty: 1,
        lifecycleStatusCode: 'ACTIVE',
        statusCode: 'NORMAL',
        goodsReceived: false,
        dispositionStatusCode: null,
        ...each,
      })),
    }) as InboundLotDetail;

  it('적치(입고)된 LOT / 적치할 LOT — 대기 · 해제 · 반품 · 폐기 LOT 은 세지 않는다', () => {
    expect(
      putawayProgressOf(
        detail([
          { goodsReceived: true },
          {},
          { lifecycleStatusCode: 'WAITING' },
          { lifecycleStatusCode: 'VOIDED' },
          { dispositionStatusCode: 'RETURNED' },
          { dispositionStatusCode: 'DISPOSED' },
          { statusCode: 'HOLD', dispositionStatusCode: 'IN_PROGRESS' },
        ]),
      ),
    ).toEqual({ done: 1, total: 3, unit: 'LOT' });
  });

  it('LOT 마다 박스 수가 있으면 적치한 박스 수로 센다', () => {
    expect(
      putawayProgressOf(
        detail([
          { goodsReceived: true, boxCount: 20, qtyPerBox: 500, goodsReceivedQty: 10000 },
          { boxCount: 20, qtyPerBox: 500, goodsReceivedQty: 6000 },
          { boxCount: 4, qtyPerBox: 500 },
          { lifecycleStatusCode: 'VOIDED' },
        ]),
      ),
    ).toEqual({ done: 32, total: 44, unit: 'BOX' });
  });

  it('덜 찬 박스는 다 적치하기 전에는 세지 않는다', () => {
    expect(
      putawayProgressOf(detail([{ boxCount: 3, qtyPerBox: 500, goodsReceivedQty: 1200 }])),
    ).toEqual({ done: 2, total: 3, unit: 'BOX' });
  });

  it('박스 수가 없는 LOT 이 섞이면 LOT 수로 센다', () => {
    expect(
      putawayProgressOf(
        detail([{ goodsReceived: true, boxCount: 20, qtyPerBox: 500 }, { boxCount: null }]),
      ),
    ).toEqual({ done: 1, total: 2, unit: 'LOT' });
  });
});

describe('판정 · 이유 문구(피처 009)', () => {
  it('US1-3 지정 위치는 기록, US2-1 미지정은 확인, 그 밖은 막힘', () => {
    expect(verdictKindOf('DESIGNATED')).toBe('record');
    expect(verdictKindOf('UNDESIGNATED')).toBe('confirm');
    for (const code of [
      'NOT_FOUND',
      'INACTIVE',
      'OTHER_PLANT',
      'STAGING',
      'NOT_LEAF',
      'DEFECT_LOT_NEEDS_DEFECT_WAREHOUSE',
      'NORMAL_LOT_IN_DEFECT_WAREHOUSE',
      'RESTRICTED_LOCATION',
    ] as const) {
      expect(verdictKindOf(code)).toBe('blocked');
    }
  });

  it('US2-8 판정 코드로 PDA 문구를 꺼낸다 — 모르는 코드는 null', () => {
    expect(verdictTextOf('RESTRICTED_LOCATION')).toBe(d.verdict.RESTRICTED_LOCATION);
    expect(verdictTextOf('SOMETHING')).toBeNull();
    expect(reasonTextOf('RECEIVING')).toBe(d.reason.RECEIVING);
    expect(reasonTextOf('SOMETHING')).toBeNull();
    expect(modeTextOf('TEMPORARY')).toBe(d.mode.TEMPORARY);
    expect(modeTextOf(null)).toBeNull();
  });
});

describe('적치 기록 대기열 건(피처 009)', () => {
  const now = new Date(2026, 10, 18, 9, 42);

  it('US1-4 지정 위치는 확인 표시 없이 위치 · 업무 기준일을 실어 `:putaway` 로', () => {
    const draft = toDirectDraft(lot(), { locationId: 5, name: 'A-01-3' }, false, now, '900028');

    expect(draft.path).toBe('/logistics/putaway-pending-lots/41:putaway');
    expect(draft.method).toBe('POST');
    expect(draft.confirmation).toBe('pending');
    expect(draft.workerNo).toBe('900028');
    expect(draft.summary).toBe('RM-LOT-0101 → A-01-3');
    expect(draft.body).toEqual({
      locationId: 5,
      businessDate: '2026-11-18',
      occurredAt: now.toISOString(),
    });
  });

  it('일부만 적치하면 수량을 싣고, 수량을 주지 않으면 싣지 않는다', () => {
    const part = toDirectDraft(
      lot(),
      { locationId: 5, name: 'A-01-3' },
      false,
      now,
      '900028',
      6000,
    );
    const whole = toDirectDraft(lot(), { locationId: 5, name: 'A-01-3' }, false, now, '900028');

    expect(part.body).toMatchObject({ locationId: 5, qty: 6000 });
    expect(whole.body).not.toHaveProperty('qty');
  });

  it('US2-2 [미지정 위치 적치]는 confirmUndesignated=true 를 싣는다', () => {
    const draft = toDirectDraft(lot(), { locationId: 9, name: 'B-02-1' }, true, now, '900028');

    expect(draft.body).toMatchObject({ locationId: 9, confirmUndesignated: true });
  });
});

describe('addVerdictOf — 함께 적치할 목록에 더하기(사용자 지시 2026-12-10)', () => {
  const lot = (lotId: number, itemId = 31, lotStatusCode: 'NORMAL' | 'DEFECTIVE' = 'NORMAL') => ({
    lotId,
    itemId,
    lotStatusCode,
  });

  it('같은 품목 · 같은 판정이면 더한다', () => {
    expect(addVerdictOf([lot(1)], lot(2))).toBe('ok');
    expect(addVerdictOf([], lot(2))).toBe('ok');
  });

  it('이미 있으면 다시 더하지 않는다', () => {
    expect(addVerdictOf([lot(1), lot(2)], lot(2))).toBe('alreadyListed');
  });

  it('다른 품목 · 다른 판정은 더하지 않는다', () => {
    expect(addVerdictOf([lot(1)], lot(2, 32))).toBe('sameItemOnly');
    expect(addVerdictOf([lot(1)], lot(2, 31, 'DEFECTIVE'))).toBe('sameStatusOnly');
  });
});

describe('totalQtyText', () => {
  it('합계에 천 단위 쉼표와 단위를 붙인다', () => {
    expect(
      totalQtyText([
        { qty: 1200, uomCode: 'EA' },
        { qty: 600.5, uomCode: 'EA' },
      ]),
    ).toBe('1,800.5 EA');
  });
});
