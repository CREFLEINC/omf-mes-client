import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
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

const renderScreen = ({
  total = 1,
  warehouseId = null,
  row = {},
}: { total?: number; warehouseId?: number | null; row?: object } = {}) => {
  const opened: string[] = [];
  const roundCalls: string[] = [];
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
          ...row,
          inspectionRequestId: REQUEST.inspectionRequestId + first + index,
          shipmentRequestNo: `SYN-SR-${String(11 + first + index)}`,
        }));

        return jsonResponse({ items, page: { page, size, total } });
      },
    },
    {
      match: (request) => pathOf(request).startsWith('/quality/inspection-requests/'),
      respond: (request) => {
        opened.push(pathOf(request).split('/').at(-1) ?? '');
        return jsonResponse(DETAIL);
      },
    },
    {
      match: (request) => pathOf(request) === '/quality/inspection-results',
      respond: (request) => {
        roundCalls.push(new URL(request.url).searchParams.get('inspectionRequestId') ?? '');
        return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
      },
    },
    {
      match: (request) => pathOf(request) === '/mdm/uoms',
      respond: () =>
        jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개', decimalScale: 0 }] }),
    },
  ];

  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, warehouseId }}>
      <PopInspectionHistoryScreen />
    </PopIdentityProvider>,
    { fetch: createStubFetch(routes), route: '/pop/inspection-history' },
  );

  return { calls, opened, roundCalls };
};

describe('P-04-10 검사 이력', () => {
  it('목록 끝에 가까워지면 다음 묶음을 이어 받는다', async () => {
    onTestFinished(showEveryScrollRow());
    const { calls } = renderScreen({ total: 31 });

    expect(await screen.findByRole('button', { name: /SYN-SR-41/u })).toBeTruthy();
    expect(screen.getByRole('button', { name: /SYN-SR-11/u })).toBeTruthy();
    expect(calls.map((search) => search.get('page'))).toEqual(['1', '2']);
  });

  it('PC 모드는 검색어를 다 친 뒤 한 번 묻고, 방향키로 멈춘 줄만 연다', async () => {
    const user = userEvent.setup();
    const { calls, opened } = renderScreen({ total: 3, warehouseId: 32 });
    const stock = messages.popStockInquiry;
    await screen.findByText('SYN-SR-13');

    await user.type(screen.getByRole('textbox', { name: stock.search.label }), 'SYN-FG');
    await waitFor(() => expect(calls.at(-1)?.get('q')).toBe('SYN-FG'));
    expect(calls).toHaveLength(2);

    (document.activeElement as HTMLElement).blur();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    const lots = screen.getByRole('table', { name: messages.popInspectionHistory.lots.label });
    await within(lots).findByText('SYN-LOT-901');
    expect(new Set(opened)).toEqual(new Set(['43']));
  });

  it('PC 모드는 100건씩 받고, 쪽을 넘기면 고른 줄을 푼다', async () => {
    const user = userEvent.setup();
    const nav = messages.screenPatterns.pageNav;
    const { calls } = renderScreen({ total: 201, warehouseId: 32 });

    await user.click(await screen.findByText('SYN-SR-11'));
    await screen.findByText('SYN-LOT-901');
    await user.click(screen.getByRole('button', { name: nav.last }));

    expect(await screen.findByText('SYN-SR-211')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '201' })).toBeInTheDocument();
    expect(screen.queryByText('SYN-LOT-901')).toBeNull();
    expect(calls.map((search) => [search.get('page'), search.get('size')])).toEqual([
      ['1', '100'],
      ['3', '100'],
    ]);

    await user.click(screen.getByRole('button', { name: nav.first }));
    await screen.findByText('SYN-SR-11');
    expect(screen.queryByText('SYN-LOT-901')).toBeNull();
  });

  it('PC 모드는 LOT 의뢰의 판정을 목록에서 읽고, 줄마다 따로 묻지 않는다', async () => {
    const { roundCalls } = renderScreen({
      total: 3,
      warehouseId: 32,
      row: {
        targetTypeCode: 'LOT',
        lotId: 901,
        overallJudgmentCode: undefined,
        lotJudgmentSummary: undefined,
        lastJudgmentCode: 'HELD',
      },
    });

    expect(
      await screen.findAllByRole('cell', { name: messages.popInspectionHistory.judgment.HELD }),
    ).toHaveLength(3);
    expect(roundCalls).toEqual([]);
  });
});
