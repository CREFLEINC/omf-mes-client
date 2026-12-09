import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { buildEventRows, buildResultRows, latestResultsOf, workerText } from './history-rows';

type ProductionResult = components['schemas']['ProductionResult'];

const result = (fields: Partial<ProductionResult>): ProductionResult => ({
  productionResultId: 1,
  productionResultNo: 'SYN-R-1',
  workOrderId: 7,
  resultSequence: 1,
  goodQty: 0,
  defectQty: 0,
  holdQty: 0,
  scrapQty: 0,
  reworkQty: 0,
  uomId: 5,
  resultSourceCode: 'MANUAL',
  occurredAt: '2026-12-08T03:00:00Z',
  workerId: 3,
  statusCode: 'POSTED',
  ...fields,
});

const RESULTS = [
  result({
    productionResultId: 12,
    occurredAt: '2026-12-08T06:01:00Z',
    correctsProductionResultId: 11,
    goodQty: 99,
    defectQty: 1,
    lotAllocations: [{ lotId: 502, lotNo: 'SYN-LOT-502', allocatedQty: 99 }],
    defects: [
      {
        defectRecordId: 1,
        defectCodeId: 31,
        defectCode: 'SYN-D31',
        defectName: '스크래치',
        parentDefectName: '외관',
        qty: 1,
      },
    ],
  }),
  result({
    productionResultId: 10,
    occurredAt: '2026-12-08T03:12:00Z',
    goodQty: 100,
    lotAllocations: [{ lotId: 501, lotNo: 'SYN-LOT-501', allocatedQty: 100 }],
    workerAllocations: [
      {
        workerId: 3,
        workerNo: '3391',
        workerName: '합성 작업자',
        workerRoleCode: 'MAIN',
        participatedMinutes: 60,
        shareRatio: 1,
        goodQty: 100,
        defectQty: 0,
        holdQty: 0,
        scrapQty: 0,
        reworkQty: 0,
      },
    ],
  }),
  result({
    productionResultId: 11,
    occurredAt: '2026-12-08T05:58:00Z',
    goodQty: 100,
    lotAllocations: [{ lotId: 502, lotNo: 'SYN-LOT-502', allocatedQty: 100 }],
  }),
];

describe('작업 이력 줄 만들기', () => {
  it('실적은 등록한 차례로 세우고, 정정된 옛 실적과 바로잡은 새 실적을 가른다', () => {
    const rows = buildResultRows(RESULTS);

    expect(rows.map((row) => [row.no, row.productionResultId, row.kind])).toEqual([
      [1, 10, null],
      [2, 11, 'corrected'],
      [3, 12, 'correction'],
    ]);
    expect(rows[0]?.workers).toEqual(['합성 작업자 (3391)']);
    expect(rows[2]?.defects).toEqual([{ label: '외관 › 스크래치', qty: 1 }]);
    expect(rows[2]?.lotNos).toEqual(['SYN-LOT-502']);
  });

  it('수량 합계는 정정 체인의 끝으로만 센다', () => {
    expect(latestResultsOf(RESULTS).map((each) => each.productionResultId)).toEqual([12, 10]);
  });

  it('작업 기록은 서버 차례 그대로 번호를 매기고, 마감 줄에만 수량 내용을 붙인다', () => {
    const rows = buildEventRows(
      [
        {
          entryTypeCode: 'START',
          occurredAt: '2026-12-08T00:02:00Z',
          performedByName: '합성 작업자',
          performedByWorkerNo: '3391',
        },
        { entryTypeCode: 'STOP', occurredAt: '2026-12-08T04:20:00Z', reasonName: '금형 청소' },
        {
          entryTypeCode: 'CLOSE',
          occurredAt: '2026-12-08T23:52:00Z',
          performedByName: '합성 관리자',
        },
      ],
      '양품 388 EA 불량 2 EA',
    );

    expect(rows.map((row) => [row.no, row.typeCode, row.note, row.worker])).toEqual([
      [1, 'START', null, '합성 작업자 (3391)'],
      [2, 'STOP', '금형 청소', null],
      [3, 'CLOSE', '양품 388 EA 불량 2 EA', '합성 관리자'],
    ]);
  });

  it('작업자는 「이름 (사번)」, 한쪽만 있으면 있는 것만 적는다', () => {
    expect(workerText('합성 작업자', '3391')).toBe('합성 작업자 (3391)');
    expect(workerText('합성 관리자', undefined)).toBe('합성 관리자');
    expect(workerText(undefined, ' ')).toBeNull();
  });
});
