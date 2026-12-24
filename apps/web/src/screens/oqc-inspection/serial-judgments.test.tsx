import { describe, expect, it } from 'vitest';
import { requestsToOpen } from './serials';

describe('시리얼 규칙', () => {
  it('시리얼로 여는 의뢰 — 대기·진행이 있으면 그것만, 없으면 완료된 의뢰(재검사)', () => {
    const request = (id: number, statusCode: string) => ({
      inspectionRequestId: id,
      inspectionRequestNo: `IRQ-${String(id)}`,
      shipmentRequestId: 30,
      statusCode,
    });
    expect(requestsToOpen([request(1, 'COMPLETED'), request(2, 'IN_PROGRESS')])).toEqual([
      request(2, 'IN_PROGRESS'),
    ]);
    expect(requestsToOpen([request(1, 'COMPLETED')])).toEqual([request(1, 'COMPLETED')]);
    expect(requestsToOpen([])).toEqual([]);
  });
});
