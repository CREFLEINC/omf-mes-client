import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { setDraftReason } from '../stocktaking/line-draft';
import { toOccurredAt } from '../stocktaking/line-replace-request';

import {
  countCellStatus,
  hasForeignChange,
  editedLocationIds,
  hasEditedLine,
  inputBlockReason,
  linesOfLocationRow,
  patchLineDraft,
  planLocationSave,
  toInputRows,
  visibleOtherLines,
  liveVarianceOf,
  withBookAtEntry,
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
  currentQty: null,
  adjustmentLockCode: null,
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
    const rows = toInputRows({
      lines: [line()],
      drafts: {},
      isBlind: false,
      lockedLineIds: new Set(),
    });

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

describe('linesOfLocationRow — 위치별 목록 한 줄의 실사 줄', () => {
  const row = { itemId: 500, lotId: 900 };
  const here = line({ locationId: 71 });
  const before = line({ inventoryCountLineId: 2, locationId: 70, counted: true });

  it('이 위치에서 센 줄이 있으면 그 줄만 본다', () => {
    expect(linesOfLocationRow(row, [here], [here, before])).toEqual([here]);
  });

  it('센 뒤 옮긴 LOT 은 옮기기 전 위치의 실사 줄을 본다', () => {
    const other = line({ inventoryCountLineId: 3, lotId: 901 });

    expect(linesOfLocationRow(row, [other], [before, other])).toEqual([before]);
  });

  it('실사에 없는 LOT 은 비고, 아직 읽지 못했으면 정하지 않는다', () => {
    expect(linesOfLocationRow(row, [], [])).toEqual([]);
    expect(linesOfLocationRow(row, undefined, [before])).toBeUndefined();
    expect(linesOfLocationRow(row, [], undefined)).toBeUndefined();
  });

  it('LOT 이 없는 재고는 다른 위치의 줄로 채우지 않는다', () => {
    expect(linesOfLocationRow({ itemId: 500, lotId: null }, [], [line({ lotId: null })])).toEqual(
      [],
    );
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
    expect(rowOf('1.50', () => ({ code: 'KG', scale: 1 }))?.qty).toEqual({
      kind: 'qty',
      value: 1.5,
    });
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
    expect(hasForeignChange(starts, [mine, { ...other, counted: true, countedQty: 5 }], [1])).toBe(
      false,
    );
  });

  it('셌음 · 수량 · 사유 중 하나라도 바뀌었거나 줄이 사라졌거나 시작 값을 모르면 남의 변경이다', () => {
    expect(hasForeignChange(starts, [{ ...mine, counted: true, countedQty: 3 }], [1])).toBe(true);
    expect(hasForeignChange(starts, [{ ...mine, varianceReasonCode: 'X' }], [1])).toBe(true);
    expect(hasForeignChange(starts, [], [1])).toBe(true);
    expect(hasForeignChange({}, [mine], [1])).toBe(true);
  });
});

describe('patchLineDraft — 한쪽만 고쳐도 저장된 다른 값이 남는다(사용자 보고 · omf-all-around#405)', () => {
  const counted = line({
    counted: true,
    countedQty: 8,
    varianceQty: -2,
    varianceReasonCode: 'MISPLACED',
  });
  const rowsOf = (drafts: Parameters<typeof toInputRows>[0]['drafts']) =>
    toInputRows({ lines: [counted], drafts, isBlind: false, lockedLineIds: new Set() });

  it('옛 방식(빈 초안에 사유만)은 저장된 실물 수량을 칸에서 지운다 — 고친 원인', () => {
    const [row] = rowsOf(setDraftReason({}, counted.inventoryCountLineId, 'DAMAGED'));

    expect(row?.qtyText).toBe('');
  });

  it('센 줄에서 차이 사유만 고르면 저장된 실물 수량이 그대로 보이고 저장 본문에도 실린다', () => {
    const drafts = patchLineDraft({}, counted, { varianceReason: 'DAMAGED' });
    const [row] = rowsOf(drafts);

    expect(row?.qtyText).toBe('8');
    expect(row?.reasonCode).toBe('DAMAGED');
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([counted]),
      drafts,
      isBlind: false,
      now: NOW,
    });
    expect(plan.kind === 'ready' && plan.body.lines[0]?.countedQty).toBe(8);
  });

  it('실물 수량만 고치면 저장된 차이 사유가 남는다', () => {
    const [row] = rowsOf(patchLineDraft({}, counted, { countedQty: '7' }));

    expect(row?.qtyText).toBe('7');
    expect(row?.reasonCode).toBe('MISPLACED');
  });

  it('이미 고친 줄은 저장된 값으로 덮지 않는다', () => {
    const typed = patchLineDraft({}, counted, { countedQty: '5' });
    const [row] = rowsOf(patchLineDraft(typed, counted, { varianceReason: 'DAMAGED' }));

    expect(row?.qtyText).toBe('5');
  });
});

