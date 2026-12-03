import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  countCellStatus,
  hasForeignChange,
  editedLocationIds,
  inputBlockReason,
  planLocationSave,
  toInputRows,
  type CountLine,
  type CountLineSet,
  type UomScaleOf,
} from './count-lines';

const t = messages.stocktaking;

const line = (overrides: Partial<CountLine> = {}): CountLine => ({
  inventoryCountLineId: 1,
  lineNo: 1,
  locationId: 70,
  itemId: 500,
  lotId: 900,
  systemQty: 10,
  counted: false,
  countedQty: 0,
  varianceQty: null,
  uomId: 3,
  varianceReasonCode: null,
  countedAt: null,
  ...overrides,
});

const setOf = (items: CountLine[], total = items.length): CountLineSet => ({
  items,
  total,
  isComplete: items.length >= total,
});

const NOW = new Date(2026, 11, 3, 10, 0, 0);

describe('planLocationSave — 위치 하나 저장 본문', () => {
  it('이 위치의 줄을 다 읽지 못했으면 막는다', () => {
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([line()], 3),
      drafts: { 1: { countedQty: '10', varianceReason: '' } },
      isBlind: false,
      now: NOW,
    });

    expect(plan).toEqual({ kind: 'blocked', reason: t.actionReasons.saveTruncated });
  });

  it('고친 줄은 새 값으로, 고치지 않은 세었던 줄은 저장된 값으로 다시 싣고 미실사 줄은 뺀다', () => {
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([
        line({ inventoryCountLineId: 1 }),
        line({
          inventoryCountLineId: 2,
          lotId: 901,
          counted: true,
          countedQty: 8,
          varianceReasonCode: 'LOSS',
          countedAt: '2026-12-02T09:00:00+09:00',
        }),
        line({ inventoryCountLineId: 3, lotId: 902 }),
      ]),
      drafts: { 1: { countedQty: '10', varianceReason: '' } },
      isBlind: false,
      now: NOW,
    });

    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.savedLineIds).toEqual([1]);
    expect(plan.body.locationId).toBe(70);
    expect(plan.body.lines.map((entry) => entry.inventoryCountLineId)).toEqual([1, 2]);
    expect(plan.body.lines[1]).toMatchObject({
      countedQty: 8,
      varianceReasonCode: 'LOSS',
      countedAt: '2026-12-02T09:00:00+09:00',
    });
  });

  it('세었던 줄의 수량을 비우면 본문에서 빠진다(미실사로 돌린다)', () => {
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([line({ counted: true, countedQty: 10 })]),
      drafts: { 1: { countedQty: '', varianceReason: '' } },
      isBlind: false,
      now: NOW,
    });

    expect(plan.kind === 'ready' && plan.body.lines).toEqual([]);
  });

  it('장부와 다른데 차이 사유가 없으면 막는다 — 블라인드면 묻지 않는다', () => {
    const input = {
      locationId: 70,
      set: setOf([line()]),
      drafts: { 1: { countedQty: '7', varianceReason: '' } },
      now: NOW,
    };

    expect(planLocationSave({ ...input, isBlind: false })).toEqual({
      kind: 'blocked',
      reason: t.actionReasons.saveNeedsReason(1),
    });
    expect(planLocationSave({ ...input, isBlind: true }).kind).toBe('ready');
  });
});

describe('inputBlockReason · editedLocationIds', () => {
  it('고친 줄이 없으면 저장을 막고 그 사유를 말한다', () => {
    const rows = toInputRows({ lines: [line()], drafts: {}, isBlind: false, lockedLineIds: new Set() });

    expect(inputBlockReason(rows, false)).toBe(t.actionReasons.saveNothingEdited);
  });

  it('형식이 틀린 수량이 있으면 막는다', () => {
    const rows = toInputRows({
      lines: [line()],
      drafts: { 1: { countedQty: 'abc', varianceReason: '' } },
      isBlind: false,
      lockedLineIds: new Set(),
    });

    expect(inputBlockReason(rows, false)).toBe(t.actionReasons.saveInvalidQty(1));
  });

  /* 음수 실물 수량(사용자 지시 2026-12-03) — 칸 오류를 내고 저장을 막는다. 0은 받는다. */
  it('음수 수량은 칸 오류를 내고 저장을 막고, 0은 받는다', () => {
    const negative = toInputRows({
      lines: [line()],
      drafts: { 1: { countedQty: '-3', varianceReason: '' } },
      isBlind: true,
      lockedLineIds: new Set(),
    });

    expect(negative[0]?.qty).toEqual({ kind: 'invalid', message: t.errors.qtyNegative });
    expect(inputBlockReason(negative, false)).toBe(t.actionReasons.saveInvalidQty(1));

    const zero = toInputRows({
      lines: [line()],
      drafts: { 1: { countedQty: '0', varianceReason: '' } },
      isBlind: true,
      lockedLineIds: new Set(),
    });

    expect(zero[0]?.qty).toEqual({ kind: 'qty', value: 0 });
    expect(inputBlockReason(zero, false)).toBeNull();
  });

  it('고친 줄의 위치만 모은다', () => {
    const rows = toInputRows({
      lines: [
        line({ inventoryCountLineId: 1, locationId: 70 }),
        line({ inventoryCountLineId: 2, locationId: 71 }),
        line({ inventoryCountLineId: 3, locationId: 72 }),
      ],
      drafts: {
        1: { countedQty: '10', varianceReason: '' },
        3: { countedQty: '10', varianceReason: '' },
      },
      isBlind: false,
      lockedLineIds: new Set([2]),
    });

    expect(editedLocationIds(rows)).toEqual([70, 72]);
    expect(rows[1]?.isLocked).toBe(true);
  });
});

