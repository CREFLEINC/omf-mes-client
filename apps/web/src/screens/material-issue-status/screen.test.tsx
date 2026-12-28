import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { MaterialIssueStatusScreen } from './screen';
import type { MaterialIssueRequestDetailView, MaterialIssueRequestView } from './api-types';
import { SessionProvider } from '../../patterns/session';

const t = messages.materialIssueStatus;

const PLANT = {
  plantId: 8401,
  businessUnitId: 8301,
  legalEntityId: 8201,
  plantCode: 'G1',
  plantName: '합성 1공장',
  timezoneCode: 'Asia/Ho_Chi_Minh',
  isActive: true,
};

const request = (
  id: number,
  overrides: Partial<MaterialIssueRequestView> = {},
): MaterialIssueRequestView => ({
  materialIssueRequestId: id,
  issueRequestNo: `SYN-MIR-${String(id).padStart(2, '0')}`,
  workOrderId: 100 + id,
  workOrderNo: `SYN-WO-${String(id)}`,
  destinationLocationId: 501,
  destinationLocationName: '합성 조립 현장',
  destinationLabel: '합성 조립 현장',
  statusCode: 'WAITING',
  displayStatus: 'WAITING',
  sourceWarehouseId: 7001,
  sourceWarehouseName: '합성 생산창고 A',
  issueWorkDate: '2026-11-20',
  productionDate: '2026-11-23',
  productionPlanId: 9001,
  productionPlanNo: 'SYN-PP-01',
  lineCount: 1,
  shortageQtyTotal: 0,
  dynamicShortageQtyTotal: 0,
  versionNo: 3,
  ...overrides,
});

const REQUESTS = [
  request(1),
  request(2, {
    displayStatus: 'IN_PROGRESS',
    statusCode: 'IN_PROGRESS',
    productionPlanId: 9002,
    productionPlanNo: 'SYN-PP-02',
    demandWorkOrders: [
      {
        workOrderId: 102,
        workOrderNo: 'SYN-WO-2',
        planDate: '2026-11-23',
        plannedStartAt: null,
        productionLine: {
          productionLineId: 31,
          lineCode: 'SYN-L2',
          lineName: '합성 2라인',
          nameVi: null,
        },
        item: null,
      },
    ],
  }),
  request(3, { shortageQtyTotal: 15, dynamicShortageQtyTotal: 5 }),
  request(4, {
    displayStatus: 'DONE',
    closeReasonCode: 'WO_CANCELLED',
    issueCompletedDate: '2026-11-21',
  }),
  request(5, { releaseErrorText: '출발 생산 창고가 비활성입니다.' }),
];

const wholeLotLine = (
  id: number,
  lineNo: number,
  overrides: Partial<MaterialIssueRequestDetailView['lines'][number]>,
): MaterialIssueRequestDetailView['lines'][number] => ({
  materialIssueRequestLineId: id * 10 + lineNo,
  materialIssueRequestId: id,
  lineNo,
  itemId: 600 + lineNo,
  itemCode: lineNo === 1 ? 'SYN-RM-1020' : 'SYN-RM-2210',
  itemName: lineNo === 1 ? '합성 커버 플레이트' : '합성 실리콘 패드',
  uomId: 1,
  uomCode: 'EA',
  requestedQty: lineNo === 1 ? 150 : 60,
  issuedQty: 0,
  pickedQty: 0,
  ...overrides,
});

const WHOLE_LOT: Record<number, MaterialIssueRequestDetailView> = {
  21: {
    materialIssueRequest: request(21, {
      wholeLot: true,
      displayStatus: 'RELEASED',
      statusCode: 'REGISTERED',
    }),
    lines: [
      wholeLotLine(21, 1, {
        plannedIssueQty: 200,
        excessQty: 50,
        lots: [],
      }),
      wholeLotLine(21, 2, {
        plannedIssueQty: 80,
        excessQty: 20,
        lots: [],
      }),
    ],
  },
  22: {
    materialIssueRequest: request(22, {
      wholeLot: true,
      displayStatus: 'DONE',
      statusCode: 'POSTED',
      completion: {
        modeCode: 'UNPICKED',
        completedAt: '2026-12-02T00:48:00Z',
        completedByName: '합성 작업자 2041',
        workerName: null,
        terminalCode: 'PDA-07',
        goodsIssueNo: 'SYN-GI-0112',
      },
    }),
    lines: [
      wholeLotLine(22, 1, {
        issuedQty: 200,
        pickedQty: 200,
        plannedIssueQty: 200,
        excessQty: 50,
        lots: [
          { lotNo: 'SYN-ML-A', locationCode: 'L1-03', qty: 100, recommended: true, issued: true },
          { lotNo: 'SYN-ML-B', locationCode: 'L2-01', qty: 100, recommended: true, issued: true },
        ],
      }),
    ],
  },
  23: {
    materialIssueRequest: request(23, {
      wholeLot: true,
      displayStatus: 'DONE',
      statusCode: 'POSTED',
      completion: {
        modeCode: 'PICKED',
        completedAt: '2026-12-02T00:48:00Z',
        completedByName: '합성 작업자 2041',
        workerName: null,
        terminalCode: null,
        goodsIssueNo: null,
      },
    }),
    lines: [
      wholeLotLine(23, 1, {
        issuedQty: 180,
        pickedQty: 180,
        plannedIssueQty: 180,
        excessQty: 30,
        lots: [
          { lotNo: 'SYN-ML-A', locationCode: 'L1-03', qty: 100, recommended: true, issued: true },
          { lotNo: 'SYN-ML-C', locationCode: 'L1-05', qty: 80, recommended: false, issued: true },
        ],
      }),
    ],
  },
  24: {
    materialIssueRequest: request(24, {
      wholeLot: true,
      displayStatus: 'IN_PROGRESS',
      statusCode: 'IN_PROGRESS',
    }),
    lines: [
      wholeLotLine(24, 1, {
        pickedQty: 180,
        plannedIssueQty: 180,
        excessQty: 30,
        lots: [
          { lotNo: 'SYN-ML-A', locationCode: 'L1-03', qty: 100, recommended: true, issued: false },
          { lotNo: 'SYN-ML-C', locationCode: 'L1-05', qty: 80, recommended: false, issued: false },
        ],
      }),
    ],
  },
};

