import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PopWorkHistoryScreen } from './screen';

const t = messages.popWorkHistory;

/* 값은 모두 지어낸 것이다. 번호와 코드를 닮지 않게 둔다. */
const IDENTITY: PopIdentity = {
  terminalId: 101,
  processes: [],
  equipment: null,
  workerNo: '3391',
  plantId: 1,
};

const CLOSED = {
  workOrderId: 71,
  workOrderNo: 'SYN-WO-71',
  productionPlanId: 1,
  routingOperationId: 1,
  itemId: 701,
  itemCode: 'SYN-ITEM-A',
  itemName: '합성 품목 A',
  orderQty: 390,
  uomId: 5,
  workOrderTypeCode: 'NORMAL',
  priorityNo: 1,
  statusCode: 'CLOSED',
  processName: '사출',
  plannedEquipmentName: '합성 1호기',
  plannedEquipmentCode: 'SYN-EQ1',
  closedAt: '2026-12-08T23:52:00Z',
  closedWorkerNo: '3392',
  closedWorkerName: '합성 마감자',
  progress: { goodQty: 388, defectQty: 2, achievementRate: 0.99, completionJudgmentCode: 'UNDER' },
};

const RUNNING = {
  ...CLOSED,
  workOrderId: 72,
  workOrderNo: 'SYN-WO-72',
  statusCode: 'IN_PROGRESS',
  closedAt: undefined,
  closedWorkerNo: undefined,
  closedWorkerName: undefined,
  plannedStartAt: '2026-12-08T00:05:00Z',
  progress: { goodQty: 120, achievementRate: 0.3, completionJudgmentCode: 'UNDER' },
};

const lot = (lotId: number, fields: Record<string, unknown> = {}) => ({
  lotId,
  lotNo: `SYN-LOT-${String(lotId)}`,
  itemId: 701,
  lotTypeCode: 'PRODUCTION',
  plantId: 1,
  initialQty: 100,
  uomId: 5,
  sourceTypeCode: 'WORK_ORDER',
  sourceId: 71,
  statusCode: 'NORMAL',
  lifecycleStatusCode: 'COMPLETED',
  completedAt: '2026-12-08T03:20:00Z',
  manufacturedAt: '2026-12-08T03:20:00Z',
  ...fields,
});

const LOTS = [lot(501), lot(502), lot(503, { lifecycleStatusCode: 'VOIDED', completedAt: null })];

const RESULTS = [
  {
    productionResultId: 10,
    productionResultNo: 'SYN-R-10',
    workOrderId: 71,
    resultSequence: 1,
    goodQty: 100,
    defectQty: 0,
    holdQty: 0,
    scrapQty: 0,
    reworkQty: 0,
    uomId: 5,
    resultSourceCode: 'MANUAL',
    occurredAt: '2026-12-08T03:12:00Z',
    workerId: 3,
    statusCode: 'POSTED',
    lotAllocations: [{ lotId: 501, lotNo: 'SYN-LOT-501', allocatedQty: 100 }],
  },
  {
    productionResultId: 11,
    productionResultNo: 'SYN-R-11',
    workOrderId: 71,
    resultSequence: 2,
    goodQty: 100,
    defectQty: 0,
    holdQty: 0,
    scrapQty: 0,
    reworkQty: 0,
    uomId: 5,
    resultSourceCode: 'MANUAL',
    occurredAt: '2026-12-08T05:58:00Z',
    workerId: 3,
    statusCode: 'POSTED',
    lotAllocations: [{ lotId: 502, lotNo: 'SYN-LOT-502', allocatedQty: 100 }],
  },
  {
    productionResultId: 12,
    productionResultNo: 'SYN-R-12',
    workOrderId: 71,
    resultSequence: 3,
    correctsProductionResultId: 11,
    goodQty: 99,
    defectQty: 1,
    holdQty: 0,
    scrapQty: 0,
    reworkQty: 0,
    uomId: 5,
    resultSourceCode: 'MANUAL',
    occurredAt: '2026-12-08T06:01:00Z',
    workerId: 3,
    statusCode: 'POSTED',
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
  },
];

const pathOf = (request: Request): string => new URL(request.url).pathname;
const searchOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

