import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { addLine, lineOf, qtyHintOf, relabelLotsOf } from './lines';
import { lookupOf } from './test-kit';

const t = messages.materialReturn.pop;

describe('반납 입고 줄 — 생산 POP 반납 수량(#2772)', () => {
  it('입고 안 된 반납 수량이 있으면 그 값을 수량 칸에 채운다', () => {
    const line = lineOf(
      lookupOf({ returnableQty: 4000, suggestedQty: 100, fieldReturnPendingQty: 3560 }),
    );
    expect(line.qtyText).toBe('3560');
    expect(line.fieldReturnQty).toBe(3560);
  });

  it('반납 기록이 없으면(0) 지금처럼 남은 양을 채운다', () => {
    const line = lineOf(lookupOf({ suggestedQty: 100, fieldReturnPendingQty: 0 }));
    expect(line.qtyText).toBe('100');
    expect(line.fieldReturnQty).toBeNull();
  });

  it('반납 수량이 받는 상한을 넘으면 칸을 비운다', () => {
    const line = lineOf(lookupOf({ returnableQty: 3000, fieldReturnPendingQty: 3560 }));
    expect(line.qtyText).toBe('');
  });

  it('안내는 「생산 POP 반납 수량」을 먼저 보인다', () => {
    expect(qtyHintOf(100, 4000, 'EA', 3560)).toBe(
      `${t.fieldReturnHint('3,560 EA')}, ${t.returnableHint('4,000 EA')}`,
    );
    expect(qtyHintOf(100, 4000, 'EA', null)).toBe(
      `${t.leftHint('100 EA')}, ${t.returnableHint('4,000 EA')}`,
    );
  });

  it('받은 수량이 반납 수량과 다른 LOT 만 라벨을 다시 낸다', () => {
    const changed = lineOf(
      lookupOf({ lotId: 501, returnableQty: 4000, fieldReturnPendingQty: 3560 }),
    );
    const same = lineOf(
      lookupOf({ lotId: 502, lotNo: 'SYN-B', returnableQty: 4000, fieldReturnPendingQty: 200 }),
    );
    const none = lineOf(lookupOf({ lotId: 503, lotNo: 'SYN-C' }));
    expect(
      relabelLotsOf(
        [changed, same, none],
        [
          { lotId: 501, qty: 3000 },
          { lotId: 502, qty: 200 },
          { lotId: 503, qty: 50 },
        ],
      ),
    ).toEqual([
      {
        lotId: 501,
        lotNo: 'SYN-M00000220261120000031',
        itemCode: 'SYN-A100',
        itemName: '합성 볼트 M4×10',
        qty: 3000,
      },
    ]);
  });

  it('소수 합산 오차(0.1 + 0.2)는 같은 수량으로 본다', () => {
    const line = lineOf(lookupOf({ returnableQty: 10, fieldReturnPendingQty: 0.3 }));
    expect(relabelLotsOf([line], [{ lotId: 501, qty: 0.1 + 0.2 }])).toEqual([]);
  });

  it('스캔한 줄을 W/O 로 다시 담으면 라벨 비교 기준을 그 W/O 몫으로 바꾼다', () => {
    const scanned = lineOf(lookupOf({ returnableQty: 300, fieldReturnPendingQty: 100 }));
    const picked = { ...lineOf(lookupOf({ returnableQty: 300 }), 635, '30'), fieldReturnQty: 30 };
    const merged = addLine([scanned], picked).lines[0];
    expect(merged?.fieldReturnQty).toBe(30);
    expect(merged?.qtyText).toBe('30');
  });

  it('W/O 로 담은 줄을 LOT 만 다시 스캔하면 그 W/O 몫 기준을 지킨다', () => {
    const picked = { ...lineOf(lookupOf({ returnableQty: 300 }), 635, '30'), fieldReturnQty: 30 };
    const rescanned = lineOf(lookupOf({ returnableQty: 300, fieldReturnPendingQty: 100 }));
    expect(addLine([picked], rescanned).lines[0]?.fieldReturnQty).toBe(30);
  });

  it('LOT 만 다시 스캔하면 새로 받은 반납 수량으로 바꾼다', () => {
    const first = lineOf(lookupOf({ returnableQty: 300, fieldReturnPendingQty: 100 }));
    const again = lineOf(lookupOf({ returnableQty: 300, fieldReturnPendingQty: 60 }));
    expect(addLine([first], again).lines[0]?.fieldReturnQty).toBe(60);
  });
});