const detailOf = (id: number): MaterialIssueRequestDetailView =>
  WHOLE_LOT[id] ?? {
    materialIssueRequest: REQUESTS.find((row) => row.materialIssueRequestId === id) ?? request(id),
    lines: [
      {
        materialIssueRequestLineId: id * 10,
        materialIssueRequestId: id,
        lineNo: 1,
        itemId: 601,
        itemCode: 'SYN-IT-1',
        itemName: '합성 커넥터',
        uomId: 1,
        uomCode: 'EA',
        requestedQty: 100,
        issuedQty: id === 2 ? 40 : 0,
        pickedQty: id === 2 ? 60 : 0,
        ...(id === 3 ? { incomingQty: 12 } : {}),
        ...(id === 2 ? { transferredInQty: 7 } : {}),
        ...(id === 4 ? { requiredQty: 75, packageQty: 25 } : {}),
        ...(id === 60 ? { requestedQty: 336, requiredQty: 321, cartLoadQty: 24 } : {}),
      },
    ],
  };

interface Recorded {
  method: string;
  url: URL;
  body: unknown;
}

interface SetupOptions {
  canCreate?: boolean;
  route?: string;
  respondPut?: (body: Record<string, unknown>) => Response | undefined;
  historyStatus?: number;
  historyErrorBody?: unknown;
  detailAfterPut?: MaterialIssueRequestDetailView;
  extraPlants?: (typeof PLANT)[];
  releaseSetting?: Record<string, unknown>;
  canToggleRelease?: boolean;
}

