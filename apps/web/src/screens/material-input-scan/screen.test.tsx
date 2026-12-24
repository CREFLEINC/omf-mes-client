import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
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
import { waitingPart } from './test-helpers';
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

const bodyRows = (): HTMLElement[] => within(waitingPart()).getAllByRole('row').slice(1);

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
