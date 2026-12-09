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
import { replenishLink } from './shortage-view';
import type {
  MaterialIssueRequestDetailView,
  MaterialIssueRequestView,
  PlannedStockResponse,
} from './api-types';

const t = messages.materialIssueStatus;

/** 공장 · 창고 · 요청 · 품목은 모두 합성 값이다. */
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
  }),
  /* 「부족 N」 = 저장 부족 15 + 동적 부족 5(서버 S8e). */
  request(3, { shortageQtyTotal: 15, dynamicShortageQtyTotal: 5 }),
  request(4, {
    displayStatus: 'DONE',
    closeReasonCode: 'WO_CANCELLED',
    issueCompletedDate: '2026-11-21',
  }),
  request(5, { releaseErrorText: '출발 생산 창고가 비활성입니다.' }),
];

/*
 * 피처 021 — 생산 창고 W/O 출고 지시서(LOT 통째) 요청. 시안 ④ 의 예: 커버 플레이트 요청 150 · 추천 A 100 · B 100,
 * 실리콘 패드 요청 60 · 추천 40 · 40. 21 = 출고 전, 22 = 피킹 없이 완료, 23 = 집어서 완료(추천 외 C 포함).
 */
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
        lots: [
          { lotNo: 'SYN-ML-A', locationCode: 'L1-03', qty: 100, recommended: true, issued: false },
          { lotNo: 'SYN-ML-B', locationCode: 'L2-01', qty: 100, recommended: true, issued: false },
        ],
      }),
      wholeLotLine(21, 2, {
        plannedIssueQty: 80,
        excessQty: 20,
        lots: [
          { lotNo: 'SYN-SP-1', locationCode: 'L1-07', qty: 40, recommended: true, issued: false },
          { lotNo: 'SYN-SP-2', locationCode: 'L1-07', qty: 40, recommended: true, issued: false },
        ],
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
  /* 24 = 집는 중(집었지만 출고 전) — A 와 추천 외 C 를 집음. */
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
      },
    ],
  };

const SHORTAGE: PlannedStockResponse = {
  items: [
    {
      sourceWarehouseId: 7001,
      sourceWarehouseName: '합성 생산창고 A',
      itemId: 601,
      itemCode: 'SYN-IT-1',
      itemName: '합성 커넥터',
      availableQty: 80,
      plannedQty: 100,
      freeQty: 0,
      shortageQty: 20,
      requests: [
        {
          materialIssueRequestId: 3,
          issueRequestNo: 'SYN-MIR-03',
          workOrderId: 103,
          workOrderNo: 'SYN-WO-3',
          issueWorkDate: '2026-11-20',
          plannedQty: 100,
          shortageQty: 20,
        },
      ],
    },
  ],
  unsourced: [
    {
      unsourcedShortageId: 71,
      workOrderId: 201,
      workOrderNo: 'SYN-WO-21',
      itemId: 602,
      itemCode: 'SYN-IT-2',
      itemName: '합성 도료',
      shortageQty: 20,
      uomCode: 'KG',
    },
    {
      unsourcedShortageId: 72,
      workOrderId: 202,
      workOrderNo: 'SYN-WO-22',
      itemId: 603,
      itemCode: 'SYN-IT-3',
      itemName: '합성 패드',
      shortageQty: 50,
      uomCode: 'EA',
      resolvedRequestNo: 'SYN-MIR-15',
    },
  ],
};

interface Recorded {
  method: string;
  url: URL;
  body: unknown;
}

