import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderScreen, WORK_ORDER } from './screen-harness';

const t = messages.workOrderProgress.detail;

const PREVIEW_PATH = '/production/work-orders/7001/final-close-preview';
const ISSUE_REQUESTS_PATH = '/logistics/material-issue-requests';
const INSPECTIONS_PATH = '/quality/inspection-requests';
const CONSUMPTIONS_PATH = '/production/material-consumptions';

const PREVIEW = {
  workOrderId: 7001,
  closed: false,
  finalized: false,
  openSessionCount: 0,
  autoFinalizeOn: null,
  materialInputScan: true,
  reconcileTarget: true,
  trackingSystem: false,
  blockers: [],
  issueCancelPendingLotNos: [],
  returnNotReceivedLotNos: [],
  productionLots: [],
  materials: [],
  lots: [],
  fills: [],
};

const ISSUE_REQUEST = {
  materialIssueRequestId: 91,
  issueRequestNo: 'SYN-MIR-0091',
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  statusCode: 'COMPLETED',
  displayStatus: 'DONE',
  sourceWarehouseName: '합성 생산 창고',
  issueWorkDate: '2026-07-01',
  lineCount: 3,
  shortageQtyTotal: 0,
};

const INSPECTION = {
  inspectionRequestId: 301,
  inspectionRequestNo: 'SYN-IR-0301',
  inspectionTypeCode: 'SYN_PQC',
  statusCode: 'SYN_DONE',
  targetQty: 120,
  requestedAt: '2026-07-01T10:00:00+09:00',
};

const ISSUE_REQUEST_SHORT = {
  ...ISSUE_REQUEST,
  materialIssueRequestId: 92,
  issueRequestNo: 'SYN-MIR-0092',
  displayStatus: 'WAITING',
  shortageQtyTotal: 5,
};

const CONSUMPTION = {
  materialConsumptionId: 1,
  consumptionNo: 'SYN-MC-0001',
  workOrderId: 7001,
  itemId: 5002,
  lotId: 801,
  consumptionTypeCode: 'SYN_INPUT',
  inputQty: 12,
  uomId: 11,
  occurredAt: '2026-07-01T09:00:00+09:00',
  workerId: 101,
};

const MATERIAL = {
  itemId: 5002,
  itemCode: 'SYN-MAT-01',
  itemName: '합성 자재',
  uomId: 11,
  uomCode: 'EA',
  expectedQty: 10,
  issuedQty: 12,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  actualQty: 12,
  diffQty: 2,
  judgement: 'MATCH',
};

const paged = (items: unknown[]) => ({
  body: { items, page: { page: 1, size: 200, total: items.length } },
});

const detailTabs = async () => within(await screen.findByRole('tablist', { name: t.tabs.label }));