const setup = (options: SetupOptions = {}) => {
  let putDone = false;
  const writes: Recorded[] = [];
  const lists: URL[] = [];
  const pathOf = (request: Request) => new URL(request.url).pathname;
  const isGet = (request: Request, path: string | RegExp) =>
    request.method === 'GET' &&
    (typeof path === 'string' ? pathOf(request) === path : path.test(pathOf(request)));

  const routes: StubRoute[] = [
    {
      match: (request) => isGet(request, '/logistics/material-issue-release-settings'),
      respond: () =>
        options.releaseSetting === undefined
          ? jsonResponse({ message: 'not found' }, { status: 404 })
          : jsonResponse(options.releaseSetting),
    },
    {
      match: (request) => isGet(request, '/mdm/plants'),
      respond: () => {
        const plants = [PLANT, ...(options.extraPlants ?? [])];
        return jsonResponse({ items: plants, page: { page: 1, size: 200, total: plants.length } });
      },
    },
    {
      match: (request) => isGet(request, '/mdm/warehouses'),
      respond: () =>
        jsonResponse({
          items: [
            {
              warehouseId: 7001,
              plantId: 8401,
              businessUnitId: 8301,
              warehouseCode: 'SYN-PW-A',
              warehouseName: '합성 생산창고 A',
              warehouseTypeCode: 'MATERIAL',
              isExternal: false,
              isDefect: false,
              isActive: true,
            },
            {
              warehouseId: 7002,
              plantId: 8401,
              businessUnitId: 8301,
              warehouseCode: 'SYN-PW-B',
              warehouseName: '합성 생산창고 B',
              warehouseTypeCode: 'MATERIAL',
              isExternal: false,
              isDefect: false,
              isActive: true,
            },
          ],
          page: { page: 1, size: 200, total: 2 },
        }),
    },
    {
      match: (request) => isGet(request, /^\/mdm\/locations\/\d+$/),
      respond: () =>
        jsonResponse({ location: { locationId: 501, warehouseId: 7101 }, editability: {} }),
    },
    {
      match: (request) =>
        isGet(request, '/mdm/locations') && new URL(request.url).searchParams.has('locationCode'),
      respond: (request) => {
        const code = new URL(request.url).searchParams.get('locationCode');
        return jsonResponse({
          items:
            code === 'L1-03'
              ? [
                  {
                    locationId: 601,
                    warehouseId: 7101,
                    locationCode: 'L1-03',
                    locationName: 'L1-03',
                    aliasName: '자재 선반 A',
                    isActive: true,
                  },
                ]
              : [],
          page: { page: 1, size: 50, total: code === 'L1-03' ? 1 : 0 },
        });
      },
    },
    {
      match: (request) => isGet(request, '/mdm/locations'),
      respond: () =>
        jsonResponse({
          items: [
            {
              locationId: 501,
              locationCode: 'SYN-L1',
              locationName: '합성 조립 현장',
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (request) => isGet(request, '/mdm/code-values'),
      respond: () =>
        jsonResponse({
          items: [
            { codeValueId: 1, code: 'SYN_URGENT', codeName: '합성 긴급 대응', displayOrder: 1 },
          ],
          page: { page: 1, size: 100, total: 1 },
        }),
    },
    {
      match: (request) => isGet(request, '/logistics/material-issue-requests'),
      respond: (request) => {
        lists.push(new URL(request.url));
        return jsonResponse({
          items: REQUESTS,
          page: { page: 1, size: 50, total: REQUESTS.length },
        });
      },
    },
    {
      match: (request) => isGet(request, /^\/logistics\/material-issue-requests\/\d+\/history$/),
      respond: () =>
        options.historyStatus !== undefined
          ? jsonResponse(options.historyErrorBody ?? { message: '' }, {
              status: options.historyStatus,
            })
          : jsonResponse({
              items: [
                {
                  occurredAt: '2026-11-03T09:15:00+07:00',
                  actorName: '합성 관리자',
                  eventCode: 'PLANNED_OVERRIDE',
                  detail: { reason: 'SYN_URGENT', after: [{ itemId: 601, requestedQty: 30 }] },
                },
                {
                  occurredAt: '2026-11-02T17:00:00Z',
                  actorName: null,
                  eventCode: 'ISSUE_DATE_CHANGED',
                  detail: { before: '2026-11-19', after: '2026-11-20' },
                },
                {
                  occurredAt: '2026-11-02T14:10:00+07:00',
                  actorName: '합성 관리자',
                  eventCode: 'CREATED',
                  detail: {},
                },
              ],
            }),
    },
    {
      match: (request) => isGet(request, /^\/logistics\/material-issue-requests\/\d+$/),
      respond: (request) => {
        const id = Number(pathOf(request).split('/').at(-1));
        if (putDone && options.detailAfterPut !== undefined) {
          return jsonResponse(options.detailAfterPut);
        }
        return id === 404
          ? jsonResponse({ message: '없음' }, { status: 404 })
          : jsonResponse(detailOf(id));
      },
    },
    {
      match: (request) => isGet(request, /^\/production\/work-orders\/\d+$/),
      respond: () =>
        jsonResponse({
          workOrderId: 101,
          productionWarehouseMode: true,
          productionWarehouses: [
            { warehouseId: 7001, warehouseCode: 'SYN-PW-A', warehouseName: '합성 생산창고 A' },
          ],
        }),
    },
    {
      match: (request) => request.method !== 'GET',
      respond: async (request) => {
        const body = JSON.parse(await request.clone().text()) as Record<string, unknown>;
        writes.push({ method: request.method, url: new URL(request.url), body });
        if (pathOf(request).startsWith('/logistics/material-issue-release-settings/')) {
          const enabled = body.enabled === true;
          return jsonResponse({
            ...options.releaseSetting,
            autoEnabled: enabled,
            autoFrom: enabled ? '2026-11-07' : null,
            release: body.start === 'NOW' ? { releasedCount: 3, failedCount: 0 } : null,
          });
        }
        if (request.method === 'PUT') putDone = true;
        const custom = request.method === 'PUT' ? options.respondPut?.(body) : undefined;
        if (custom !== undefined) return custom;
        const id = Number(pathOf(request).split('/').at(-1)?.split(':')[0]);
        return jsonResponse(detailOf(id));
      },
    },
  ];

  renderWithProviders(
    <SessionProvider>
      <MaterialIssueStatusScreen
        canCreate={options.canCreate ?? true}
        canToggleRelease={options.canToggleRelease ?? true}
      />
    </SessionProvider>,
    {
      session: null,
      fetch: createStubFetch(routes),
      route: options.route ?? '/production/material-issue-requests',
    },
  );
  return { user: userEvent.setup(), writes, lists };
};

const listTable = async () => within(await screen.findByRole('table', { name: t.listTitle }));
const rowOf = async (requestNo: string) => {
  const found = (await listTable()).getByRole('button', { name: requestNo }).closest('tr');
  if (found === null) throw new Error(`${requestNo} 줄이 없다`);
  return within(found);
};
const panel = async () => within(await screen.findByRole('region', { name: t.detail.label }));

describe('W-02-11 출고 요청 현황 — 목록', () => {
  it('FR-023 목록 칸은 「출고 예정일」(옛 출고 작업일) · 「출고 완료일」 — 완료일이 없으면 빈칸', async () => {
    setup();

    const table = await listTable();
    const headers = table
      .getAllByRole('columnheader')
      .map(
        (each) =>
          [t.columns.issueCompletedDate, t.columns.issueWorkDate].find((label) =>
            each.textContent?.startsWith(label),
          ) ?? each.textContent,
      );
    expect(headers).toContain(t.columns.issueWorkDate);
    expect(t.columns.issueWorkDate).toBe('출고 예정일');
    expect(headers.indexOf(t.columns.issueCompletedDate)).toBe(
      headers.indexOf(t.columns.issueWorkDate) + 1,
    );
    expect(headers).not.toContain('출고 작업일');
    expect((await rowOf('SYN-MIR-04')).getByText('11-21(토)')).toBeInTheDocument();
    const cells = (await rowOf('SYN-MIR-01')).getAllByRole('cell');
    expect(cells[headers.indexOf(t.columns.issueCompletedDate)]).toHaveTextContent(/^$/);
  });

  it('FR-023 조회 조건 「출고 예정일」 하나 — 고른 날을 issueWorkDateFrom · To 로 보낸다', async () => {
    const { lists } = setup({ route: '/production/material-issue-requests?wdate=2026-11-20' });

    await listTable();
    expect(screen.getByLabelText(t.filters.issueWorkDate)).toBeInTheDocument();
    expect(screen.queryByLabelText('출고 작업 시작일')).toBeNull();
    const last = lists.at(-1);
    expect(last?.searchParams.get('issueWorkDateFrom')).toBe('2026-11-20');
    expect(last?.searchParams.get('issueWorkDateTo')).toBe('2026-11-20');
  });

  it('FR-023b 조회 조건 「출고 완료일」 하나 — 고른 날을 issueCompletedDate 로 보내고, 비우면 보내지 않는다', async () => {
    const { lists } = setup({
      route: '/production/material-issue-requests?cdate=2026-12-01&sort=cd-desc',
    });

    await listTable();
    expect(screen.getByLabelText(t.filters.issueCompletedDate)).toBeInTheDocument();
    const last = lists.at(-1);
    expect(last?.searchParams.get('issueCompletedDate')).toBe('2026-12-01');
    expect(last?.searchParams.get('sort')).toBe('issueCompletedDate,desc');
    expect(last?.searchParams.get('issueWorkDateFrom')).toBeNull();
  });

  it('FR-023b 출고 완료일을 비우면 그 조건을 보내지 않는다', async () => {
    const { lists } = setup({ route: '/production/material-issue-requests' });

    await listTable();
    expect(lists.at(-1)?.searchParams.get('issueCompletedDate')).toBeNull();
  });

  it('FR-023 옛 링크(wfrom · wto)는 wfrom 을 그 날로 읽고, 비우면 거르지 않는다', async () => {
    const { lists } = setup({
      route: '/production/material-issue-requests?wfrom=2026-11-19&wto=2026-11-25',
    });

    await listTable();
    expect(lists.at(-1)?.searchParams.get('issueWorkDateFrom')).toBe('2026-11-19');
    expect(lists.at(-1)?.searchParams.get('issueWorkDateTo')).toBe('2026-11-19');
  });

  it('FR-023 출고 예정일을 비우면 날짜로 거르지 않는다', async () => {
    const { lists } = setup();

    await listTable();
    expect(lists.at(-1)?.searchParams.has('issueWorkDateFrom')).toBe(false);
    expect(lists.at(-1)?.searchParams.has('issueWorkDateTo')).toBe(false);
  });

  it('FR-023a 「출고 완료일」 열 제목을 누르면 내림차순 → 오름차순 → 기본으로 돈다(aria-sort · 질의 sort)', async () => {
    const { user, lists } = setup();
    const header = async () =>
      (await listTable()).getByRole('columnheader', {
        name: new RegExp(t.columns.issueCompletedDate),
      });
    const sortButton = async (name: string) => (await listTable()).getByRole('button', { name });

    expect(await header()).toHaveAttribute('aria-sort', 'none');
    expect(lists.at(-1)?.searchParams.has('sort')).toBe(false);

    await user.click(await sortButton(t.columns.issueCompletedDate));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueCompletedDate,desc'),
    );
    await waitFor(async () => expect(await header()).toHaveAttribute('aria-sort', 'descending'));

    await user.click(await sortButton(t.columns.issueCompletedDate));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueCompletedDate,asc'),
    );
    await waitFor(async () => expect(await header()).toHaveAttribute('aria-sort', 'ascending'));

    await user.click(await sortButton(t.columns.issueCompletedDate));
    await waitFor(() => expect(lists.at(-1)?.searchParams.has('sort')).toBe(false));
    await waitFor(async () => expect(await header()).toHaveAttribute('aria-sort', 'none'));
    expect(
      (await listTable())
        .getAllByRole('columnheader')
        .filter((each) => each.hasAttribute('aria-sort')),
    ).toHaveLength(2);
  });

  it('출고 예정일 열 제목도 내림차순 → 오름차순 → 기본으로 돌고, 다른 열 정렬은 풀린다(사용자 지시 2026-12-09)', async () => {
    const { user, lists } = setup({ route: '/production/material-issue-requests?sort=cd-desc' });
    const header = async (name: string) =>
      (await listTable()).getByRole('columnheader', { name: new RegExp(name) });
    const sortButton = async (name: string) => (await listTable()).getByRole('button', { name });

    await user.click(await sortButton(t.columns.issueWorkDate));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueWorkDate,desc'));
    await waitFor(async () =>
      expect(await header(t.columns.issueWorkDate)).toHaveAttribute('aria-sort', 'descending'),
    );
    expect(await header(t.columns.issueCompletedDate)).toHaveAttribute('aria-sort', 'none');

    await user.click(await sortButton(t.columns.issueWorkDate));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueWorkDate,asc'));
    await user.click(await sortButton(t.columns.issueWorkDate));
    await waitFor(() => expect(lists.at(-1)?.searchParams.has('sort')).toBe(false));
  });

  it('FR-023a 초기화하면 정렬도 풀림 — 주소의 sort 를 지우고 서버 기본 순서로', async () => {
    const { user, lists } = setup({ route: '/production/material-issue-requests?sort=cd-desc' });
    await listTable();
    expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueCompletedDate,desc');

    await user.click(screen.getByRole('button', { name: t.filters.reset }));

    await waitFor(() => expect(lists.at(-1)?.searchParams.has('sort')).toBe(false));
    await waitFor(async () =>
      expect(
        (await listTable()).getByRole('columnheader', {
          name: new RegExp(t.columns.issueCompletedDate),
        }),
      ).toHaveAttribute('aria-sort', 'none'),
    );
  });

  it('FR-023a 정렬은 주소(sort=cd-asc)에 남아 새로 열어도 유지되고, 정렬을 바꾸면 1쪽으로 간다', async () => {
    const { user, lists } = setup({
      route: '/production/material-issue-requests?sort=cd-asc&page=2',
    });
    const table = await listTable();

    expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueCompletedDate,asc');
    expect(lists.at(-1)?.searchParams.get('page')).toBe('2');
    expect(
      table.getByRole('columnheader', { name: new RegExp(t.columns.issueCompletedDate) }),
    ).toHaveAttribute('aria-sort', 'ascending');

    (await listTable()).getByRole('button', { name: t.columns.issueCompletedDate }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lists.at(-1)?.searchParams.has('sort')).toBe(false));
    expect(lists.at(-1)?.searchParams.get('page')).toBe('1');
  });

  it('자재를 쓸 W/O 의 생산라인을 생산라인 열에 보이고, 값을 받지 못한 요청은 빈칸이다', async () => {
    setup();

    const table = await listTable();
    const column = table
      .getAllByRole('columnheader')
      .findIndex((each) => each.textContent?.startsWith(t.columns.productionLine));
    expect(column).toBeGreaterThan(-1);
    expect((await rowOf('SYN-MIR-02')).getAllByRole('cell')[column]).toHaveTextContent('SYN-L2');
    expect((await rowOf('SYN-MIR-01')).getAllByRole('cell')[column]).toHaveTextContent(/^$/);
  });

  it('US6-2 부족이 있는 요청에 「부족 N」을 보이고, 조건이 계약 조건으로 나간다', async () => {
    const { user, lists } = setup();

    expect((await rowOf('SYN-MIR-03')).getByText(t.shortageChip('20'))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('checkbox', { name: t.filters.hasShortage }));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('hasShortage')).toBe('true'));
    expect(lists.at(-1)?.searchParams.get('plantId')).toBe('8401');

    await user.click(screen.getByRole('checkbox', { name: t.status.WAITING }));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.getAll('displayStatus')).toEqual(['WAITING']),
    );
  });
});

