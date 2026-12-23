import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { showEveryScrollRow } from '../../test/scroll-layout';
import { PopInspectionHistoryScreen } from './screen';

const t = messages.popInspectionHistory;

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

const LOT_REQUEST = {
  targetTypeCode: 'LOT',
  lotId: 901,
  overallJudgmentCode: undefined,
  lotJudgmentSummary: undefined,
  pickedLotCount: undefined,
  shipmentRequestNo: undefined,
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
  it('최근 7일에 검사한 출하검사 의뢰를 묻고, 카드에 지시서 · 품목 · 판정을 보인다', async () => {
    const { calls } = renderScreen();

    const card = await screen.findByRole('button', { name: /SYN-SR-11/u });

    expect(within(card).getByText('합성 제품 A')).toBeTruthy();
    expect(within(card).getByText(t.judgment.REJECTED)).toBeTruthy();
    expect(within(card).getByText(t.list.lotCount(2))).toBeTruthy();

    const search = calls[0];
    const from = Date.parse(search?.get('inspectedFrom') ?? '');
    const to = Date.parse(search?.get('inspectedTo') ?? '');

    expect((to - from) / (24 * 60 * 60 * 1000)).toBe(7);
    expect(search?.get('inspectedFrom')).toMatch(/T00:00:00[+-]\d{2}:\d{2}$/u);
    expect(search?.get('inspectionTypeCode')).toBe('OQC');
    expect(search?.get('inspectionHistory')).toBe('true');
    expect(search?.has('q')).toBe(false);
  });

  it.each([
    ['ACCEPTED', t.judgment.ACCEPTED],
    ['REJECTED', t.judgment.REJECTED],
    ['HELD', t.judgment.HELD],
  ])(
    '의뢰에 판정이 실려 오지 않는 LOT 검사는 마지막 검사 결과 %s 로 보인다',
    async (code, label) => {
      renderScreen(1, LOT_REQUEST, [
        { inspectionRequestId: 41, inspectionRound: 2, overallJudgmentCode: code },
        { inspectionRequestId: 41, inspectionRound: 1, overallJudgmentCode: 'SYN-OLD' },
      ]);

      expect(await screen.findByText(label)).toBeTruthy();
      expect(screen.queryByText(t.judgment.inProgress)).toBeNull();
    },
  );

  it('판정을 찾지 못한 완료 검사를 「검사 중」으로 보이지 않는다', async () => {
    renderScreen(1, LOT_REQUEST);

    expect(await screen.findByText('합성 제품 A')).toBeTruthy();
    expect(screen.queryByText(t.judgment.inProgress)).toBeNull();
  });

  it('검사를 고르면 요약과 LOT 별 판정을 보인다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await user.click(await screen.findByRole('button', { name: /SYN-SR-11/u }));

    expect(await screen.findByText('SYN-LOT-901')).toBeTruthy();
    expect(screen.getByText('SYN-IR-41')).toBeTruthy();
    expect(screen.getByText('SYN-FG-A')).toBeTruthy();
    expect(screen.getByText('120 EA')).toBeTruthy();
    expect(screen.getByText(/^\d{2}-\d{2} \d{2}:\d{2} 합성 검사자 2$/u)).toBeTruthy();

    const [first, second] = screen.getAllByRole('row').slice(1) as [HTMLElement, HTMLElement];

    expect(within(first).getByText(t.judgment.ACCEPTED)).toBeTruthy();
    expect(within(first).getByText('60 EA')).toBeTruthy();
    expect(within(second).getByText('SYN-LOT-902')).toBeTruthy();
    expect(within(second).getByText(t.judgment.REJECTED)).toBeTruthy();
    expect(within(second).getByText('합성 불량')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /판정|재검사/u })).toBeNull();
  });

  it('목록 끝에 가까워지면 다음 묶음을 이어 받는다', async () => {
    onTestFinished(showEveryScrollRow());
    const { calls } = renderScreen(31);

    expect(await screen.findByRole('button', { name: /SYN-SR-41/u })).toBeTruthy();
    expect(screen.getByRole('button', { name: /SYN-SR-11/u })).toBeTruthy();
    expect(calls.map((search) => search.get('page'))).toEqual(['1', '2']);
  });
});