describe('countCellStatus — 「실사」 칸', () => {
  it('실사 줄이 없으면 「—」(실사 개시 뒤 들어온 재고)', () => {
    expect(countCellStatus([], {})).toEqual({ kind: 'none' });
  });

  it('저장하지 않은 입력이 있으면 입력 중', () => {
    expect(countCellStatus([line()], { 1: { countedQty: '3', varianceReason: '' } })).toEqual({
      kind: 'editing',
    });
  });

  it('전부 · 하나도 · 일부 세었는지를 가른다', () => {
    const done = line({ counted: true, countedQty: 10 });
    const open = line({ inventoryCountLineId: 2 });

    expect(countCellStatus([done], {})).toEqual({ kind: 'done' });
    expect(countCellStatus([open], {})).toEqual({ kind: 'uncounted' });
    expect(countCellStatus([done, open], {})).toEqual({ kind: 'partial', counted: 1, total: 2 });
  });
});

describe('toInputRows — 실물 수량 자릿수(QA C4 · A2)', () => {
  const ea = () => ({ code: 'EA', scale: 0 });
  const rowOf = (qty: string, uomOf: UomScaleOf = ea) =>
    toInputRows({
      lines: [line()],
      drafts: { 1: { countedQty: qty, varianceReason: 'R' } },
      isBlind: false,
      lockedLineIds: new Set(),
      uomOf,
    })[0];

  it('단위 소수 자릿수를 넘으면 칸 오류로 막는다 — 단위 이름과 자릿수를 말한다', () => {
    const row = rowOf('1.5');

    expect(row?.qty).toEqual({
      kind: 'invalid',
      message: '이 품목 단위(EA)는 소수 0자리까지 입력할 수 있습니다.',
    });
    expect(inputBlockReason(row === undefined ? [] : [row], false)).toBe(
      messages.stocktaking.actionReasons.saveInvalidQty(1),
    );
  });

  it('끝의 0은 자릿수로 세지 않는다 — 1.0 EA · 1.50 KG(소수 1자리)는 통과한다', () => {
    expect(rowOf('1.0')?.qty).toEqual({ kind: 'qty', value: 1 });
    expect(rowOf('1.50', () => ({ code: 'KG', scale: 1 }))?.qty).toEqual({ kind: 'qty', value: 1.5 });
  });

  it('단위를 모르면 서버 상한(소수 6자리)으로 본다', () => {
    const unknown = () => undefined;

    expect(rowOf('0.123456', unknown)?.qty.kind).toBe('qty');
    expect(rowOf('0.1234567', unknown)?.qty).toEqual({
      kind: 'invalid',
      message: '실물 수량은 소수 6자리까지 입력할 수 있습니다.',
    });
  });

  it('정수 14자리를 넘으면 막는다(서버 400 RANGE 전에)', () => {
    expect(rowOf('99999999999999')?.qty.kind).toBe('qty');
    expect(rowOf('100000000000000')?.qty).toEqual({
      kind: 'invalid',
      message: '실물 수량은 정수 14자리까지 입력할 수 있습니다.',
    });
  });
});

describe('hasForeignChange — 남의 변경 판정(QA B3 · PR #1881 리뷰)', () => {
  const mine = line({ inventoryCountLineId: 1 });
  const other = line({ inventoryCountLineId: 2 });
  const starts = { 1: { counted: false, countedQty: 0, varianceReasonCode: null } };

  it('내가 고친 줄의 서버 값이 고치기 시작할 때와 같으면 남의 변경이 아니다(남의 줄만 바뀜)', () => {
    expect(hasForeignChange(starts, [mine, { ...other, counted: true, countedQty: 5 }], [1])).toBe(false);
  });

  it('셌음 · 수량 · 사유 중 하나라도 바뀌었거나 줄이 사라졌거나 시작 값을 모르면 남의 변경이다', () => {
    expect(hasForeignChange(starts, [{ ...mine, counted: true, countedQty: 3 }], [1])).toBe(true);
    expect(hasForeignChange(starts, [{ ...mine, varianceReasonCode: 'X' }], [1])).toBe(true);
    expect(hasForeignChange(starts, [], [1])).toBe(true);
    expect(hasForeignChange({}, [mine], [1])).toBe(true);
  });
});
