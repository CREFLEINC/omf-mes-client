import { describe, expect, it } from 'vitest';

import type { IncomingRejectionEvent } from './filters';
import { eventText } from './labels';

const event = (over: Partial<IncomingRejectionEvent>): IncomingRejectionEvent => ({
  occurredAt: '2026-12-25T03:00:00Z',
  eventCode: 'DISPOSITION_DECIDED',
  documentTypeCode: 'DISPOSITION_DECISION',
  documentId: 1,
  documentNo: null,
  detailCode: 'RETURN:EXCHANGE',
  qty: 1,
  byName: null,
  ...over,
});

describe('처리 이력 내용', () => {
  it('처분은 종류와 반품 구분을 함께, 공장간 이동이면 반송으로 보인다', () => {
    expect(eventText(event({}), 'SUPPLIER')).toBe('처분 결정, 공급사 반품(교환)');
    expect(eventText(event({}), 'TRANSFER')).toBe('처분 결정, 공장간 반송(교환)');
    expect(eventText(event({ detailCode: 'SCRAP' }), 'RETURNED')).toBe('처분 결정, 폐기');
  });

  it('처분이 아닌 사건은 사건 이름만 보인다', () => {
    expect(eventText(event({ eventCode: 'REJECTED', detailCode: null }), 'SUPPLIER')).toBe(
      '불합격 확정',
    );
  });
});
