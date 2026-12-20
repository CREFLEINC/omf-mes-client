import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { receipt, receiptLineFixtures, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';
import { PuToastHost } from '../../patterns/pop-uniform';

const t = messages.materialInputScan;

beforeEach(() => {
  globalThis.localStorage.clear();
});

const ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const LIST_PATH = '/logistics/shopfloor-receipts';
const detailPath = (receiptId: number): string => `${LIST_PATH}/${String(receiptId)}`;
const CODE_VALUES_PATH = '/mdm/code-values';

interface RecordedRequest {
  method: string;
  url: URL;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

    return stub(request);
  };

  return { fetch, requests };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listRoute = (items: unknown[] = [receipt()]): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

const detailRoute = (receiptId: number, lines: unknown[], init: ResponseInit = {}): StubRoute => ({
  match: (request) => isGet(request, detailPath(receiptId)),
  respond: () =>
    jsonResponse(
      init.status === undefined
        ? { shopfloorReceipt: receipt({ shopfloorReceiptId: receiptId }), lines }
        : { errors: [{ scope: 'screen', code: 'SAMPLE_FAIL', message: '합성 실패' }] },
      init,
    ),
});

const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
});

const receiptRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname.startsWith(LIST_PATH));

const renderScreen = (routes: StubRoute[], route = ROUTE) => {
  const { fetch, requests } = createRecordingFetch([...routes, codeValuesRoute()]);
  const result = renderWithProviders(
    <>
      <PuToastHost />
      <MaterialInputScanScreen />
    </>,
    { fetch, route },
  );

  return { ...result, requests };
};

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const bodyRows = (): HTMLElement[] =>
  within(screen.getByRole('list', { name: t.scanned.materialsLabel })).getAllByRole('listitem');

const editor = (): HTMLElement =>
  within(screen.getByRole('list', { name: t.scanned.materialsLabel })).getByRole('button', {
    pressed: true,
  });

beforeEach(() => {
  setWorkerSession({
    worker: {
      workerId: 7001,
      workerNo: 'SAMPLE-W-0001',
      workerName: '합성 작업자',
      businessUnitId: 1,
      plantId: 1,
      statusCode: 'SAMPLE_ACTIVE',
      isActive: true,
    },
    assignedAt: '2026-10-23 09:00',
    isOtherPlant: false,
  });
});

afterEach(() => {
  setWorkerSession(null);
});

