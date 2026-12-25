import { describe, expect, it } from 'vitest';

import { messageRow } from './fixtures';
import { toDetailView } from './queries';
import { isDayBundle, sendContentKindOf, waitsForDayBundle } from './send-content';

describe('하루 묶음 송신', () => {
  it('창고 이동은 하루 합산 건과 하루 묶음 건만 보내는 내용을 갖는다', () => {
    expect(sendContentKindOf('IF-MAT-MOVE-SEND', 'ERP_DAY_DOCUMENT')).toBe('move');
    expect(sendContentKindOf('IF-MAT-MOVE-SEND', 'MOVE_DAY')).toBe('move');
    expect(sendContentKindOf('IF-MAT-MOVE-SEND', 'STOCK_TRANSFER')).toBeNull();
    expect(sendContentKindOf('IF-WO-CLOSE-SEND', 'ERP_DAY_DOCUMENT')).toBe('receipt');
    expect(sendContentKindOf('IF-OTHER-ISSUE-SEND', 'ERP_DAY_DOCUMENT')).toBe('issue');
  });

  it('대상이 하루 묶음 전표인 건만 묶음 건이다', () => {
    expect(isDayBundle(messageRow({ targetTypeCode: 'ERP_DAY_DOCUMENT' }))).toBe(true);
    expect(isDayBundle(messageRow({ targetTypeCode: 'WORK_ORDER' }))).toBe(false);
  });

  it('묶어 보내는 항목의 대기 중인 낱개 건은 하루 묶음을 기다린다', () => {
    const single = messageRow({
      interfaceCode: 'IF-WO-CLOSE-SEND',
      targetTypeCode: 'WORK_ORDER',
      statusCode: 'PENDING',
      dayMessageIds: [],
    });

    expect(waitsForDayBundle(single)).toBe(true);
    expect(waitsForDayBundle({ ...single, dayMessageIds: [9500] })).toBe(true);
    expect(waitsForDayBundle({ ...single, statusCode: 'DONE' })).toBe(false);
    expect(waitsForDayBundle({ ...single, targetTypeCode: 'ERP_DAY_DOCUMENT' })).toBe(false);
    expect(waitsForDayBundle({ ...single, targetTypeCode: 'MOVE_DAY' })).toBe(false);
    expect(waitsForDayBundle({ ...single, interfaceCode: 'IF-GR-SEND' })).toBe(false);
    expect(waitsForDayBundle({ ...single, interfaceCode: 'IF-SHIPMENT-PGI-SEND' })).toBe(false);
  });

  it('묶음 칸을 싣지 않는 서버의 응답은 하루 묶음을 기다린다고 보지 않는다', () => {
    const fromOldServer = messageRow({
      interfaceCode: 'IF-WO-CLOSE-SEND',
      targetTypeCode: 'WORK_ORDER',
      statusCode: 'PENDING',
    });

    expect(waitsForDayBundle(fromOldServer)).toBe(false);
  });

  it('상세 조회 응답의 묶음 날짜와 묶음 건을 상세에 그대로 싣는다', () => {
    const response = { ...messageRow(), payload: {} };
    const merged = toDetailView({ ...response, sendDate: '2026-12-25', dayMessageIds: [9500] });

    expect(merged.sendDate).toBe('2026-12-25');
    expect(merged.dayMessageIds).toEqual([9500]);
    expect(toDetailView(response).dayMessageIds).toBeUndefined();
  });
});
