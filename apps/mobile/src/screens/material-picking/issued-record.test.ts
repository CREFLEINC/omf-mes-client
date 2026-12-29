import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ISSUED_KEY,
  appendIssued,
  issuedQtyByLine,
  readIssued,
  splitLinesOf,
  type IssuedRecord,
} from './issued-record';

const store = new Map<string, string>();

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);

    return Promise.resolve();
  },
}));

const record = (
  idempotencyKey: string,
  pickingOrderId: number,
  issueQty: number,
): IssuedRecord => ({
  idempotencyKey,
  pickingOrderId,
  lines: [{ pickingLineId: 7, issueQty, itemId: 11, lotId: 22, uomId: 1, sourceLocationId: 33 }],
});

describe('내보낸 기록', () => {
  beforeEach(() => {
    store.clear();
  });

  it('모양이 어긋난 기록은 없는 것으로 본다', async () => {
    store.set(
      ISSUED_KEY,
      JSON.stringify([record('a', 2, 30), { idempotencyKey: 'b', pickingOrderId: 2 }, null, 5]),
    );

    const kept = await readIssued();

    expect(kept).toHaveLength(1);
    expect(issuedQtyByLine(kept, 2, () => false).get(7)).toBe(30);
  });

  it('깨진 글자는 없는 것으로 본다', async () => {
    store.set(ISSUED_KEY, '{저장하다 만 것');

    expect(await readIssued()).toEqual([]);
  });

  it('되돌아온 건은 셈에서 뺀다', async () => {
    await appendIssued(record('a', 2, 30));
    await appendIssued(record('b', 2, 20));

    const counted = issuedQtyByLine(await readIssued(), 2, (key) => key === 'b');

    expect(counted.get(7)).toBe(30);
  });

  it('다른 지시의 기록은 세지 않는다', async () => {
    await appendIssued(record('a', 2, 30));
    await appendIssued(record('c', 9, 40));

    expect(issuedQtyByLine(await readIssued(), 2, () => false).get(7)).toBe(30);
  });
});

describe('splitLinesOf', () => {
  const SPLIT = {
    goodsIssueLineId: 1,
    pickingLineId: 41,
    itemId: 7,
    lotId: 12,
    lotNo: 'SYN-MAT-A|300|261117|100330|0001-S1',
    splitFromLotId: 11,
    splitFromLotNo: 'SYN-MAT-A|1000|261117|100330|0001',
    issueQty: 300,
    uomId: 7,
  };
  const WHOLE = {
    ...SPLIT,
    goodsIssueLineId: 2,
    pickingLineId: 42,
    lotNo: 'SYN-MAT-B|250|261117|100330|0002',
    splitFromLotId: null,
    splitFromLotNo: null,
    issueQty: 250,
  };

  it('US1-1 splitFromLotNo 가 있는 줄만 원래 LOT → 분할 LOT 으로 낸다 — 전량 출고 줄은 빠진다', () => {
    expect(splitLinesOf({ goodsIssue: {}, lines: [SPLIT, WHOLE] })).toEqual([
      {
        pickingLineId: 41,
        itemId: SPLIT.itemId,
        lotNo: SPLIT.lotNo,
        splitFromLotNo: SPLIT.splitFromLotNo,
        issueQty: 300,
        uomId: 7,
      },
    ]);
  });

  it('US1-6 분할이 없으면 빈 목록이다', () => {
    expect(splitLinesOf({ lines: [WHOLE] })).toEqual([]);
  });

  it('⛔ 응답이 없거나 모양이 다르면 빈 목록이다 — 지어내지 않는다', () => {
    expect(splitLinesOf(undefined)).toEqual([]);
    expect(splitLinesOf({ lines: 'x' })).toEqual([]);
    expect(
      splitLinesOf({ lines: [null, { ...SPLIT, lotNo: '' }, { ...SPLIT, issueQty: '300' }] }),
    ).toEqual([]);
  });
});
