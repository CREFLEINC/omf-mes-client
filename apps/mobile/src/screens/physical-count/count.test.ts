import { describe, expect, it } from 'vitest';

import {
  canSubmit,
  countedLines,
  diffOf,
  mergeLines,
  needsReason,
  qtyProblemOf,
  queuedForLocationOf,
  toCountDraft,
  uncountedPlanned,
  type DraftLine,
  type InventoryCount,
  type InventoryCountLine,
  type LineEdit,
} from './count';

const line = (overrides: Partial<DraftLine> = {}): DraftLine => ({
  key: 'line-5101',
  inventoryCountLineId: 5101,
  locationId: 3001,
  itemId: 2002,
  lotId: 8001,
  uomId: 1001,
  itemCode: 'ABC-123',
  lotNo: '0001234500000012002607310001230007',
  systemQty: 120,
  recountBookQty: 120,
  counted: false,
  previousQty: null,
  previousCountedAt: null,
  previousReasonCode: null,
  qty: '',
  reasonCode: '',
  enteredAt: null,
  ...overrides,
});

const edit = (overrides: Partial<LineEdit> = {}): LineEdit => ({
  qty: '',
  reasonCode: '',
  enteredAt: null,
  bookQtyAtEntry: null,
  ...overrides,
});

const count = (): InventoryCount => ({
  inventoryCountId: 5001,
  inventoryCountNo: 'IC-2026-000031',
  countTypeCode: 'PERIODIC',
  warehouseId: 1001,
  plannedDate: '2026-09-07',
  blindCount: false,
  statusCode: 'IN_PROGRESS',
});

const location = { locationId: 3001 };
const ENTERED_AT = '2026-09-07T00:05:00.000Z';
const COUNTED_AT = '2026-09-07T00:00:00.000Z';

describe('실물 수량 검사', () => {
  it('숫자가 아니면 막는다', () => {
    expect(qtyProblemOf(line({ qty: '열' }))).toBe('notNumber');
  });

  it('음수를 막는다', () => {
    expect(qtyProblemOf(line({ qty: '-1' }))).toBe('negative');
  });

  it('0 은 막지 않는다', () => {
    expect(qtyProblemOf(line({ qty: '0' }))).toBeNull();
  });

  it('안 적은 줄은 문제로 보지 않는다', () => {
    expect(qtyProblemOf(line())).toBeNull();
  });
});

describe('아직 세지 않은 것과 0 으로 센 것', () => {
  it('안 적은 줄은 센 줄이 아니다', () => {
    expect(countedLines([line()])).toHaveLength(0);
  });

  it('0 을 적은 줄은 센 줄이다', () => {
    expect(countedLines([line({ qty: '0' })])).toHaveLength(1);
  });

  it('안 적은 줄은 보내는 본문에 없다', () => {
    const draft = toCountDraft(
      count(),
      3001,
      [line({ qty: '0' }), line({ inventoryCountLineId: 5102, itemId: 2001 })],
      new Date('2026-09-07T09:12:00+09:00'),
      '100028',
    );
    const body = draft.body as { lines: { inventoryCountLineId: number; countedQty: number }[] };

    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]?.inventoryCountLineId).toBe(5101);
    expect(body.lines[0]?.countedQty).toBe(0);
  });

  it('전에 센 줄이라도 이번에 안 적었으면 보내지 않는다', () => {
    expect(countedLines([line({ counted: true, previousQty: 120 })])).toHaveLength(0);
  });
});