const routes = (sent: Sent[]): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/production/work-orders',
    respond: (request) => {
      sent.push({ path: 'list', search: searchOf(request), body: null });

      return jsonResponse({ items: [RUNNING, CLOSED], page: { page: 1, size: 6, total: 2 } });
    },
  },
  {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: (request) => {
      sent.push({ path: 'lots', search: searchOf(request), body: null });

      const items = searchOf(request).get('workOrderId') === '71' ? LOTS : [];

      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    },
  },
  {
    match: (request) => /^\/trace\/lots\/\d+$/u.test(pathOf(request)),
    respond: (request) => {
      const lotId = Number(pathOf(request).split('/').pop());

      return jsonResponse({
        lot: {
          ...lot(lotId),
          progress: {
            goodQty: lotId === 502 ? 99 : 100,
            achievementRate: 1,
            varianceQty: 0,
            completionJudgmentCode: 'NORMAL',
          },
        },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/production/production-results',
    respond: (request) => {
      const items = searchOf(request).get('workOrderId') === '71' ? RESULTS : [];

      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    },
  },
  {
    match: (request) => pathOf(request) === '/production/material-consumptions',
    respond: (request) => {
      sent.push({ path: 'inputs', search: searchOf(request), body: null });

      return jsonResponse({
        items: [
          {
            materialConsumptionId: 1,
            consumptionNo: 'SYN-C-1',
            workOrderId: 71,
            itemId: 801,
            lotId: 9001,
            consumptionTypeCode: 'NORMAL',
            inputQty: 25,
            uomId: 6,
            occurredAt: '2026-12-08T00:04:00Z',
            workerId: 3,
            terminalId: 101,
            statusCode: 'POSTED',
            itemCode: 'SYN-MAT-1',
            itemName: '합성 원료 1',
            lotNo: 'SYN-MAT-1|50|261130|SYN-P|0001',
            uomCode: 'KG',
            workerNo: '3391',
            workerName: '합성 작업자',
          },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/maintenance/tool-usages',
    respond: (request) => {
      sent.push({ path: 'tools', search: searchOf(request), body: null });

      return jsonResponse({
        items: [
          {
            toolUsageId: 1,
            moldId: 31,
            moldCode: 'SYN-MOLD-1',
            workOrderId: 71,
            shotCount: 1200,
            collectionMethodCode: 'DIRECT',
            occurredAt: '2026-12-08T02:00:00Z',
            recordedByWorkerNo: '3391',
            recordedByWorkerName: '합성 작업자',
          },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/production/work-orders/71/close-adjustments',
    respond: (request) => {
      sent.push({ path: 'returns', search: searchOf(request), body: null });

      const row = {
        workOrderId: 71,
        lotId: 9001,
        lotNo: 'SYN-MAT-1|50|261130|SYN-P|0001',
        itemId: 801,
        itemCode: 'SYN-MAT-1',
        itemName: '합성 원료 1',
        uomCode: 'KG',
        createdAt: '2026-12-08T03:00:00Z',
      };

      return jsonResponse({
        items: [
          { ...row, adjustmentId: 1, kind: 'FIELD_RETURN', qty: 7, workerName: '합성 작업자' },
          { ...row, adjustmentId: 2, kind: 'SCRAP', qty: 3, reason: '합성 사유' },
        ],
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/production/work-orders/71/work-log',
    respond: () =>
      jsonResponse([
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
          performedByName: '합성 마감자',
          performedByWorkerNo: '3392',
        },
      ]),
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues/summary',
    respond: () =>
      jsonResponse({
        items: [
          {
            targetTypeCode: 'LOT',
            targetId: 501,
            issueCount: 1,
            lastIssuedAt: '2026-12-08T03:14:00Z',
          },
          {
            targetTypeCode: 'LOT',
            targetId: 502,
            issueCount: 2,
            lastIssuedAt: '2026-12-08T06:02:00Z',
          },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/app/printers',
    respond: () =>
      jsonResponse({
        items: [
          {
            printerName: 'syn-label-printer',
            displayName: '합성 라벨 프린터',
            status: 'READY',
            statusMessage: '대기 중',
            isDefault: true,
            supportedDocumentTypeCodes: ['PRODUCTION_LOT_LABEL'],
          },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/uoms',
    respond: () =>
      jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개', decimalScale: 0 }] }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [
          { codeValueId: 2, code: 'DAMAGED', codeName: '훼손', displayOrder: 1, isActive: true },
          { codeValueId: 3, code: 'LOT_SPLIT', codeName: '분할', displayOrder: 2, isActive: true },
        ],
        page: { page: 1, size: 50, total: 2 },
      }),
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
    respond: async (request) => {
      const body = (await request.json()) as { targets: { targetId: number }[] };

      sent.push({ path: 'issue', search: new URLSearchParams(), body });

      return jsonResponse(
        {
          items: [
            {
              documentIssueLogId: 9000 + (body.targets[0]?.targetId ?? 0),
              issueSeq: 3,
              target: { displayName: 'SYN-LOT' },
              printOutcome: 'PENDING',
            },
          ],
        },
        { status: 201 },
      );
    },
  },
  {
    match: (request) => /:report-print$/u.test(pathOf(request)),
    respond: async (request) => {
      sent.push({ path: 'report', search: new URLSearchParams(), body: await request.json() });

      return jsonResponse({});
    },
  },
];

const renderScreen = () => {
  const sent: Sent[] = [];

  renderWithProviders(
    <PopIdentityProvider value={IDENTITY}>
      <PopWorkHistoryScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: createStubFetch(routes(sent)), route: '/pop/work-history' },
  );

  return { sent };
};

const shellPrints = () => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

const openClosed = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: /SYN-WO-71/u }));
};

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { pop?: unknown }).pop;
});

describe('P-02-17 작업 이력', () => {
  it('최근 7일로 이력 목록을 묻고, 마감 · 진행 중 작업지시를 카드로 보인다', async () => {
    const { sent } = renderScreen();

    const closed = await screen.findByRole('button', { name: /SYN-WO-71/u });
    const running = screen.getByRole('button', { name: /SYN-WO-72/u });

    /* 카드에는 상태 칩 「마감」과 마감 시각의 이름 「마감」이 함께 있다 — 칩으로 찾는다. */
    expect(within(closed).getByText(t.status.closed, { selector: '.pu-chip' })).toBeTruthy();
    expect(within(running).getByText(t.status.inProgress)).toBeTruthy();
    expect(screen.getByRole('tab', { name: t.period.week }).getAttribute('aria-selected')).toBe(
      'true',
    );

    const search = sent.find((each) => each.path === 'list')?.search;

    expect(search?.get('workHistory')).toBe('true');
    expect(search?.get('withProgress')).toBe('true');
    /* 닫힌 구간 7일 = 시작일 0시부터 오늘 다음 날 0시까지(공장 시각). */
    const from = Date.parse(search?.get('closedFrom') ?? '');
    const to = Date.parse(search?.get('closedTo') ?? '');

    expect((to - from) / (24 * 60 * 60 * 1000)).toBe(7);
    /* 정렬은 서버가 정한다 — sort 를 보내면 거절된다. */
    expect(search?.has('sort')).toBe(false);
    expect(search?.has('open')).toBe(false);
  });

  it('마감된 작업지시를 고르면 요약과 LOT 줄을 보이고, 폐번된 LOT 은 고를 수 없다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen();

    await openClosed(user);

    expect(await screen.findByRole('heading', { name: '합성 품목 A' })).toBeTruthy();
    expect(screen.getByText('합성 1호기 (SYN-EQ1)', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByText(/합성 마감자 \(3392\)/u)).toBeTruthy();

    expect(
      await screen.findByRole('checkbox', { name: t.lots.select('SYN-LOT-501') }),
    ).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: t.lots.select('SYN-LOT-502') })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: t.lots.select('SYN-LOT-503') })).toBeNull();
    expect(await screen.findByText(t.lots.issueCountValue(2))).toBeTruthy();
    /* 정정된 옛 실적(100)은 세지 않는다 — 502 의 양품은 99, 불량 1. */
    const row = screen.getByRole('checkbox', { name: t.lots.select('SYN-LOT-502') }).closest('tr');

    expect(within(row as HTMLElement).getByText('99')).toBeTruthy();
    expect(sent.find((each) => each.path === 'lots')?.search.get('workHistory')).toBe('true');
    expect(screen.getByRole('button', { name: t.bar.reprint }).hasAttribute('disabled')).toBe(true);
  });

  it('고른 LOT 의 라벨을 사유와 함께 다시 발행하고 찍는다', async () => {
    const printed = shellPrints();
    const user = userEvent.setup();
    const { sent } = renderScreen();

    await openClosed(user);
    await user.click(await screen.findByRole('checkbox', { name: t.lots.select('SYN-LOT-502') }));
    await user.click(screen.getByRole('button', { name: t.bar.reprint }));

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(t.reasons.targetValue(1))).toBeTruthy();
    /* 서버만 쓰는 사유(LOT_SPLIT)는 고를 수 없다. */
    expect(within(dialog).queryByText('분할')).toBeNull();

    const confirm = within(dialog).getByRole('button', { name: t.bar.reprint });

    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.click(await within(dialog).findByText('훼손'));
    await user.click(confirm);

    expect(await screen.findByText(t.result.printed(1))).toBeTruthy();
    expect(sent.filter((each) => each.path === 'issue').map((each) => each.body)).toEqual([
      {
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 502, lotId: 502 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
    ]);
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
    ]);
    /* 라벨에는 서버가 센 그 LOT 의 양품 누계(99)와 품목 코드 · LOT 번호가 실린다. */
    expect(printed).toHaveLength(1);
    expect(printed[0]).toContain('SYN-LOT-502');
    expect(printed[0]).toContain('SYN-ITEM-A');
    expect(printed[0]).toContain('99');
  });

  it('실적 · 자재 투입 · 툴 사용 · 반납 · 작업 기록 탭을 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = renderScreen();

    await openClosed(user);
    await user.click(screen.getByRole('tab', { name: t.tabs.results }));

    expect(await screen.findByText(t.results.corrected)).toBeTruthy();
    expect(screen.getByText(t.results.correction)).toBeTruthy();
    expect(screen.getByText('외관 › 스크래치 1')).toBeTruthy();
    /* 조회 탭에서는 재출력이 꺼진다. */
    expect(screen.getByRole('button', { name: t.bar.reprint }).hasAttribute('disabled')).toBe(true);

    await user.click(screen.getByRole('tab', { name: t.tabs.inputs }));

    expect(await screen.findByText('합성 원료 1')).toBeTruthy();
    expect(screen.getByText('25 KG')).toBeTruthy();
    expect(sent.find((each) => each.path === 'inputs')?.search.get('workHistory')).toBe('true');

    await user.click(screen.getByRole('tab', { name: t.tabs.tools }));

    expect(await screen.findByText('SYN-MOLD-1')).toBeTruthy();
    expect(screen.getByText('1,200')).toBeTruthy();
    expect(screen.getByText('합성 작업자 (3391)')).toBeTruthy();
    expect(sent.find((each) => each.path === 'tools')?.search.get('workHistory')).toBe('true');
    expect(sent.find((each) => each.path === 'tools')?.search.get('workOrderId')).toBe('71');

    await user.click(screen.getByRole('tab', { name: t.tabs.returns }));

    /* 현장 반납만 — 같은 조회가 주는 폐기 줄(3 KG)은 보이지 않는다. */
    expect(await screen.findByText('7 KG')).toBeTruthy();
    expect(screen.queryByText('3 KG')).toBeNull();
    expect(sent.find((each) => each.path === 'returns')?.search.get('workHistory')).toBe('true');
    expect(sent.find((each) => each.path === 'returns')?.search.get('kind')).toBe('FIELD_RETURN');

    await user.click(screen.getByRole('tab', { name: t.tabs.events }));

    expect(await screen.findByText(t.events.types.STOP)).toBeTruthy();
    expect(screen.getByText('금형 청소')).toBeTruthy();
    expect(screen.getByText(t.events.types.CLOSE)).toBeTruthy();
    expect(screen.getByText(t.events.closedNote('388 EA', '2 EA'))).toBeTruthy();
  });
});