interface SetupOptions {
  /** 만들기 권한(W-02-10) — 주지 않으면 있다. */
  canCreate?: boolean;
  route?: string;
  /** PUT 응답을 바꾼다 — 받은 본문을 보고 정한다. */
  respondPut?: (body: Record<string, unknown>) => Response | undefined;
  /** 이력 조회 응답 상태(기본 200). */
  historyStatus?: number;
  /** 이력 조회 실패의 본문(기본 `{ message: '' }`). 계약 오류 봉투를 그대로 싣는다. */
  historyErrorBody?: unknown;
  /** 저장(PUT) 뒤 상세 조회가 돌려줄 상태 — 서버처럼 저장 결과가 남는다. */
  detailAfterPut?: MaterialIssueRequestDetailView;
  /** 공장 목록에 더할 공장(기본은 합성 1공장 하나). */
  extraPlants?: (typeof PLANT)[];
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
      match: (request) => isGet(request, '/logistics/material-issue-requests/planned-stock'),
      respond: () => jsonResponse(SHORTAGE),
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
                  /* UTC 로 와도 공장 현지 시각(UTC+7)으로 보인다 — 11-03 00:00(G2 3). */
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
    /* 새 규칙 요청의 출발 창고 후보 — W/O 라인 부서의 생산 창고(창고 A 만, G2 13). */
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
        if (request.method === 'PUT') putDone = true;
        const custom = request.method === 'PUT' ? options.respondPut?.(body) : undefined;
        if (custom !== undefined) return custom;
        const id = Number(pathOf(request).split('/').at(-1)?.split(':')[0]);
        return jsonResponse(detailOf(id));
      },
    },
  ];

  renderWithProviders(<MaterialIssueStatusScreen canCreate={options.canCreate ?? true} />, {
    fetch: createStubFetch(routes),
    route: options.route ?? '/production/material-issue-requests',
  });
  return { user: userEvent.setup(), writes, lists };
};

const listTable = async () => within(await screen.findByRole('table', { name: t.views.list }));
const rowOf = async (requestNo: string) => {
  const found = (await listTable()).getByRole('button', { name: requestNo }).closest('tr');
  if (found === null) throw new Error(`${requestNo} 줄이 없다`);
  return within(found);
};
/* 상세는 오른쪽 칸(덮는 창이던 것을 두 탭을 합치며 좌우 짜임으로 · 사용자 결정 2026-12-09). */
const panel = async () => within(await screen.findByRole('region', { name: t.detail.label }));
/** 이력은 상세 아래 [이력 N] 탭에 있다(시안 C · 2026-12-09). */
const openHistory = async (user: ReturnType<typeof setup>['user']) => {
  const detail = await panel();
  await user.click(await detail.findByRole('tab', { name: /^이력/u }));
  return detail;
};