describe('toInputRows — 단위 코드(omf-all-around#405)', () => {
  it('줄 단위의 코드를 싣고, 모르면 null', () => {
    const uomOf: UomScaleOf = (uomId) => (uomId === 3 ? { code: 'KG', scale: 2 } : undefined);
    const [known, unknown] = toInputRows({
      lines: [line(), line({ inventoryCountLineId: 2, uomId: 4 })],
      drafts: {},
      isBlind: false,
      lockedLineIds: new Set(),
      uomOf,
    });

    expect(known?.uomCode).toBe('KG');
    expect(unknown?.uomCode).toBeNull();
  });
});

describe('차이 없는 줄의 사유(사용자 보고 · omf-all-around#405)', () => {
  const plan = (
    lines: CountLine[],
    drafts: Parameters<typeof planLocationSave>[0]['drafts'],
    isBlind = false,
  ) => planLocationSave({ locationId: 70, set: setOf(lines), drafts, isBlind, now: NOW });
  const bodyLine = (result: ReturnType<typeof plan>) =>
    result.kind === 'ready' ? result.body.lines[0] : undefined;

  it('장부와 같은 수량에 사유를 골라도 보내지 않는다', () => {
    const uncounted = line({ systemQty: 490 });
    const drafts = patchLineDraft(patchLineDraft({}, uncounted, { countedQty: '490' }), uncounted, {
      varianceReason: 'MISPLACED',
    });

    const sent = bodyLine(plan([uncounted], drafts));
    expect(sent?.countedQty).toBe(490);
    expect(sent).not.toHaveProperty('varianceReasonCode');
  });

  it('차이 없는 줄에 사유가 저장돼 있으면 다시 저장할 때 빼고 보낸다', () => {
    const stored = line({
      inventoryCountLineId: 1,
      systemQty: 490,
      counted: true,
      countedQty: 490,
      varianceQty: 0,
      varianceReasonCode: 'MISPLACED',
      countedAt: '2026-12-03T09:00:00.000Z',
    });
    const other = line({ inventoryCountLineId: 2, lotId: 901 });
    const drafts = patchLineDraft({}, other, { countedQty: '10' });

    const result = plan([stored, other], drafts);
    expect(
      result.kind === 'ready' && result.body.lines.find((l) => l.inventoryCountLineId === 1),
    ).not.toHaveProperty('varianceReasonCode');
  });

  it('차이가 있는 줄의 저장된 사유는 그대로 보낸다', () => {
    const stored = line({
      inventoryCountLineId: 1,
      systemQty: 490,
      counted: true,
      countedQty: 480,
      varianceQty: -10,
      varianceReasonCode: 'MISPLACED',
      countedAt: '2026-12-03T09:00:00.000Z',
    });
    const other = line({ inventoryCountLineId: 2, lotId: 901 });

    const result = plan([stored, other], patchLineDraft({}, other, { countedQty: '10' }));
    expect(
      result.kind === 'ready' &&
        result.body.lines.find((l) => l.inventoryCountLineId === 1)?.varianceReasonCode,
    ).toBe('MISPLACED');
  });

  it('블라인드는 장부를 몰라 가를 수 없다 — 고른 사유를 보낸다', () => {
    const blind = line({ systemQty: null });
    const drafts = patchLineDraft({}, blind, { countedQty: '5', varianceReason: 'MISPLACED' });

    expect(bodyLine(plan([blind], drafts, true))?.varianceReasonCode).toBe('MISPLACED');
  });

  it('표 줄은 차이가 없으면 사유가 필요 없고 고른 사유도 비워 보인다', () => {
    const uncounted = line({ systemQty: 490 });
    const drafts = patchLineDraft({}, uncounted, {
      countedQty: '490',
      varianceReason: 'MISPLACED',
    });
    const [row] = toInputRows({
      lines: [uncounted],
      drafts,
      isBlind: false,
      lockedLineIds: new Set(),
    });

    expect(row?.isReasonNotNeeded).toBe(true);
    expect(row?.reasonCode).toBe('');
    expect(row?.isReasonRequired).toBe(false);
  });
});

describe('liveVarianceOf — 입력한 대로 계산하는 차이(omf-all-around#405)', () => {
  it('입력 − 장부, 소수 찌꺼기는 반올림', () => {
    expect(
      liveVarianceOf({ isBlind: false, systemQty: 0.1, qty: { kind: 'qty', value: 0.3 } }),
    ).toBe(0.2);
    expect(
      liveVarianceOf({ isBlind: false, systemQty: 490, qty: { kind: 'qty', value: 49 } }),
    ).toBe(-441);
  });

  it('블라인드 · 장부 없음 · 빈칸 · 잘못된 값이면 없다', () => {
    expect(
      liveVarianceOf({ isBlind: true, systemQty: 490, qty: { kind: 'qty', value: 49 } }),
    ).toBeNull();
    expect(
      liveVarianceOf({ isBlind: false, systemQty: null, qty: { kind: 'qty', value: 49 } }),
    ).toBeNull();
    expect(liveVarianceOf({ isBlind: false, systemQty: 490, qty: { kind: 'empty' } })).toBeNull();
  });
});

