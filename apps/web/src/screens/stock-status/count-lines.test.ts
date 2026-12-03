import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  countCellStatus,
  editedLocationIds,
  inputBlockReason,
  planLocationSave,
  toInputRows,
  type CountLine,
  type CountLineSet,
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