describe('W-02-11 출고 요청 현황 — 목록', () => {
  it('US1-5 요청마다 상태(맨 앞) · 출고 예정일 · 출발 생산 창고를 보이고, W/O · 생산일 · 입고지는 상세에서 본다', async () => {
    const { user } = setup();

    const row = await rowOf('SYN-MIR-01');
    /* W/O 열은 뺐다(사용자 지시 2026-12-09) — 상세 격자 표에 있다. */
    expect(row.queryByText('SYN-WO-1')).toBeNull();
    expect(row.getAllByRole('cell')[0]).toHaveTextContent('대기');
    expect(row.getByText('11-20(금)')).toBeInTheDocument();
    expect(row.getByText('합성 생산창고 A')).toBeInTheDocument();
    expect(row.getByText('대기')).toBeInTheDocument();
    /* 오른쪽에 상세가 서며 목록 열을 줄였다(사용자 결정 2026-12-09) — 생산일 · 입고지는 상세로. */
    expect(row.queryByText('11-23(월)')).toBeNull();
    expect(row.queryByText('합성 조립 현장')).toBeNull();
    await user.click(row.getByRole('button', { name: 'SYN-MIR-01' }));
    const detail = await panel();
    /* 요청 정보는 이름표 | 값 격자 표(입고 관리 상세와 같은 표 · 사용자 지시 2026-12-09). */
    expect(await detail.findByText('11-23(월)')).toBeInTheDocument();
    expect(detail.getByText('SYN-WO-1')).toBeInTheDocument();
    expect(detail.getByText(t.columns.productionDate)).toBeInTheDocument();
    expect(detail.getByText(t.columns.issueCompletedDate)).toBeInTheDocument();
    expect(detail.getByText(t.detail.planLabel)).toBeInTheDocument();
    expect((await rowOf('SYN-MIR-02')).getByText('진행')).toBeInTheDocument();
    expect((await rowOf('SYN-MIR-04')).getByText('완료, W/O 취소')).toBeInTheDocument();
    expect((await rowOf('SYN-MIR-05')).getByText(t.releaseFailed)).toBeInTheDocument();
  });

  it('FR-023 목록 칸은 「출고 예정일」(옛 출고 작업일) · 「출고 완료일」 — 완료일이 없으면 빈칸', async () => {
    setup();

    const table = await listTable();
    /* 두 날짜 제목에는 정렬 표시(FR-023a)가 붙어 있어 앞글자로 찾는다. */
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
    /* 조회가 바뀌면 표를 다시 그린다 — 매번 새로 찾는다. */
    const header = async () =>
      (await listTable()).getByRole('columnheader', {
        name: new RegExp(t.columns.issueCompletedDate),
      });
    const sortButton = async (name: string) => (await listTable()).getByRole('button', { name });

    expect(await header()).toHaveAttribute('aria-sort', 'none');
    expect(lists.at(-1)?.searchParams.has('sort')).toBe(false);

    await user.click(await sortButton(t.sort.issueCompletedDate.toDesc));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueCompletedDate,desc'),
    );
    await waitFor(async () => expect(await header()).toHaveAttribute('aria-sort', 'descending'));

    await user.click(await sortButton(t.sort.issueCompletedDate.toAsc));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueCompletedDate,asc'),
    );
    await waitFor(async () => expect(await header()).toHaveAttribute('aria-sort', 'ascending'));

    await user.click(await sortButton(t.sort.issueCompletedDate.toNone));
    await waitFor(() => expect(lists.at(-1)?.searchParams.has('sort')).toBe(false));
    await waitFor(async () => expect(await header()).toHaveAttribute('aria-sort', 'none'));
    /* 정렬하는 열은 출고 예정일 · 출고 완료일 둘뿐이다. */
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

    await user.click(await sortButton(t.sort.issueWorkDate.toDesc));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueWorkDate,desc'));
    await waitFor(async () =>
      expect(await header(t.columns.issueWorkDate)).toHaveAttribute('aria-sort', 'descending'),
    );
    expect(await header(t.columns.issueCompletedDate)).toHaveAttribute('aria-sort', 'none');

    await user.click(await sortButton(t.sort.issueWorkDate.toAsc));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('sort')).toBe('issueWorkDate,asc'));
    await user.click(await sortButton(t.sort.issueWorkDate.toNone));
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

    /* 키보드로도 — 단추라 Enter 로 바뀐다. */
    (await listTable()).getByRole('button', { name: t.sort.issueCompletedDate.toNone }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lists.at(-1)?.searchParams.has('sort')).toBe(false));
    expect(lists.at(-1)?.searchParams.get('page')).toBe('1');
  });

  it('US6-2 부족이 있는 요청에 「부족 N」을 보이고, 조건이 계약 조건으로 나간다', async () => {
    const { user, lists } = setup();

    expect((await rowOf('SYN-MIR-03')).getByText(t.shortageChip('20'))).toBeInTheDocument();

    /* 확인칸은 「조건 더보기」에 접혀 있다(C-6). */
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('checkbox', { name: t.filters.hasShortage }));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('hasShortage')).toBe('true'));
    expect(lists.at(-1)?.searchParams.get('plantId')).toBe('8401');

    await user.click(screen.getByRole('checkbox', { name: t.status.WAITING }));
    await waitFor(() =>
      expect(lists.at(-1)?.searchParams.getAll('displayStatus')).toEqual(['WAITING']),
    );
  });

  it('US6-1 계획별 묶음 보기는 생산계획마다 머리줄과 요청 수를 보인다', async () => {
    const { user } = setup();
    await listTable();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('switch', { name: t.filters.groupByPlan }));

    const table = await listTable();
    expect(await table.findByText(t.planGroup.title('SYN-PP-01'))).toBeInTheDocument();
    expect(table.getByText(t.planGroup.meta(4, 1))).toBeInTheDocument();
    expect(table.getByText(t.planGroup.title('SYN-PP-02'))).toBeInTheDocument();
  });
});

