import { screen } from '@testing-library/react';
import { describe, expect, it, onTestFinished } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { showEveryScrollRow } from '../../test/scroll-layout';
import { PopInspectionHistoryScreen } from './screen';

const REQUEST = {
  inspectionRequestId: 41,
  inspectionRequestNo: 'SYN-IR-41',
  inspectionTypeCode: 'OQC',
  targetTypeCode: 'SHIPMENT_REQUEST',
  targetId: 11,
  itemId: 7,
  targetQty: 120,
  uomId: 5,
  statusCode: 'COMPLETED',
  requestedAt: '2026-12-07T01:00:00Z',
  lastInspectedAt: '2026-12-08T02:00:00Z',
  overallJudgmentCode: 'REJECTED',
  shipmentRequestNo: 'SYN-SR-11',
  pickedLotCount: 2,
  pickedQty: 120,
  itemCode: 'SYN-FG-A',
  itemName: '합성 제품 A',
  uomCode: 'EA',
  lotJudgmentSummary: { notInspected: 0, accepted: 1, rejected: 1, held: 0 },
};

const resultOf = (id: number, inspectedAt: string, defectNames: string[]) => ({
  inspectionResultId: id,
  inspectionResultNo: `SYN-R-${String(id)}`,
  seqNo: id,
  confirmCycle: 1,
  statusCode: 'CONFIRMED',
  overallJudgmentCode: null,
  inspectedQty: 60,
  acceptedQty: 60,
  rejectedQty: 0,
  heldQty: 0,
  defectNames,
  inspectedAt,
  inspectorName: `합성 검사자 ${String(id)}`,
  matchedLotIds: [],
  matchedLotNos: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
  versionNo: 1,
});

const lotOf = (lotId: number) => ({
  lotId,
  lotNo: `SYN-LOT-${String(lotId)}`,
  lotQty: 60,
  package: null,
  statusCode: 'NORMAL',
  goodsReceived: false,
  pickStatusCode: 'PICKED',
});

const judgmentOf = (lotId: number, judgmentCode: string, resultId: number) => ({
  lotId,
  lotNo: `SYN-LOT-${String(lotId)}`,
  judgmentCode,
  resultId,
  resultSeqNo: resultId,
  superseded: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
});

const DETAIL = {
  ...REQUEST,
  lots: [lotOf(901), lotOf(902)],
  lotJudgments: [judgmentOf(901, 'ACCEPTED', 1), judgmentOf(902, 'REJECTED', 2)],
  results: [
    resultOf(1, '2026-12-08T01:00:00Z', []),
    resultOf(2, '2026-12-08T02:00:00Z', ['합성 불량']),
  ],
};

const renderScreen = (total = 1, overrides: object = {}, finals: object[] = []) => {
  const calls: URLSearchParams[] = [];
  const pathOf = (request: Request): string => new URL(request.url).pathname;
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/quality/inspection-requests',
      respond: (request) => {
        const search = new URL(request.url).searchParams;
        calls.push(search);
        const page = Number(search.get('page'));
        const size = Number(search.get('size'));
        const first = (page - 1) * size;
        const items = Array.from({ length: Math.min(size, total - first) }, (_, index) => ({
          ...REQUEST,
          inspectionRequestId: REQUEST.inspectionRequestId + first + index,
          shipmentRequestNo: `SYN-SR-${String(11 + first + index)}`,
          ...overrides,
        }));

        return jsonResponse({ items, page: { page, size, total } });
      },
    },
    {
      match: (request) => pathOf(request) === '/quality/inspection-requests/41',
      respond: () => jsonResponse(DETAIL),
    },
    {
      match: (request) => pathOf(request) === '/quality/inspection-results',
      respond: () =>
        jsonResponse({ items: finals, page: { page: 1, size: 200, total: finals.length } }),
    },
    {
      match: (request) => pathOf(request) === '/mdm/uoms',
      respond: () =>
        jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개', decimalScale: 0 }] }),
    },
  ];

  renderWithProviders(<PopInspectionHistoryScreen />, {
    fetch: createStubFetch(routes),
    route: '/pop/inspection-history',
  });

  return { calls };
};

describe('P-04-10 검사 이력', () => {
  it('목록 끝에 가까워지면 다음 묶음을 이어 받는다', async () => {
    onTestFinished(showEveryScrollRow());
    const { calls } = renderScreen(31);

    expect(await screen.findByRole('button', { name: /SYN-SR-41/u })).toBeTruthy();
    expect(screen.getByRole('button', { name: /SYN-SR-11/u })).toBeTruthy();
    expect(calls.map((search) => search.get('page'))).toEqual(['1', '2']);
  });
});