describe('완료 가능 여부', () => {
  const lines = [line({ qty: '118', reasonCode: 'COUNT_ERROR' })];
  const reasons = ['COUNT_ERROR'];

  it('위치를 안 선택하면 완료할 수 없다', () => {
    expect(canSubmit(null, lines, true, 0, count(), reasons)).toBe(false);
  });

  it('사번이 없으면 완료할 수 없다', () => {
    expect(canSubmit(location, lines, false, 0, count(), reasons)).toBe(false);
  });

  it('한 줄도 적지 않으면 완료할 수 없다', () => {
    expect(canSubmit(location, [line()], true, 0, count(), reasons)).toBe(false);
  });

  it('수량이 잘못된 줄이 있으면 완료할 수 없다', () => {
    expect(canSubmit(location, [line({ qty: '-1' })], true, 0, count(), reasons)).toBe(false);
  });

  it('큐에 이 위치의 전송이 담겨 있으면 완료할 수 없다', () => {
    expect(canSubmit(location, lines, true, 1, count(), reasons)).toBe(false);
  });

  it('0 만 적어도 완료한다', () => {
    expect(
      canSubmit(
        location,
        [line({ qty: '0', reasonCode: 'COUNT_ERROR' })],
        true,
        0,
        count(),
        reasons,
      ),
    ).toBe(true);
  });

  it('적은 줄이 있고 수량이 맞으면 완료한다', () => {
    expect(canSubmit(location, lines, true, 0, count(), reasons)).toBe(true);
  });

  it('비블라인드 차이는 활성 사유 선택 전/목록 미수신 시 완료하지 않는다', () => {
    expect(canSubmit(location, [line({ qty: '118' })], true, 0, count(), reasons)).toBe(false);
    expect(canSubmit(location, lines, true, 0, count(), [])).toBe(false);
  });
});

describe('실사 차이 사유', () => {
  it('비블라인드 차이만 사유가 필요하고 블라인드는 기존 계수를 바꿔도 필요 없다', () => {
    expect(needsReason(count(), line({ qty: '118' }))).toBe(true);
    expect(needsReason({ blindCount: true }, line({ qty: '118' }))).toBe(false);
    expect(
      needsReason({ blindCount: true }, line({ counted: true, previousQty: 120, qty: '118' })),
    ).toBe(false);
  });

  it('사유가 지워진 줄은 차이가 다시 생기면 사유를 묻는다', () => {
    const kept = line({
      counted: true,
      previousQty: 118,
      previousReasonCode: 'COUNT_ERROR',
      qty: '118',
      reasonCode: 'COUNT_ERROR',
    });

    expect(needsReason(count(), kept)).toBe(false);
    expect(needsReason(count(), { ...kept, reasonCode: '' })).toBe(true);
  });

  it('블라인드 미보완 라인 무변경 동봉은 원래 계수 시각과 빈 사유를 보존한다', () => {
    const previous = '2026-09-07T00:00:00.000Z';
    const blind = { ...count(), blindCount: true };
    const draft = toCountDraft(
      blind,
      3001,
      [line({ counted: true, previousQty: 118, previousCountedAt: previous, qty: '118' })],
      new Date('2026-09-07T09:12:00+09:00'),
      '100028',
    );
    const body = draft.body as { lines: { countedAt: string; varianceReasonCode?: string }[] };
    expect(body.lines[0]?.countedAt).toBe(previous);
    expect(body.lines[0]).not.toHaveProperty('varianceReasonCode');
  });

  it('앞서 센 줄을 그대로 동봉할 때 붙어 있던 사유도 함께 담는다', () => {
    const draft = toCountDraft(
      count(),
      3001,
      [
        line({
          counted: true,
          previousQty: 118,
          previousCountedAt: '2026-09-07T00:00:00.000Z',
          previousReasonCode: 'COUNT_ERROR',
          qty: '118',
          reasonCode: 'COUNT_ERROR',
        }),
      ],
      new Date('2026-09-07T09:12:00+09:00'),
      '100028',
    );
    const body = draft.body as { lines: { countedAt: string; varianceReasonCode?: string }[] };

    expect(body.lines[0]?.varianceReasonCode).toBe('COUNT_ERROR');
    expect(body.lines[0]?.countedAt).toBe('2026-09-07T00:00:00.000Z');
  });

  it('수정 계수는 선택한 사유와 수량을 입력한 시각을 오프라인 본문에 담는다', () => {
    const draft = toCountDraft(
      count(),
      3001,
      [
        line({
          counted: true,
          previousQty: 120,
          previousCountedAt: '2026-09-07T00:00:00.000Z',
          qty: '118',
          reasonCode: 'COUNT_ERROR',
          enteredAt: ENTERED_AT,
        }),
      ],
      new Date('2026-09-07T09:12:00+09:00'),
      '100028',
    );
    const body = draft.body as { lines: { countedAt: string; varianceReasonCode?: string }[] };
    expect(body.lines[0]).toMatchObject({
      countedAt: ENTERED_AT,
      varianceReasonCode: 'COUNT_ERROR',
    });
  });

  it('앞서 센 수량과 같은 숫자를 다시 입력해도 다시 입력한 시각을 보낸다', () => {
    const recounted = line({
      counted: true,
      previousQty: 118,
      previousCountedAt: COUNTED_AT,
      qty: '118',
      enteredAt: ENTERED_AT,
    });
    const body = toCountDraft(count(), 3001, [recounted], new Date(), '100028').body as {
      lines: { countedAt: string }[];
    };

    expect(body.lines[0]?.countedAt).toBe(ENTERED_AT);
  });

  it('사유만 바꾼 줄은 앞서 센 시각을 그대로 보낸다', () => {
    const reasoned = line({
      counted: true,
      previousQty: 118,
      previousCountedAt: COUNTED_AT,
      previousReasonCode: 'COUNT_ERROR',
      qty: '118',
      reasonCode: 'MISPLACED',
    });
    const body = toCountDraft(count(), 3001, [reasoned], new Date(), '100028').body as {
      lines: { countedAt: string; varianceReasonCode: string }[];
    };

    expect(body.lines[0]).toMatchObject({
      countedAt: COUNTED_AT,
      varianceReasonCode: 'MISPLACED',
    });
  });
});