describe('W-02-11 출고 요청 현황 — 상세', () => {
  it('대기 요청의 출고 작업일 라벨 옆 ⓘ 는 그날 배포된다는 것을 알린다', async () => {
    setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    expect(await detail.findByRole('button', { name: t.detail.hints.WAITING })).toBeInTheDocument();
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
    /* 고른 날(11-20)이 «앞날»이어야 예약 안내가 선다 — 오늘이 11-20 이상이면 「바로 배포」로 바뀌므로 시계를 그 전날에 둔다. */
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

  it('409 VERSION_CONFLICT 면 「다른 사람이 먼저 이 요청을 바꿨습니다」와 다시 불러오기', async () => {
    const { user } = setup({
      route: '/production/material-issue-requests?id=1',
      respondPut: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'VERSION_CONFLICT', message: '버전이 맞지 않습니다' },
          { status: 409 },
        ),
    });
    const detail = await panel();
    const field = await detail.findByRole('textbox', { name: t.detail.lines.qtyLabel('SYN-IT-1') });
    await user.clear(field);
    await user.type(field, '90');
    await user.click(detail.getByRole('button', { name: t.detail.save }));

    expect(await detail.findByText(t.errors.versionConflict)).toBeInTheDocument();
    expect(detail.getByRole('button', { name: t.errors.reload })).toBeInTheDocument();
  });

  it('이력은 [이력 N] 탭의 일시 · 작업자 · 구분 · 내용 표, 사람이 없는 사건은 「자동 배포」', async () => {
    const { user } = setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await openHistory(user);

    const table = within(await detail.findByRole('table', { name: t.detail.history }));
    expect(detail.getByRole('tab', { name: t.detail.historyTab('3') })).toBeInTheDocument();
    const changed = within(table.getByText(t.detail.eventKinds.ISSUE_DATE_CHANGED).closest('tr')!);
    expect(changed.getByText('11-19(목) → 11-20(금)')).toBeInTheDocument();
    expect(table.getAllByText(t.detail.systemActor).length).toBeGreaterThan(0);
    expect(table.getByText(t.detail.eventKinds.CREATED)).toBeInTheDocument();
    /* FR-018 — 예정분을 가져간 사건은 요청 사유를 이름으로 보인다. */
    expect(await table.findByText(t.detail.overrideDetail('합성 긴급 대응'))).toBeInTheDocument();
  });

  it('배포 실패 요청은 상세 위에 원인을 보인다', async () => {
    setup({ route: '/production/material-issue-requests?id=5' });
    const detail = await panel();

    expect(
      await detail.findByText(t.detail.releaseFailed('출발 생산 창고가 비활성입니다.')),
    ).toBeInTheDocument();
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

  it('US4-1 품목 줄에 요청 · 출고 예정 · 초과와 「LOT 통째」, 초과 안내 한 줄', async () => {
    setup({ route: '/production/material-issue-requests?id=21' });
    const detail = await panel();

    expect(await screen.findByText(t.detail.wholeLot.chip)).toBeInTheDocument();
    const table = within(detail.getByRole('table', { name: t.detail.lines.label }));
    expect(
      table.getByRole('columnheader', { name: t.detail.wholeLot.planned }),
    ).toBeInTheDocument();
    expect(table.getByRole('columnheader', { name: t.detail.wholeLot.excess })).toBeInTheDocument();
    expect(
      table.queryByRole('columnheader', { name: t.detail.lines.outstanding }),
    ).not.toBeInTheDocument();
    const cover = lineRow(detail, 'SYN-RM-1020');
    expect(cover.getByText('200')).toBeInTheDocument();
    expect(cover.getByText('50')).toBeInTheDocument();
    expect(detail.getByText(t.detail.wholeLot.excessPlanned('70 EA'))).toBeInTheDocument();
    /* 출고 전 LOT 은 「추천」. */
    expect(lotRow(detail, 'SYN-ML-B').getByText(t.detail.wholeLot.recommended)).toBeInTheDocument();
    expect(lotRow(detail, 'SYN-ML-B').getByText('L2-01')).toBeInTheDocument();
  });

  it('US4-2 추천 외 LOT 으로 나간 품목은 그 LOT 에 「추천 LOT 외」, 열 제목은 「출고」', async () => {
    setup({ route: '/production/material-issue-requests?id=23' });
    const detail = await panel();

    const table = within(await detail.findByRole('table', { name: t.detail.lines.label }));
    expect(table.getByRole('columnheader', { name: t.detail.wholeLot.issued })).toBeInTheDocument();
    expect(
      table.queryByRole('columnheader', { name: t.detail.wholeLot.planned }),
    ).not.toBeInTheDocument();
    expect(lotRow(detail, 'SYN-ML-C').getByText(t.detail.wholeLot.outside)).toBeInTheDocument();
    expect(lotRow(detail, 'SYN-ML-C').getByText(t.detail.wholeLot.issuedChip)).toBeInTheDocument();
    expect(
      lotRow(detail, 'SYN-ML-A').queryByText(t.detail.wholeLot.outside),
    ).not.toBeInTheDocument();
    expect(detail.getByText(t.detail.wholeLot.completionTitle.PICKED)).toBeInTheDocument();
    expect(detail.getByText(t.detail.wholeLot.excessIssued('30 EA'))).toBeInTheDocument();
  });

  it('US4-3 피킹 없이 나간 요청은 「피킹 없이 완료」 · 확인 완료 · 작업자(기기) · 시각 · 출고 번호', async () => {
    setup({ route: '/production/material-issue-requests?id=22' });
    const detail = await panel();

    const band =
      (await detail.findByText(t.detail.wholeLot.completionTitle.UNPICKED)).closest('[role]') ??
      document.body;
    expect(band).toHaveTextContent(t.detail.wholeLot.completionAction.UNPICKED);
    expect(band).toHaveTextContent(
      t.detail.wholeLot.completionWorker('합성 작업자 2041', 'PDA-07'),
    );
    /* 공장 현지 시각(UTC+7) — 00:48Z 는 07:48. */
    expect(band).toHaveTextContent('07:48');
    expect(band).toHaveTextContent('SYN-GI-0112');
    expect(lotRow(detail, 'SYN-ML-A').getByText(t.detail.wholeLot.issuedChip)).toBeInTheDocument();
  });

  it('T-6 집었지만 출고 전인 LOT 은 「집음」(추천 외면 「추천 LOT 외」와 함께) — 「추천」이 아니다', async () => {
    setup({ route: '/production/material-issue-requests?id=24' });
    const detail = await panel();

    await detail.findByRole('table', { name: t.detail.lines.label });
    expect(lotRow(detail, 'SYN-ML-A').getByText(t.detail.wholeLot.pickedChip)).toBeInTheDocument();
    expect(
      lotRow(detail, 'SYN-ML-A').queryByText(t.detail.wholeLot.recommended),
    ).not.toBeInTheDocument();
    expect(lotRow(detail, 'SYN-ML-C').getByText(t.detail.wholeLot.pickedChip)).toBeInTheDocument();
    expect(lotRow(detail, 'SYN-ML-C').getByText(t.detail.wholeLot.outside)).toBeInTheDocument();
  });

  it('T-7 피킹이 시작된 통째 요청 — 수량을 고칠 수 없다는 안내, 수량 칸은 읽기 전용 · 저장 없음', async () => {
    setup({ route: '/production/material-issue-requests?id=24' });
    const detail = await panel();

    expect(await detail.findByText(t.detail.wholeLot.locked)).toBeInTheDocument();
    expect(detail.queryByText(t.detail.locked)).not.toBeInTheDocument();
    expect(
      detail.queryByRole('textbox', { name: t.detail.lines.qtyLabel('SYN-RM-1020') }),
    ).not.toBeInTheDocument();
    expect(detail.queryByRole('button', { name: t.detail.save })).not.toBeInTheDocument();
  });

  it('T-7 연 사이 LOT 이 집혀 저장이 409 STATE_LOCKED 면 집기 취소 안내', async () => {
    const { user } = setup({
      route: '/production/material-issue-requests?id=21',
      respondPut: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'STATE_LOCKED', message: '집은 양이 있습니다' },
          { status: 409 },
        ),
    });
    const detail = await panel();

    const field = await detail.findByRole('textbox', {
      name: t.detail.lines.qtyLabel('SYN-RM-1020'),
    });
    await user.clear(field);
    await user.type(field, '160');
    await user.click(detail.getByRole('button', { name: t.detail.save }));

    expect(await detail.findByText(t.detail.wholeLot.saveLocked)).toBeInTheDocument();
  });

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

  it('T-7 지금 규칙의 진행 중 요청은 지금처럼 취소 단추가 없다(회귀)', async () => {
    setup({ route: '/production/material-issue-requests?id=2' });
    const detail = await panel();

    expect(await detail.findByText(t.detail.locked)).toBeInTheDocument();
    expect(detail.queryByRole('button', { name: t.detail.cancel })).not.toBeInTheDocument();
  });

  it('wholeLot 이 아닌 요청은 지금 표 그대로 — 출고 · 미출고 열, LOT 행 · 칩 · 완료 기록 없음', async () => {
    setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    const table = within(await detail.findByRole('table', { name: t.detail.lines.label }));
    expect(table.getByRole('columnheader', { name: t.detail.lines.issued })).toBeInTheDocument();
    expect(
      table.getByRole('columnheader', { name: t.detail.lines.outstanding }),
    ).toBeInTheDocument();
    expect(
      table.queryByRole('columnheader', { name: t.detail.wholeLot.excess }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(t.detail.wholeLot.chip)).not.toBeInTheDocument();
    expect(table.getAllByRole('row')).toHaveLength(2);
  });
});

describe('W-02-11 출고 요청 현황 — 부족', () => {
  it('US2-9 · US2-12 「재고 있는 생산 창고 없음」 묶음은 W/O 단위로 보이고, 보충한 행은 「보충 요청됨」', async () => {
    setup({ route: '/production/material-issue-requests?view=shortage' });

    const table = within(await screen.findByRole('table', { name: t.shortage.tableLabel }));
    expect(table.getByText(t.shortage.unsourcedTitle)).toBeInTheDocument();
    expect(table.getByText(t.shortage.unsourcedCount(2))).toBeInTheDocument();
    /* 묶음의 뜻은 제목 옆 ⓘ 의 설명으로 읽힌다(관리웹 정리 시안 A). */
    expect(table.getByRole('button', { name: t.shortage.unsourcedNote })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.shortage.intro })).toBeInTheDocument();
    expect(table.getByText(t.shortage.replenished('SYN-MIR-15'))).toBeInTheDocument();
    expect(
      table.getByRole('link', { name: t.shortage.replenishLabel('SYN-WO-21 SYN-IT-2') }),
    ).toHaveAttribute(
      'href',
      replenishLink(
        {
          workOrderId: 201,
          workOrderNo: 'SYN-WO-21',
          itemId: 602,
          qty: 20,
          unsourcedShortageId: 71,
        },
        '8401',
      ),
    );
  });

  it('US4-6 생산 창고별 부족의 요청 배분 줄마다 「보충 요청 →」이 같은 탭 오른쪽에 작성 양식을 채워 연다', async () => {
    setup({ route: '/production/material-issue-requests?view=shortage' });

    const table = within(await screen.findByRole('table', { name: t.shortage.tableLabel }));
    const link = table.getByRole('link', {
      name: t.shortage.replenishLabel('SYN-MIR-03 SYN-IT-1'),
    });
    const href = new URL(link.getAttribute('href') ?? '', 'http://x');
    expect(href.pathname).toBe('/production/material-issue-requests');
    expect(Object.fromEntries(href.searchParams)).toEqual({
      view: 'shortage',
      plant: '8401',
      new: '1',
      wo: '103',
      woNo: 'SYN-WO-3',
      item: '601',
      qty: '20',
      reason: 'SHORTAGE_SUPPLEMENT',
      src: '7001',
    });
    expect(screen.getByRole('button', { name: t.views.shortageCount(3) })).toBeInTheDocument();
  });
});