describe('MaterialInputScanScreen — 계획 대비 수령', () => {
  it('작업지시가 실린 주소면 전표 목록과 상세를 부른다', async () => {
    const { requests } = renderScreen([listRoute(), detailRoute(7001, receiptLineFixtures)]);

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(receiptLineFixtures.length);
    });

    const listRequest = requests.find((request) => request.url.pathname === LIST_PATH);
    expect(listRequest?.url.searchParams.get('workOrderId')).toBe(String(WORK_ORDER_ID));
    expect(requests.some((request) => request.url.pathname === detailPath(7001))).toBe(true);
  });

  it('덜 받음과 못 받음만 줄에 칩으로 보이고, 받음은 어디에도 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([listRoute(), detailRoute(7001, receiptLineFixtures)]);

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(3);
    });

    const rows = bodyRows();
    expect(within(rows[0] as HTMLElement).queryByText(t.receiptStatus.matched)).toBeNull();
    expect(within(rows[1] as HTMLElement).getByText(t.receiptStatus.short)).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText(t.receiptStatus.none)).toBeTruthy();

    await user.click(within(rows[0] as HTMLElement).getByRole('button'));
    expect(within(editor()).getByText(t.pairs.progressLabel)).toBeTruthy();
    expect(within(editor()).queryByText(t.receiptStatus.matched)).toBeNull();
    expect(within(editor()).queryByText(/출고|차이/)).toBeNull();
  });

  it('LOT 열에 응답이 준 LOT 번호를 낸다', async () => {
    renderScreen([listRoute(), detailRoute(7001, receiptLineFixtures)]);

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(3);
    });

    const rows = bodyRows();
    expect(within(rows[0] as HTMLElement).getByText('SAMPLE-LOT-0001')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('SAMPLE-LOT-0002')).toBeTruthy();
  });

  it('LOT 번호를 못 받은 줄에 내부 번호를 대신 찍지 않는다', async () => {
    const { lotNo: _lotNo, ...bare } = receiptLineFixtures[0] as { lotNo?: string };

    renderScreen([listRoute(), detailRoute(7001, [bare])]);

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(1);
    });

    const row = bodyRows()[0] as HTMLElement;
    expect(within(row).getByText(messages.common.reference.unknown)).toBeTruthy();
    expect(within(row).queryByText('7301')).toBeNull();
  });

  it('부족이나 미수령이 있어도 상시 안내 상자 없이 줄 칩으로만 말한다', async () => {
    renderScreen([listRoute(), detailRoute(7001, receiptLineFixtures)]);

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(3);
    });
    expect(screen.getAllByText(t.receiptStatus.short).length).toBeGreaterThan(0);
    expect(screen.queryByText(/투입할 수 있습니다/)).toBeNull();
  });

  it('전표가 여럿이면 상세를 각각 불러 줄을 모은다', async () => {
    renderScreen([
      listRoute([receipt(), receipt({ shopfloorReceiptId: 7002 })]),
      detailRoute(7001, [receiptLineFixtures[0]]),
      detailRoute(7002, [receiptLineFixtures[1]]),
    ]);

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(2);
    });
  });

  it('전표 상세가 하나라도 실패하면 남은 줄을 성공으로 그리지 않는다', async () => {
    renderScreen([
      listRoute([receipt(), receipt({ shopfloorReceiptId: 7002 })]),
      detailRoute(7001, [receiptLineFixtures[0]]),
      detailRoute(7002, [], { status: 500 }),
    ]);

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeTruthy();
    expect(screen.queryByRole('list', { name: t.scanned.materialsLabel })).toBeNull();
    expect(screen.queryByText(t.empty.receiptTitle)).toBeNull();
  });

  it('목록 조회가 실패하면 실패 배너를 낸다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, LIST_PATH),
        respond: () =>
          jsonResponse(
            { errors: [{ scope: 'screen', code: 'X', message: '합성 실패' }] },
            { status: 500 },
          ),
      },
    ]);

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeTruthy();
  });

  it('본문 없는 권한 없음은 재시도를 붙이지 않는다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, LIST_PATH),
        respond: () => new Response(null, { status: 403 }),
      },
    ]);

    expect(await screen.findByText(messages.httpError.title)).toBeTruthy();
    expect(screen.getByText(messages.httpError.forbidden)).toBeTruthy();
    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
  });

  it('계약 형태의 권한 없음은 권한 문구로 서고 재시도를 두지 않는다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, LIST_PATH),
        respond: () =>
          jsonResponse(
            { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '합성 거절' }] },
            { status: 403 },
          ),
      },
    ]);

    expect(await screen.findByText(messages.httpError.forbidden)).toBeTruthy();
    expect(screen.getByText(messages.httpError.title)).toBeTruthy();
    expect(screen.queryByText(messages.httpError.loadTitle)).toBeNull();
    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
  });

  it('수령 내역이 없으면 빈 상태를 낸다 — 실패와 다른 말을 한다', async () => {
    renderScreen([listRoute([])]);

    expect(await screen.findByText(t.empty.receiptTitle)).toBeTruthy();
    expect(screen.queryByText(messages.httpError.loadTitle)).toBeNull();
  });
});

describe('MaterialInputScanScreen — 작업지시가 없을 때', () => {
  it('조회를 부르지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], '/pop/material-input');

    expect(await screen.findByText(t.remaining.workOrderMissing)).toBeTruthy();
    expect(receiptRequests(requests)).toHaveLength(0);
    await flush();
    expect(screen.queryByText(messages.httpError.loadTitle)).toBeNull();

    expect(screen.getByText(t.empty.notQueriedTitle)).toBeTruthy();
    expect(screen.queryByText(t.empty.receiptTitle)).toBeNull();
    expect(screen.queryByText(t.loading.receipt)).toBeNull();
  });

  it('작업지시 표시를 세우지 않는다', async () => {
    renderScreen([listRoute()], '/pop/material-input');

    await screen.findByText(t.remaining.workOrderMissing);
    expect(screen.queryByText(/^W\/O /)).toBeNull();
  });

  it('있을 수 없는 값이 실려 있어도 조회하지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], '/pop/material-input?workOrderId=0');

    expect(await screen.findByText(t.remaining.workOrderMissing)).toBeTruthy();
    expect(receiptRequests(requests)).toHaveLength(0);
    await flush();
    expect(screen.queryByText(messages.httpError.loadTitle)).toBeNull();
  });
});