describe('W-02-11 출고 요청 현황 — 상세', () => {
  it('대차로 나르는 품목이 있으면 요청 오른쪽에 대차 대수를 보이고, 수량을 고치면 따라 바뀐다', async () => {
    const { user } = setup({ route: '/production/material-issue-requests?id=60' });
    const detail = await panel();

    expect(await detail.findByRole('columnheader', { name: '대차' })).toBeInTheDocument();
    expect(detail.getByText('24 EA씩 14대')).toBeInTheDocument();

    const field = detail.getByRole('textbox', { name: t.detail.lines.qtyLabel('SYN-IT-1') });
    await user.clear(field);
    await user.type(field, '330');
    expect(detail.getByText('24 EA씩 13대 + 18 EA')).toBeInTheDocument();
  });

  it('대차로 나르는 품목이 없으면 대차 열이 없다', async () => {
    setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    await detail.findByRole('textbox', { name: t.detail.lines.qtyLabel('SYN-IT-1') });
    expect(detail.queryByRole('columnheader', { name: '대차' })).not.toBeInTheDocument();
  });

  it('US5-2 대기 요청의 수량을 고쳐 저장하면 바뀐 줄만 versionNo 와 함께 보낸다', async () => {
    const { user, writes } = setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    const field = await detail.findByRole('textbox', { name: t.detail.lines.qtyLabel('SYN-IT-1') });
    await user.clear(field);
    await user.type(field, '120');
    await user.click(detail.getByRole('button', { name: t.detail.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.method).toBe('PUT');
    expect(writes[0]?.body).toEqual({
      versionNo: 3,
      lines: [{ materialIssueRequestLineId: 10, requestedQty: 120 }],
    });
    expect(await screen.findByText(t.toast.saved)).toBeInTheDocument();
  });

  it('자재를 쓸 W/O 를 받은 요청은 W/O 다음 칸에 생산라인 코드와 이름을 보인다', async () => {
    setup({ route: '/production/material-issue-requests?id=2' });
    const head = within(await (await panel()).findByLabelText(t.detail.headLabel));

    const terms = head.getAllByRole('term').map((each) => each.textContent);
    expect(terms.indexOf(t.columns.productionLine)).toBe(terms.indexOf(t.columns.workOrder) + 1);
    expect(head.getByText('SYN-L2 합성 2라인')).toBeInTheDocument();
  });

  it('자재를 쓸 W/O 를 주지 않는 서버에서는 생산라인 칸이 없다', async () => {
    setup({ route: '/production/material-issue-requests?id=1' });
    const head = within(await (await panel()).findByLabelText(t.detail.headLabel));

    expect(head.queryByText(t.columns.productionLine)).toBeNull();
  });

  it('US5-6 · US5-10 진행 중 요청은 잠김 안내를 보이고, 기출고 미만 수량은 칸 오류로 저장을 막는다', async () => {
    const { user, writes } = setup({ route: '/production/material-issue-requests?id=2' });
    const detail = await panel();

    expect(await detail.findByText(t.detail.locked)).toBeInTheDocument();
    expect(detail.queryByRole('button', { name: t.detail.changeDate })).not.toBeInTheDocument();
    expect(detail.queryByRole('button', { name: t.detail.cancel })).not.toBeInTheDocument();
    expect(detail.queryByText('일부 진행돼 취소할 수 없습니다')).not.toBeInTheDocument();

    const field = detail.getByRole('textbox', { name: t.detail.lines.qtyLabel('SYN-IT-1') });
    await user.clear(field);
    await user.type(field, '30');

    expect(detail.getByText(t.detail.lines.belowIssued('SYN-IT-1', '40'))).toBeInTheDocument();
    expect(detail.getByRole('button', { name: t.detail.save })).toBeDisabled();
    expect(writes).toHaveLength(0);
  });

  it('US5-3 출고 작업일 변경 창은 고른 날의 배포 시점을 안내하고, 저장은 날짜와 versionNo 만 보낸다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-19T03:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { user, writes } = setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    await user.click(await detail.findByRole('button', { name: t.detail.changeDate }));
    const dateDialog = within(await screen.findByRole('dialog', { name: t.dateDialog.title }));
    expect(dateDialog.getByText(t.dateDialog.scheduled('11-20(금)'))).toBeInTheDocument();
    await user.click(dateDialog.getByRole('button', { name: t.dateDialog.submit }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toEqual({ versionNo: 3, issueWorkDate: '2026-11-20' });
    expect(await screen.findByText(t.toast.dateChanged('11-20(금)'))).toBeInTheDocument();
  });

  it('US5-7 휴일(422 HOLIDAY_ACK_REQUIRED)이면 경고 창을 띄우고 「그래도 변경」은 acknowledgeHoliday 를 실어 다시 보낸다', async () => {
    const { user, writes } = setup({
      route: '/production/material-issue-requests?id=1',
      respondPut: (body) =>
        body.acknowledgeHoliday === true
          ? undefined
          : jsonResponse(
              {
                errors: [{ scope: 'screen', code: 'HOLIDAY_ACK_REQUIRED', message: '휴일입니다' }],
              },
              { status: 422 },
            ),
    });
    const detail = await panel();

    await user.click(await detail.findByRole('button', { name: t.detail.changeDate }));
    const dateDialog = within(await screen.findByRole('dialog', { name: t.dateDialog.title }));
    await user.click(dateDialog.getByRole('button', { name: t.dateDialog.submit }));

    const holiday = within(await screen.findByRole('dialog', { name: t.holidayDialog.title }));
    await user.click(holiday.getByRole('button', { name: t.holidayDialog.submit }));

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]?.body).toMatchObject({
      acknowledgeHoliday: true,
      issueWorkDate: '2026-11-20',
    });
  });

  it('US5-1 대기 요청 취소는 확인 창에서 사유와 함께 :cancel 로 보낸다', async () => {
    const { user, writes } = setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    await user.click(await detail.findByRole('button', { name: t.detail.cancel }));
    const dialog = within(
      await screen.findByRole('dialog', { name: t.cancelDialog.title('SYN-MIR-01') }),
    );
    expect(dialog.getByText(t.cancelDialog.waiting)).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: t.cancelDialog.reason }), '계획 변경');
    await user.click(dialog.getByRole('button', { name: t.cancelDialog.submit }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.url.pathname).toBe('/logistics/material-issue-requests/1:cancel');
    expect(writes[0]?.body).toEqual({ versionNo: 3, reason: '계획 변경' });
    expect(await screen.findByText(t.toast.cancelled('SYN-MIR-01'))).toBeInTheDocument();
  });
});