describe('큐에 담긴 것 세기', () => {
  const entries = [
    { path: '/inventory/counts/5001/lines', body: { locationId: 3001 } },
    { path: '/inventory/counts/5001/lines', body: { locationId: 3002 } },
    { path: '/inventory/counts/5002/lines', body: { locationId: 3001 } },
  ];

  it('같은 실사의 같은 위치만 센다', () => {
    expect(queuedForLocationOf(entries, 5001, 3001)).toBe(1);
  });

  it('다른 위치는 세지 않는다', () => {
    expect(queuedForLocationOf(entries, 5001, 3003)).toBe(0);
  });

  it('다른 실사의 같은 위치는 세지 않는다', () => {
    expect(queuedForLocationOf(entries, 5003, 3001)).toBe(0);
  });
});

describe('보낼 것', () => {
  const now = new Date('2026-09-07T09:12:00+09:00');

  it('그 위치만 치환하도록 보낸다', () => {
    const draft = toCountDraft(count(), 3001, [line({ qty: '118' })], now, '100028');
    const body = draft.body as { locationId: number };

    expect(draft.method).toBe('PUT');
    expect(draft.path).toBe('/inventory/counts/5001/lines');
    expect(body.locationId).toBe(3001);
  });

  it('업무 기준일을 싣는다', () => {
    const draft = toCountDraft(count(), 3001, [line({ qty: '118' })], now, '100028');
    const body = draft.body as { businessDate: string };

    expect(body.businessDate).toBe('2026-09-07');
  });

  it('늦게 저장해도 수량을 입력한 시각을 줄마다 싣는다', () => {
    const entered = line({ qty: '118', enteredAt: ENTERED_AT });
    const draft = toCountDraft(count(), 3001, [entered], now, '100028');
    const body = draft.body as { occurredAt: string; lines: { countedAt: string }[] };

    expect(body.occurredAt).toBe(now.toISOString());
    expect(body.lines[0]?.countedAt).toBe(ENTERED_AT);
  });

  it('LOT 이 없는 줄도 그대로 싣는다', () => {
    const draft = toCountDraft(count(), 3001, [line({ qty: '5', lotId: null })], now, '100028');
    const body = draft.body as { lines: { lotId: number | null }[] };

    expect(body.lines[0]?.lotId).toBeNull();
  });
});