describe('MaterialInputScanScreen — 상세를 기다리는 동안', () => {
  it('목록만 도착한 찰나에 「없습니다」를 내지 않는다', async () => {
    let releaseDetail = (): void => undefined;
    const detailHeld = new Promise<void>((resolve) => {
      releaseDetail = resolve;
    });

    const requests: RecordedRequest[] = [];
    const fetch: StubFetch = async (request) => {
      requests.push({ method: request.method, url: new URL(request.url) });

      if (isGet(request, LIST_PATH)) {
        return jsonResponse({ items: [receipt()], page: { page: 1, size: 50, total: 1 } });
      }

      await detailHeld;

      return jsonResponse({ shopfloorReceipt: receipt(), lines: receiptLineFixtures });
    };

    renderWithProviders(
      <>
        <PuToastHost />
        <MaterialInputScanScreen />
      </>,
      { fetch, route: ROUTE },
    );

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === detailPath(7001))).toBe(true);
    });
    await flush();

    expect(screen.getByText(t.loading.receipt)).toBeTruthy();
    expect(screen.queryByText(t.empty.receiptTitle)).toBeNull();

    releaseDetail();

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(receiptLineFixtures.length);
    });
  });
});

describe('MaterialInputScanScreen — 품목 이름 풀이', () => {
  const itemRoute = (): StubRoute => ({
    match: (request) =>
      request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
    respond: (request) => {
      const itemId = Number(new URL(request.url).pathname.split('/').pop());

      return jsonResponse({
        item: { itemId, itemCode: `SAMPLE-ITEM-${String(itemId)}`, itemName: '합성 품목' },
        editability: {},
      });
    },
  });

  const lineWithoutItemCode = (() => {
    const { itemCode: _itemCode, ...bare } = receiptLineFixtures[0] as { itemCode?: string };

    return bare;
  })();

  it('수령 줄에 품목 코드가 없으면 번호 대신 조회한 품목 코드를 「이름 (코드)」로 보인다', async () => {
    renderScreen([listRoute(), detailRoute(7001, [lineWithoutItemCode]), itemRoute()]);

    expect(await screen.findByText('예시 자재 A (SAMPLE-ITEM-7201)')).toBeTruthy();
  });

  it('수령 줄이 실은 품목 코드를 그대로 보인다', async () => {
    renderScreen([listRoute(), detailRoute(7001, receiptLineFixtures), itemRoute()]);

    expect(await screen.findByText('예시 자재 B (SAMPLE-MAT-B)')).toBeTruthy();
  });

  it('품목 조회가 실패해도 번호를 그대로 보이고 표는 선다', async () => {
    renderScreen([
      listRoute(),
      detailRoute(7001, [lineWithoutItemCode, receiptLineFixtures[1]]),
      {
        match: (request) =>
          request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
        respond: () => new Response(null, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('예시 자재 A (7201)')).toBeTruthy();
    expect(screen.getByText(t.receiptStatus.short)).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 긴급 표식', () => {
  const workOrderRoute = (workOrderTypeCode: string): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode,
      }),
  });

  const header = (): HTMLElement => screen.getByRole('group', { name: t.band.title });

  it('긴급 작업지시면 머리줄에 긴급을 세운다', async () => {
    renderScreen([listRoute([]), workOrderRoute('EMERGENCY')]);

    expect(
      await within(header()).findByText(messages.popChrome.header.emergency),
    ).toBeInTheDocument();
  });

  it('긴급이 아니면 세우지 않는다', async () => {
    const { requests } = renderScreen([listRoute([]), workOrderRoute('NORMAL')]);

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname.startsWith('/production/'))).toBe(
        true,
      );
    });
    await flush();

    expect(
      within(header()).queryByText(messages.popChrome.header.emergency),
    ).not.toBeInTheDocument();
  });
});

describe('MaterialInputScanScreen — 금형 스캔 필요', () => {
  const workOrderRoute = (previousMoldId: number | null): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        plannedMoldId: 7,
        previousMoldId,
      }),
  });

  const header = (): HTMLElement => screen.getByRole('group', { name: t.band.title });

  it('앞 작업 금형이 계획 금형과 다르면 금형 스캔을 요구한다', async () => {
    renderScreen([listRoute([]), workOrderRoute(8)]);

    expect(
      await within(header()).findByText(messages.popChrome.header.moldMissing),
    ).toBeInTheDocument();
  });

  it('앞 작업 금형이 계획 금형 그대로면 금형 스캔을 요구하지 않는다', async () => {
    renderScreen([listRoute([]), workOrderRoute(7)]);

    expect(await within(header()).findByText('SAMPLE-WO-0001', { exact: false })).toBeTruthy();
    await flush();

    expect(
      within(header()).queryByText(messages.popChrome.header.moldMissing),
    ).not.toBeInTheDocument();
  });
});
