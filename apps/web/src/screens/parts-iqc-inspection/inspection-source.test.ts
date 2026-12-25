import { describe, expect, it } from 'vitest';

import { toInspectionQueueRow, type InspectionRequestResponse } from '../iqc-inspection/types';
import { inspectionSourceOf } from './inspection-source';

const request: InspectionRequestResponse = {
  inspectionRequestId: 71,
  inspectionRequestNo: 'IR-20261225-0007',
  inspectionTypeCode: 'IQC',
  targetTypeCode: 'TRANSFER_ARRIVAL',
  targetId: 3001,
  itemId: 12,
  targetQty: 1200,
  uomId: 3,
  statusCode: 'REQUESTED',
  requestedAt: '2026-12-25T02:10:00Z',
  stockTransferId: 3001,
  stockTransferNo: 'ST-2026-000310',
  fromPlantName: 'PL11',
  lotCount: 4,
  supplierName: null,
};

describe('공장간 이동 도착 검사', () => {
  it('이동 전표 번호와 보낸 공장을 출처로 삼는다', () => {
    expect(inspectionSourceOf(request)).toMatchObject({
      no: 'ST-2026-000310',
      fromPlantName: 'PL11',
      transferArrival: true,
    });
  });

  it('입하 LOT 검사는 입하 LOT 번호를 출처로 삼는다', () => {
    expect(
      inspectionSourceOf({
        targetTypeCode: 'INBOUND_LOT',
        inspectionRequestNo: 'IR-1',
        inboundLotNo: 'IL-20261225-0001',
      }),
    ).toMatchObject({ no: 'IL-20261225-0001', fromPlantName: null, transferArrival: false });
  });

  it('목록에서 입하 LOT 검사처럼 LOT 수와 판정을 가진 줄이 된다', () => {
    const row = toInspectionQueueRow(request);
    expect(row.targetTypeCode).toBe('TRANSFER_ARRIVAL');
    expect(row.inbound).toMatchObject({ lotCount: 4, inboundLotNo: null, supplierName: null });
  });
});