describe('전산 잔량과의 차이', () => {
  it('적게 세면 모자란 만큼이 음수로 나온다', () => {
    expect(diffOf(line({ systemQty: 120, qty: '100' }))).toBe(-20);
  });

  it('많이 세면 넘는 만큼이 양수로 나온다', () => {
    expect(diffOf(line({ systemQty: 120, qty: '135' }))).toBe(15);
  });

  it('전산과 같으면 차이가 없다', () => {
    expect(diffOf(line({ systemQty: 120, qty: '120' }))).toBeNull();
  });

  it('블라인드 실사는 차이를 말하지 않는다', () => {
    expect(diffOf(line({ systemQty: null, qty: '100' }))).toBeNull();
  });

  it('아직 안 셌으면 차이가 없다', () => {
    expect(diffOf(line({ systemQty: 120, qty: '' }))).toBeNull();
  });

  it('숫자가 아니면 차이를 말하지 않는다', () => {
    expect(diffOf(line({ systemQty: 120, qty: '열둘' }))).toBeNull();
  });

  it('소수도 그대로 센다', () => {
    expect(diffOf(line({ systemQty: 7.5, qty: '7.2' }))).toBeCloseTo(-0.3);
  });
});

describe('불러온 항목과 입력한 값을 합친다', () => {
  const row = (overrides: Partial<InventoryCountLine> = {}): InventoryCountLine => ({
    inventoryCountLineId: 5101,
    inventoryCountId: 5001,
    lineNo: 1,
    locationId: 3001,
    itemId: 2002,
    lotId: 8001,
    systemQty: 120,
    countedQty: 0,
    varianceQty: 0,
    uomId: 1001,
    counted: false,
    countedAt: '2026-09-07T09:00:00+09:00',
    ...overrides,
  });
  const extra = line({ key: 'added-1', inventoryCountLineId: null, systemQty: 0 });

  it('손대지 않은 항목은 새로 불러온 값을 따른다', () => {
    expect(mergeLines([row({ counted: true, countedQty: 37 })], {}, [])[0]?.qty).toBe('37');
  });

  it('추가한 항목이 그사이 목록에 생겼으면 그 항목에 입력값을 옮기고 중복해 보내지 않는다', () => {
    const merged = mergeLines([row()], { 'added-1': edit({ qty: '7', reasonCode: 'C' }) }, [extra]);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ inventoryCountLineId: 5101, qty: '7', reasonCode: 'C' });
  });

  it('입력한 수량이 새 전산 수량과 같아지면 차이 사유를 비운다', () => {
    const edits = { 'line-5101': edit({ qty: '118', reasonCode: 'C', enteredAt: ENTERED_AT }) };

    expect(mergeLines([row({ systemQty: 118 })], edits, [])[0]?.reasonCode).toBe('');
    expect(mergeLines([row()], edits, [])[0]?.reasonCode).toBe('C');
  });

  it('이미 센 줄에 숫자를 다시 입력하면 지금 재고와, 사유만 바꾸면 저장된 전산 수량과 비교한다', () => {
    const counted = row({ counted: true, countedQty: 118, systemQty: 120, currentQty: 118 });
    const systemQtyWith = (typed: LineEdit) =>
      mergeLines([counted], { 'line-5101': typed }, [])[0]?.systemQty;

    expect(systemQtyWith(edit({ qty: '118', enteredAt: ENTERED_AT }))).toBe(118);
    expect(systemQtyWith(edit({ qty: '118', reasonCode: 'C' }))).toBe(120);
  });

  it('입력한 순간의 재고를 알면 그 뒤 재고가 움직여도 그 수량과 비교한다', () => {
    const typed = edit({ qty: '120', enteredAt: ENTERED_AT, bookQtyAtEntry: 120 });
    const [merged] = mergeLines(
      [row({ systemQty: 117, currentQty: 117 })],
      { 'line-5101': typed },
      [],
    );

    expect(merged && needsReason(count(), merged)).toBe(false);
  });

  it('결재 중인 조정이 잡은 줄은 다시 입력해도 저장된 전산 수량과 비교한다', () => {
    const locked = row({
      counted: true,
      countedQty: 118,
      currentQty: 118,
      adjustmentLockCode: 'APPROVAL_PENDING',
    });
    const typed = edit({ qty: '118', enteredAt: ENTERED_AT });

    expect(mergeLines([locked], { 'line-5101': typed }, [])[0]?.systemQty).toBe(120);
  });

  it('남은 항목 수에 추가만 하고 수량을 비운 항목은 넣지 않는다', () => {
    expect(uncountedPlanned(mergeLines([row({ lotId: 1 })], {}, [extra]))).toBe(1);
  });
});