describe('장부와 같은 수량도 저장한다(사용자 보고 · omf-all-around#405)', () => {
  const rowsOf = (lines: CountLine[], drafts: Parameters<typeof toInputRows>[0]['drafts']) =>
    toInputRows({ lines, drafts, isBlind: false, lockedLineIds: new Set() });

  it('미실사 줄에 장부와 같은 수량을 넣으면 저장할 수 있고 본문에 실린다', () => {
    const uncounted = line({ systemQty: 500 });
    const drafts = patchLineDraft({}, uncounted, { countedQty: '500' });

    expect(inputBlockReason(rowsOf([uncounted], drafts), false)).toBeNull();
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([uncounted]),
      drafts,
      isBlind: false,
      now: NOW,
    });
    expect(plan.kind === 'ready' && plan.body.lines[0]?.countedQty).toBe(500);
  });

  it('센 줄에 같은 수량을 다시 넣으면 저장할 수 있다 — 새 계수 시각으로', () => {
    const counted = line({
      systemQty: 500,
      counted: true,
      countedQty: 500,
      varianceQty: 0,
      countedAt: '2026-12-03T09:00:00.000Z',
    });
    const drafts = patchLineDraft({}, counted, { countedQty: '500' });

    expect(inputBlockReason(rowsOf([counted], drafts), false)).toBeNull();
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([counted]),
      drafts,
      isBlind: false,
      now: NOW,
    });
    expect(plan.kind === 'ready' && plan.savedLineIds).toEqual([counted.inventoryCountLineId]);
    expect(plan.kind === 'ready' && plan.body.lines[0]?.countedAt).not.toBe(
      '2026-12-03T09:00:00.000Z',
    );
  });

  it('늦게 저장해도 수량을 입력한 시각을 계수 시각으로 보낸다', () => {
    const uncounted = line({ systemQty: 500 });
    const enteredAt = new Date(2026, 11, 3, 9, 30, 0);
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([uncounted]),
      drafts: patchLineDraft({}, uncounted, { countedQty: '500' }, enteredAt),
      isBlind: false,
      now: NOW,
    });

    expect(plan.kind === 'ready' && plan.body.occurredAt).toBe(toOccurredAt(NOW));
    expect(plan.kind === 'ready' && plan.body.lines[0]?.countedAt).toBe(toOccurredAt(enteredAt));
  });

  it('사유만 바꾼 줄은 앞서 센 시각을 보내고 저장된 장부로 가른다', () => {
    const counted = line({
      systemQty: 10,
      counted: true,
      countedQty: 9,
      varianceQty: -1,
      varianceReasonCode: 'COUNT_ERROR',
      countedAt: '2026-12-03T09:00:00.000Z',
    });
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([counted]),
      drafts: patchLineDraft({}, counted, { varianceReason: 'MISPLACED' }),
      isBlind: false,
      now: NOW,
      currentBooks: new Map([[1, 9]]),
    });

    expect(plan.kind === 'ready' && plan.body.lines[0]).toMatchObject({
      countedAt: '2026-12-03T09:00:00.000Z',
      varianceReasonCode: 'MISPLACED',
    });
  });

  it('입력한 순간의 재고를 알면 저장 전에 재고가 움직여도 사유를 요구하지 않는다', () => {
    const uncounted = line({ systemQty: 7 });
    const enteredAt = new Date(2026, 11, 3, 9, 30, 0);
    const typed = patchLineDraft({}, uncounted, { countedQty: '10' }, enteredAt);
    const save = (drafts: typeof typed) =>
      planLocationSave({
        locationId: 70,
        set: setOf([uncounted]),
        drafts,
        isBlind: false,
        now: NOW,
        currentBooks: new Map([[1, 7]]),
      });

    expect(save(typed).kind).toBe('blocked');
    expect(save(withBookAtEntry(typed, 1, toOccurredAt(enteredAt), 10)).kind).toBe('ready');
    expect(withBookAtEntry(typed, 1, toOccurredAt(NOW), 10)).toBe(typed);
  });

  it('손대지 않은 줄은 저장할 것이 아니다 · 같은 값은 버리기 확인을 띄우지 않는다', () => {
    const counted = line({ systemQty: 500, counted: true, countedQty: 500, varianceQty: 0 });

    expect(inputBlockReason(rowsOf([counted], {}), false)).not.toBeNull();
    expect(hasEditedLine(patchLineDraft({}, counted, { countedQty: '500' }), [counted])).toBe(
      false,
    );
  });
});