describe('W-02-11 출고 요청 현황 — LOT 통째(피처 021)', () => {
  const lineRow = (detail: ReturnType<typeof within>, itemCode: string) => {
    const row = detail.getByText(itemCode).closest('tr');
    if (row === null) throw new Error(`${itemCode} 줄이 없다`);
    return within(row);
  };
  const lotRow = (detail: ReturnType<typeof within>, lotNo: string) =>
    within(detail.getByRole('row', { name: t.detail.wholeLot.lotRowLabel(lotNo) }));

  it('T-7 출고가 0 인 통째 요청은 피킹이 시작돼도 「요청 취소」로 :cancel 을 보낸다', async () => {
    const { user, writes } = setup({ route: '/production/material-issue-requests?id=24' });
    const detail = await panel();

    await user.click(await detail.findByRole('button', { name: t.detail.cancel }));
    const dialog = within(
      await screen.findByRole('dialog', { name: t.cancelDialog.title('SYN-MIR-24') }),
    );
    await user.type(dialog.getByRole('textbox', { name: t.cancelDialog.reason }), '자재 변경');
    await user.click(dialog.getByRole('button', { name: t.cancelDialog.submit }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.url.pathname).toBe('/logistics/material-issue-requests/24:cancel');
  });
});

describe('W-02-11 출고 요청 현황 — G2 확인', () => {
  it('C-6 공장 · 출발 생산 창고 · 확인칸은 접혀 있고, 처음 값과 다른 것만 칩이 되어 ×로 푼다', async () => {
    const first = { ...PLANT, plantId: 8400, plantCode: 'A0', plantName: '합성 0공장' };
    const { user, lists } = setup({
      route: '/production/material-issue-requests?plant=8401&q=SYN-WO&short=1',
      extraPlants: [first],
    });
    await listTable();

    expect(screen.getByLabelText(t.filters.plant)).not.toBeVisible();
    expect(screen.queryByRole('checkbox', { name: t.filters.hasShortage })).toBeNull();
    const filters = within(screen.getByRole('region', { name: t.filters.label }));
    expect(await filters.findByText(t.filters.chipPlant('합성 1공장'))).toBeVisible();
    expect(
      filters.getByRole('button', {
        name: messages.common.filterMore.remove(t.filters.hasShortage),
      }),
    ).toBeVisible();
    expect(filters.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(2);

    await user.click(
      filters.getByRole('button', {
        name: messages.common.filterMore.remove(t.filters.hasShortage),
      }),
    );
    await waitFor(() => expect(lists.at(-1)?.searchParams.has('hasShortage')).toBe(false));
    expect(lists.at(-1)?.searchParams.get('plantId')).toBe('8401');
    expect(lists.at(-1)?.searchParams.get('q')).toBe('SYN-WO');

    await user.click(
      filters.getByRole('button', {
        name: messages.common.filterMore.remove(t.filters.chipPlant('합성 1공장')),
      }),
    );
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('plantId')).toBe('8400'));
    expect(filters.queryByText(t.filters.chipPlant('합성 1공장'))).toBeNull();
  });

  it('C-6 「초기화」는 처음 값과 다를 때만 보이고, 공장은 남긴다', async () => {
    const { user, lists } = setup();
    await listTable();

    expect(screen.queryByRole('button', { name: t.filters.reset })).toBeNull();

    await user.type(screen.getByLabelText(t.filters.workOrder), 'SYN-WO-3{Enter}');
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('q')).toBe('SYN-WO-3'));
    await user.click(screen.getByRole('button', { name: t.filters.reset }));

    await waitFor(() => expect(lists.at(-1)?.searchParams.has('q')).toBe(false));
    expect(lists.at(-1)?.searchParams.get('plantId')).toBe('8401');
    expect(screen.getByLabelText(t.filters.workOrder)).toHaveValue('');
    expect(screen.queryByRole('button', { name: t.filters.reset })).toBeNull();
  });

  it('#232 1 주소로 고른 공장에서 W/O 번호를 검색해도 공장이 첫 공장으로 바뀌지 않는다', async () => {
    const first = { ...PLANT, plantId: 8400, plantCode: 'A0', plantName: '합성 0공장' };
    const { user, lists } = setup({
      route: '/production/material-issue-requests?plant=8401',
      extraPlants: [first],
    });
    await listTable();

    await user.type(screen.getByLabelText(t.filters.workOrder), 'SYN-WO-3{Enter}');

    await waitFor(() => expect(lists.at(-1)?.searchParams.get('q')).toBe('SYN-WO-3'));
    expect(lists.at(-1)?.searchParams.get('plantId')).toBe('8401');
    expect(screen.getByLabelText(t.filters.plant)).toHaveTextContent('합성 1공장');
  });

  const editQty = async (user: ReturnType<typeof userEvent.setup>, id: number, value: string) => {
    const detail = await panel();
    const field = await detail.findByRole('textbox', {
      name: t.detail.lines.qtyLabel('SYN-IT-1'),
    });
    await user.clear(field);
    await user.type(field, value);
    await user.click(detail.getByRole('button', { name: t.detail.save }));
    void id;
    return detail;
  };
});