describe('W-02-11 출고 요청 현황 — G2 확인', () => {
  it('US6-1 처음 열 때도 조회 중인 공장을 공장 칸에 보인다', async () => {
    const { user } = setup();
    await listTable();

    /* 공장 칸은 「조건 더보기」에 접혀 있다(C-6). 펼치면 조회 중인 공장이 보인다. */
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(screen.getByLabelText(t.filters.plant)).toBeVisible();
    expect(screen.getByLabelText(t.filters.plant)).toHaveTextContent('합성 1공장');
  });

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
    /* 보이는 칸(W/O)은 칩으로 겹쳐 적지 않는다. */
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
    /* 코드 순으로 앞서는 공장 — 주소에 공장이 빠지면 화면이 이 공장으로 넘어간다. */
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

  it('US2-6 이력 시각은 공장 현지 시각이다(UTC 로 와도)', async () => {
    const { user } = setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await openHistory(user);

    expect(await detail.findByText('11-03 00:00')).toBeInTheDocument();
  });

  it('이력 조회가 403 이면 「이력이 없습니다」가 아니라 권한 안내를 보인다', async () => {
    const { user } = setup({
      route: '/production/material-issue-requests?id=1',
      historyStatus: 403,
    });
    const detail = await openHistory(user);

    expect(await detail.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(detail.queryByText(t.detail.noHistory)).not.toBeInTheDocument();
  });

  /* omf-all-around#242 — 실제 서버는 403 을 오류 봉투에 담아 보내 정규화가 validation 으로 접는다. */
  it('오류 봉투에 담긴 403 도 이력 자리에 권한 안내를 보인다', async () => {
    const { user } = setup({
      route: '/production/material-issue-requests?id=1',
      historyStatus: 403,
      historyErrorBody: {
        errors: [
          { scope: 'screen', code: 'PERMISSION_DENIED', message: '이 기능을 쓸 권한이 없습니다.' },
        ],
      },
    });
    const detail = await openHistory(user);

    expect(await detail.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(detail.queryByText(t.detail.historyFailed)).not.toBeInTheDocument();
  });

  it('없는 요청(404)을 열면 상세에 맞는 안내를 보인다', async () => {
    setup({ route: '/production/material-issue-requests?id=404' });
    const detail = await panel();

    expect(await detail.findByText(t.detail.notFound)).toBeInTheDocument();
  });

  it('US2-6 새 규칙 요청의 출발 생산 창고 후보는 W/O 라인 부서의 생산 창고뿐이다', async () => {
    const { user } = setup({ route: '/production/material-issue-requests?id=1' });
    const detail = await panel();

    await user.click(await detail.findByLabelText(t.detail.sourceWarehouse));
    expect(
      await screen.findByRole('option', { name: 'SYN-PW-A 합성 생산창고 A' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: 'SYN-PW-B 합성 생산창고 B' }),
    ).not.toBeInTheDocument();
  });

  it('US4-7 부족 보기에 예정분을 가져간 이력 한 줄을 보인다', async () => {
    setup({ route: '/production/material-issue-requests?view=shortage' });

    const table = within(await screen.findByRole('table', { name: t.shortage.tableLabel }));
    expect(
      await table.findByText(
        t.shortage.overrideNote(
          '11-03 09:15',
          '합성 관리자',
          'SYN-MIR-03',
          t.detail.events.PLANNED_OVERRIDE('합성 긴급 대응'),
        ),
      ),
    ).toBeInTheDocument();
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

  it('US5-10 서버 400 RANGE(기출고 미만)는 알아듣는 안내로 보인다', async () => {
    const { user } = setup({
      route: '/production/material-issue-requests?id=1',
      respondPut: () =>
        jsonResponse(
          { errors: [{ scope: 'field', field: 'lines', code: 'RANGE', message: 'range' }] },
          { status: 400 },
        ),
    });
    const detail = await editQty(user, 1, '90');

    expect(await detail.findByText(t.errors.belowIssued)).toBeInTheDocument();
  });

  it('US2-6 서버 400 sourceWarehouseId INVALID 는 라인 부서 생산 창고만 고를 수 있다고 안내한다', async () => {
    const { user } = setup({
      route: '/production/material-issue-requests?id=1',
      respondPut: () =>
        jsonResponse(
          {
            errors: [
              { scope: 'field', field: 'sourceWarehouseId', code: 'INVALID', message: 'invalid' },
            ],
          },
          { status: 400 },
        ),
    });
    const detail = await editQty(user, 1, '90');

    expect(await detail.findByText(t.errors.sourceWarehouseInvalid)).toBeInTheDocument();
  });

  it('US5-9 진행 있음 요청이 미출고 0 이 되면 응답대로 바로 완료로 바뀐다', async () => {
    const before = detailOf(2);
    const done = {
      ...before,
      materialIssueRequest: {
        ...before.materialIssueRequest,
        displayStatus: 'DONE' as const,
        statusCode: 'POSTED',
      },
      lines: before.lines.map((line) => ({ ...line, requestedQty: 40, outstandingQty: 0 })),
    };
    const { user } = setup({
      route: '/production/material-issue-requests?id=2',
      respondPut: () => jsonResponse(done),
      detailAfterPut: done,
    });
    const detail = await editQty(user, 2, '40');

    /* 완료 안내 문구는 없앴다(12-09) — 상태 칩이 「완료」로 바뀌고 안내 띠는 없다. */
    expect(await detail.findByText(t.status.DONE)).toBeInTheDocument();
    expect(detail.queryByText('출고를 마친 요청입니다. 고칠 수 없습니다.')).not.toBeInTheDocument();
  });
});

/* 004 생산 창고 보충(omf-all-around#230) — W-02-11 은 W/O 요청만 본다. 보충 요청이 안 보이는 것은 서버 기본값(R2-1)이 맡는다. */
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

/** 「추가 출고 요청」 · 「출고 요청 현황」 두 탭을 한 탭 「출고 요청」으로 합쳤다(사용자 결정 2026-12-09). */
describe('출고 요청 탭 — 오른쪽 칸 작성 양식', () => {
  const form = messages.materialIssueRequest.form;

  it('목록 제목 줄 「+ 출고 요청」이 오른쪽 칸에 작성 양식을 열고, [닫기]가 고르라는 빈 칸으로 되돌린다', async () => {
    const { user } = setup();

    expect(await screen.findByText(t.noSelection.title)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.add }));

    const pane = within(await screen.findByRole('region', { name: form.title }));
    expect(pane.getByRole('heading', { name: form.title })).toBeInTheDocument();
    expect(
      pane.getByLabelText(messages.materialIssueRequest.formFields.workOrder),
    ).toBeInTheDocument();

    await user.click(pane.getByRole('button', { name: form.close }));
    expect(await screen.findByText(t.noSelection.title)).toBeInTheDocument();
  });

  it('요청을 고르면 열려 있던 작성 양식을 닫고 그 상세를 보인다', async () => {
    const { user } = setup({ route: '/production/material-issue-requests?new=1' });

    await screen.findByRole('region', { name: form.title });
    await user.click((await listTable()).getByRole('button', { name: 'SYN-MIR-01' }));

    expect(await panel()).toBeDefined();
    expect(screen.queryByRole('region', { name: form.title })).toBeNull();
  });

  it('「부족」 보기에서는 아무것도 열지 않았으면 「보충 요청」을 누르라고 알린다', async () => {
    setup({ route: '/production/material-issue-requests?view=shortage' });

    await screen.findByRole('table', { name: t.shortage.tableLabel });
    expect(screen.getByText(t.noSelection.shortageTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.add })).toBeNull();
  });
});

describe('출고 요청 탭 — 만들기 권한(W-02-10)이 없으면', () => {
  it('「+ 출고 요청」과 「보충 요청」을 두지 않는다 — 목록 · 부족은 그대로 본다', async () => {
    setup({ canCreate: false, route: '/production/material-issue-requests?view=shortage&new=1' });

    await screen.findByRole('table', { name: t.shortage.tableLabel });
    expect(screen.queryByRole('link', { name: /보충 요청|Yêu cầu bổ sung/ })).toBeNull();
    expect(
      screen.queryByRole('region', { name: messages.materialIssueRequest.form.title }),
    ).toBeNull();
  });
});