describe('고쳐 보내는 줄은 서버처럼 지금 재고를 장부로 가른다(omf-all-around#451)', () => {
  const posted = line({
    counted: true,
    countedQty: 8,
    varianceQty: -2,
    varianceReasonCode: 'COUNT_ERROR',
    countedAt: '2026-12-01T01:00:00.000Z',
  });
  const recount = (qty: string, reason = 'COUNT_ERROR') => ({
    1: { countedQty: qty, varianceReason: reason, enteredAt: '2026-12-03T09:30:00+09:00' },
  });

  it('지금 재고와 같으면 사유를 요구하지 않고 보내지도 않는다', () => {
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([posted]),
      drafts: recount('8'),
      isBlind: false,
      now: NOW,
      currentBooks: new Map([[1, 8]]),
    });

    expect(plan.kind).toBe('ready');
    expect(plan.kind === 'ready' ? plan.body.lines[0] : null).not.toHaveProperty(
      'varianceReasonCode',
    );
    const [row] = toInputRows({
      lines: [posted],
      drafts: recount('8'),
      isBlind: false,
      lockedLineIds: new Set(),
      currentBooks: new Map([[1, 8]]),
    });
    expect(row).toMatchObject({
      book: 8,
      liveVariance: 0,
      isReasonNotNeeded: true,
      isReasonRequired: false,
    });
  });

  it('저장된 장부와 같아도 지금 재고와 다르면 사유를 요구한다', () => {
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([posted]),
      drafts: recount('10', ''),
      isBlind: false,
      now: NOW,
      currentBooks: new Map([[1, 8]]),
    });

    expect(plan).toEqual({ kind: 'blocked', reason: t.actionReasons.saveNeedsReason(1) });
  });

  it('고치지 않고 다시 싣는 줄은 저장된 장부로 가른다 — 서버도 그 장부를 그대로 둔다', () => {
    const plan = planLocationSave({
      locationId: 70,
      set: setOf([posted]),
      drafts: {},
      isBlind: false,
      now: NOW,
      currentBooks: new Map([[1, 8]]),
    });

    expect(plan.kind === 'ready' ? plan.body.lines[0] : null).toMatchObject({
      countedQty: 8,
      varianceReasonCode: 'COUNT_ERROR',
    });
  });

  it('지금 재고를 모르면(읽는 중 · 상한) 사유를 막지도 지우지도 않고 서버 판정에 맡긴다', () => {
    const unknown = new Map<number, number>();
    const withReason = planLocationSave({
      locationId: 70,
      set: setOf([posted]),
      drafts: recount('8'),
      isBlind: false,
      now: NOW,
      currentBooks: unknown,
    });
    const withoutReason = planLocationSave({
      locationId: 70,
      set: setOf([posted]),
      drafts: recount('7', ''),
      isBlind: false,
      now: NOW,
      currentBooks: unknown,
    });

    expect(withReason.kind === 'ready' ? withReason.body.lines[0] : null).toMatchObject({
      varianceReasonCode: 'COUNT_ERROR',
    });
    expect(withoutReason.kind).toBe('ready');
    const [row] = toInputRows({
      lines: [posted],
      drafts: recount('8'),
      isBlind: false,
      lockedLineIds: new Set(),
      currentBooks: unknown,
    });
    expect(row).toMatchObject({ book: null, isReasonNotNeeded: false, isReasonRequired: false });
  });
});

describe('visibleOtherLines — 다른 줄은 묶음째 나눠 그린다(성능 점검 상-1)', () => {
  const byLocation = (entry: CountLine) => `loc:${String(entry.locationId)}`;
  const at = (id: number, locationId: number) =>
    line({ inventoryCountLineId: id, lineNo: id, locationId });

  it('앞 묶음부터 정한 줄 수가 찰 때까지 묶음째 넣는다', () => {
    const others = [at(1, 71), at(2, 71), at(3, 72), at(4, 72), at(5, 73)];

    expect(visibleOtherLines([], others, byLocation, 3).map((entry) => entry.lineNo)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('고른 줄과 같은 묶음은 정한 줄 수와 상관없이 넣는다 — 묶음 합계가 잘리지 않게', () => {
    const others = [at(1, 71), at(2, 72), at(3, 70)];

    expect(
      visibleOtherLines([at(9, 70)], others, byLocation, 1).map((entry) => entry.lineNo),
    ).toEqual([1, 3]);
  });

  it('정한 줄 수가 모두를 덮으면 다 넣는다', () => {
    const others = [at(1, 71), at(2, 72)];

    expect(visibleOtherLines([], others, byLocation, 100)).toHaveLength(2);
  });
});