describe('W/O 진행현황 상세 탭', () => {
  it('출고 요청 탭은 이 W/O의 출고 요청을 조회하고 요청번호를 출고 관리로 잇는다', async () => {
    const { urls } = renderScreen({
      route: '/production/work-order-progress?workOrderId=7001&tab=issues',
      responses: { [ISSUE_REQUESTS_PATH]: paged([ISSUE_REQUEST]) },
    });

    const link = await screen.findByRole('link', {
      name: t.issueRequests.open('SYN-MIR-0091'),
    });

    expect(link.getAttribute('href')).toBe(
      '/production/material-issue-requests?q=SYN-WO-0007&id=91',
    );
    expect(urls.some((url) => url.startsWith(`${ISSUE_REQUESTS_PATH}?workOrderId=7001`))).toBe(
      true,
    );
    expect(urls).not.toContain(PREVIEW_PATH);
  });

  it('부족하면 부족 수량과 안내를 보이고 이 W/O의 자재 준비 현황으로 잇는다', async () => {
    renderScreen({
      route: '/production/work-order-progress?workOrderId=7001&tab=issues',
      responses: {
        [ISSUE_REQUESTS_PATH]: paged([
          { ...ISSUE_REQUEST_SHORT, dynamicShortageQtyTotal: 0, productionDate: '2026-07-02' },
        ]),
      },
    });

    expect(await screen.findByText(t.issueRequests.shortageNotice)).toBeTruthy();
    expect(screen.getByRole('cell', { name: '5' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: t.issueRequests.openReadiness }).getAttribute('href'),
    ).toBe('/production/material-readiness?from=2026-07-02&to=2026-07-02&no=SYN-WO-0007&id=7001');
  });

  it('다 받은 자재를 잃어 부족하면 품목과 부족 수량을 보이고 추가 출고 요청으로 잇는다', async () => {
    renderScreen({
      route: '/production/work-order-progress?workOrderId=7001&tab=issues',
      workOrders: [{ ...WORK_ORDER, statusCode: 'IN_PROGRESS' }],
      responses: {
        [ISSUE_REQUESTS_PATH]: paged([ISSUE_REQUEST]),
        [PREVIEW_PATH]: {
          body: {
            ...PREVIEW,
            lostMaterialShortages: [
              {
                itemId: 5002,
                itemCode: 'SYN-MAT-01',
                itemName: '합성 자재',
                uomId: 11,
                uomCode: 'KG',
                shortageQty: 6.231,
              },
            ],
          },
        },
      },
    });

    expect(await screen.findByText(t.issueRequests.lost.notice)).toBeTruthy();
    expect(screen.getByRole('cell', { name: '6.231' })).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: t.issueRequests.lost.requestItem('SYN-MAT-01') })
        .getAttribute('href'),
    ).toBe(
      '/production/material-issue-requests?new=1&wo=7001&item=5002&qty=6.231&reason=SHORTAGE_SUPPLEMENT',
    );
    expect(screen.queryByText(t.issueRequests.shortageNotice)).toBeNull();
    expect(
      (await detailTabs()).getByRole('tab', {
        name: new RegExp(`${t.tabs.issues}.*1.*${t.tabs.shortage}`),
      }),
    ).toBeTruthy();
  });

  it('탭 이름 옆에 건수를 보이고 부족한 출고 요청이 있으면 부족을 알린다', async () => {
    renderScreen({
      route: '/production/work-order-progress?workOrderId=7001',
      responses: {
        [ISSUE_REQUESTS_PATH]: paged([ISSUE_REQUEST, { ...ISSUE_REQUEST_SHORT }]),
        [CONSUMPTIONS_PATH]: paged([CONSUMPTION, { ...CONSUMPTION, materialConsumptionId: 2 }]),
      },
    });

    const tabs = await detailTabs();

    expect(
      await tabs.findByRole('tab', { name: new RegExp(`${t.tabs.issues}.*2.*${t.tabs.shortage}`) }),
    ).toBeTruthy();
    expect(await tabs.findByRole('tab', { name: new RegExp(`${t.tabs.inputs}.*1`) })).toBeTruthy();
  });

  it('투입 자재 탭은 투입 LOT을 추적 화면으로 잇고 자재별 현황을 보인다', async () => {
    renderScreen({
      route: '/production/work-order-progress?workOrderId=7001&tab=inputs',
      responses: {
        [PREVIEW_PATH]: { body: { ...PREVIEW, materials: [MATERIAL] } },
        [CONSUMPTIONS_PATH]: paged([CONSUMPTION]),
        '/trace/lots/801': {
          body: { lot: { lotId: 801, lotNo: 'SYN-LOT-801', lotTypeCode: 'MATERIAL' } },
        },
      },
    });

    const link = await screen.findByRole('link', { name: t.inputLots.openTrace('SYN-LOT-801') });

    expect(link.getAttribute('href')).toBe('/production/material-trace?lot=801');
    expect(await screen.findByText('SYN-MAT-01')).toBeTruthy();
  });

  it('탭을 누르면 주소에 남기고 검사 의뢰는 그 탭을 열 때만 조회한다', async () => {
    const { urls, user } = renderScreen({
      route: '/production/work-order-progress?workOrderId=7001',
      responses: { [INSPECTIONS_PATH]: paged([INSPECTION]) },
    });

    const tabs = await detailTabs();
    expect(urls.some((url) => url.startsWith(INSPECTIONS_PATH))).toBe(false);
    await user.click(tabs.getByRole('tab', { name: new RegExp(t.tabs.quality) }));

    expect(await screen.findByText('SYN-IR-0301')).toBeTruthy();
    expect(screen.getByTestId('location').textContent).toContain('tab=quality');
    expect(urls.some((url) => url.startsWith(`${INSPECTIONS_PATH}?workOrderId=7001`))).toBe(true);
    expect(urls).not.toContain(PREVIEW_PATH);
  });

  it('권한이 없는 조회는 그 탭 안에서 권한 없음으로 알린다', async () => {
    renderScreen({
      route: '/production/work-order-progress?workOrderId=7001&tab=close',
      responses: { [PREVIEW_PATH]: { status: 403, body: { message: '권한 없음' } } },
    });

    expect(await screen.findByText(messages.httpError.forbidden)).toBeTruthy();
    expect((await detailTabs()).getByRole('tab', { name: t.tabs.info })).toBeTruthy();
  });

  it('마감됐지만 정산 전인 W/O는 마감 탭에 확인할 수를 보이고 W/O 마감으로 잇는다', async () => {
    const { user } = renderScreen({
      route: '/production/work-order-progress?workOrderId=7001',
      workOrders: [
        {
          ...WORK_ORDER,
          statusCode: 'CLOSED',
          closedAt: '2026-07-01T18:00:00+09:00',
          plannedStartAt: '2026-07-01T08:00:00+09:00',
        },
      ],
      responses: {
        [PREVIEW_PATH]: {
          body: {
            ...PREVIEW,
            closed: true,
            blockers: ['RETURN_NOT_RECEIVED'],
            returnNotReceivedLotNos: ['SYN-LOT-1'],
          },
        },
      },
    });

    const tabs = await detailTabs();
    const closeTab = await tabs.findByRole('tab', { name: new RegExp(t.tabs.closeChecks(1)) });
    await user.click(closeTab);

    const link = await screen.findByRole('link', { name: t.close.openWorkOrderClose });
    const target = new URL(link.getAttribute('href') ?? '', 'http://localhost');

    expect(target.pathname).toBe('/production/work-order-close');
    expect(target.searchParams.get('workOrderId')).toBe('7001');
    expect(target.searchParams.get('item')).toBe('SYN-ITEM-0001');
    expect(screen.getByText(t.close.lots('SYN-LOT-1'))).toBeTruthy();
  });
});