describe('W-02-11 출고 요청 현황 — 004 뒤 불변', () => {
  it('R2-1 목록 요청에 requestTypeCode 를 싣지 않아 서버 기본값(WORK_ORDER)으로 지금과 같은 목록을 받는다', async () => {
    const { user, lists } = setup();

    await rowOf('SYN-MIR-01');
    expect(lists.length).toBeGreaterThan(0);
    expect(lists.every((url) => !url.searchParams.has('requestTypeCode'))).toBe(true);

    await user.click(screen.getByRole('checkbox', { name: t.status.WAITING }));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.getAll('displayStatus')).toEqual(['WAITING']),
    );
    expect(lists.at(-1)?.searchParams.has('requestTypeCode')).toBe(false);
  });
});

describe('W-02-11 0시 자동 배포 켜고 끄기 (사용자 결정 2026-12-10)', () => {
  const ta = t.autoRelease;
  const OFF = {
    plantId: 8401,
    autoEnabled: false,
    autoFrom: null,
    changedAt: null,
    changedByName: null,
    versionNo: 4,
    serverEnabled: true,
    overdueWaitingCount: 3,
  };
  const releaseWrites = (writes: Recorded[]) =>
    writes.filter(
      (write) => write.url.pathname === '/logistics/material-issue-release-settings/plants/8401',
    );

  it('밀린 대기 요청이 있으면 켤 때 두 가지 중 고른다 — 처음은 「지금 N건을 배포하고 내일부터」', async () => {
    const { user, writes } = setup({ releaseSetting: OFF });
    await user.click(await screen.findByRole('switch', { name: ta.switchLabel('합성 1공장') }));
    const dialog = within(await screen.findByRole('dialog', { name: ta.onTitle('합성 1공장') }));
    expect(dialog.getByRole('radio', { name: new RegExp(ta.startNow(3)) })).toBeChecked();
    expect(releaseWrites(writes)).toHaveLength(0);

    await user.click(dialog.getByRole('button', { name: ta.confirmOn }));
    await waitFor(() => expect(releaseWrites(writes)).toHaveLength(1));
    expect(releaseWrites(writes)[0]?.body).toEqual({ enabled: true, start: 'NOW', versionNo: 4 });
    expect(await screen.findByText(ta.toastReleased(3, 0))).toBeInTheDocument();
  });

  it('「내일 0시부터」를 고르면 TOMORROW, 밀린 요청이 없으면 고르지 않고 NOW', async () => {
    const first = setup({ releaseSetting: OFF });
    await first.user.click(
      await screen.findByRole('switch', { name: ta.switchLabel('합성 1공장') }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: ta.onTitle('합성 1공장') }));
    await first.user.click(dialog.getByRole('radio', { name: new RegExp(ta.startTomorrow) }));
    await first.user.click(dialog.getByRole('button', { name: ta.confirmOn }));
    await waitFor(() => expect(releaseWrites(first.writes)).toHaveLength(1));
    expect(releaseWrites(first.writes)[0]?.body).toMatchObject({ start: 'TOMORROW' });
  });

  it('밀린 요청이 없으면 고를 것 없이 NOW 로 켠다', async () => {
    const { user, writes } = setup({ releaseSetting: { ...OFF, overdueWaitingCount: 0 } });
    await user.click(await screen.findByRole('switch', { name: ta.switchLabel('합성 1공장') }));
    const dialog = within(await screen.findByRole('dialog', { name: ta.onTitle('합성 1공장') }));
    expect(dialog.queryByRole('radio')).not.toBeInTheDocument();
    expect(dialog.getByText(new RegExp(ta.noOverdue))).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: ta.confirmOn }));
    await waitFor(() => expect(releaseWrites(writes)).toHaveLength(1));
    expect(releaseWrites(writes)[0]?.body).toMatchObject({ enabled: true, start: 'NOW' });
  });

  it('켜져 있으면 끄기 확인 뒤 start 없이 보내고, 켜져 있는 동안 「배포」 줄은 없다', async () => {
    const ON = {
      ...OFF,
      autoEnabled: true,
      autoFrom: '2026-01-01',
      changedAt: '2026-01-01T01:00:00Z',
      changedByName: '관리자',
    };
    const { user, writes } = setup({
      route: '/production/material-issue-requests?id=1',
      releaseSetting: ON,
    });
    await panel();
    const toggle = await screen.findByRole('switch', { name: ta.switchLabel('합성 1공장') });
    expect(screen.queryByText(ta.rowOff)).not.toBeInTheDocument();
    await user.click(toggle);
    const dialog = within(await screen.findByRole('dialog', { name: ta.offTitle('합성 1공장') }));
    await user.click(dialog.getByRole('button', { name: ta.confirmOff }));
    await waitFor(() => expect(releaseWrites(writes)).toHaveLength(1));
    expect(releaseWrites(writes)[0]?.body).toEqual({ enabled: false, versionNo: 4 });
  });
});
