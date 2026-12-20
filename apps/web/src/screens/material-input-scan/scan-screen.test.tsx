import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setWorkerSession } from '../../patterns/worker-session';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  PopIdentityProvider,
  UNKNOWN_POP_IDENTITY,
  type PopIdentity,
} from '../../patterns/pop-identity';
import { expandItemGroups } from '../../test/item-groups';
import { lot, mold, receipt, receiptLineFixtures, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';
import { PuToastHost } from '../../patterns/pop-uniform';
import { popGateDeniedText, popGateUnidentifiedText } from '../../patterns/pop-process-gate';

const DENIED_TEXT = popGateDeniedText({ processName: null }, 'canInputMaterial');

const t = messages.materialInputScan;

beforeEach(() => {
  globalThis.localStorage.clear();
});
const UNIDENTIFIED_TEXT = popGateUnidentifiedText(t.confirm.reasons.unidentified, null);

const scannedList = (): HTMLElement => screen.getByRole('list', { name: t.scanned.materialsLabel });

const scannedHas = (lotNo: string): boolean => {
  const list = screen.queryByRole('list', { name: t.scanned.materialsLabel });
  if (list === null) return false;

  expandItemGroups(list);
  const row = within(list)
    .queryAllByRole('listitem')
    .filter((item) => within(item).queryByText(lotNo) !== null)
    .at(-1);

  return row !== undefined && within(row).queryByText(t.scanned.pendingMark) !== null;
};

const editor = (): HTMLElement =>
  within(screen.getByRole('list', { name: t.scanned.materialsLabel })).getByRole('button', {
    pressed: true,
  });

const ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const RECEIPTS_PATH = '/logistics/shopfloor-receipts';
const LOTS_PATH = '/trace/lots';
const MOLDS_PATH = '/mdm/molds';
const CODE_VALUES_PATH = '/mdm/code-values';
const TERMINAL_ID = 7901;
const PROCESS_ID = 7902;
const TERMINAL_PROCESSES_PATH = `/mdm/terminals/${String(TERMINAL_ID)}/processes`;

const WORKER_NO = 'SAMPLE-W-0001';

const GATED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

const gateRoute = (canInputMaterial: boolean): StubRoute => ({
  match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
  respond: () => jsonResponse({ items: [{ processId: PROCESS_ID, canInputMaterial }] }),
});

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          codeValueId: 7501,
          codeGroupId: 7500,
          code: 'NORMAL',
          codeName: '정상',
          displayOrder: 1,
          isActive: true,
        },
        {
          codeValueId: 7502,
          codeGroupId: 7500,
          code: 'INSPECTION_PENDING',
          codeName: '검사 대기',
          displayOrder: 2,
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 2 },
    }),
});

const receiptRoutes = (): StubRoute[] => [
  codeValuesRoute(),
  {
    match: (request) => isGet(request, RECEIPTS_PATH),
    respond: () => jsonResponse({ items: [receipt()], page: { page: 1, size: 50, total: 1 } }),
  },
  {
    match: (request) => isGet(request, `${RECEIPTS_PATH}/7001`),
    respond: () => jsonResponse({ shopfloorReceipt: receipt(), lines: receiptLineFixtures }),
  },
];

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

const isExactLotQuery = (request: Request): boolean =>
  new URL(request.url).searchParams.has('lotNo');

const lotsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) =>
    jsonResponse(listBody(isExactLotQuery(request) ? items.slice(0, 1) : items)),
});

const partialOnlyLotsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => jsonResponse(listBody(isExactLotQuery(request) ? [] : items)),
});

const moldsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, MOLDS_PATH),
  respond: () => jsonResponse(listBody(items)),
});

interface RecordedRequest {
  method: string;
  url: URL;
}

const renderScreen = (
  routes: StubRoute[],
  identity: PopIdentity = { ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO },
) => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch([...receiptRoutes(), ...routes]);
  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

    return stub(request);
  };

  const view = renderWithProviders(
    <PopIdentityProvider value={identity}>
      <>
        <PuToastHost />
        <MaterialInputScanScreen />
      </>
    </PopIdentityProvider>,
    { fetch, route: ROUTE },
  );

  return { ...view, requests };
};

const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string): Promise<void> => {
  const field = screen.getByLabelText(t.scan.label);

  await user.type(field, `${code}{Enter}`);
};

describe('MaterialInputScanScreen — 스캔', () => {
  it('읽은 코드로 자재LOT을 찾아 담는다 — 정확 일치를 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();

    const lotRequest = requests.find((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequest?.url.searchParams.get('lotNo')).toBe('SAMPLE-LOT-0001');
  });

  it('Enter 없이 스캐너 속도로 들어온 코드도 멈추면 담는다', async () => {
    renderScreen([lotsRoute([lot()])]);
    const field = screen.getByLabelText(t.scan.label);
    const code = 'SAMPLE-LOT-0001';

    for (let length = 1; length <= code.length; length += 1) {
      fireEvent.change(field, { target: { value: code.slice(0, length) } });
    }

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });

  it('정확 일치로 집으면 부분 검색을 잇지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    const lotRequests = requests.filter((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequests).toHaveLength(1);
    expect(lotRequests[0]?.url.searchParams.has('q')).toBe(false);
  });

  it('정확 일치가 비면 부분 검색으로 외부 식별자를 훑는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([partialOnlyLotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-EXT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();

    const lotRequests = requests.filter((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequests.map((request) => request.url.searchParams.has('lotNo'))).toEqual([
      true,
      false,
    ]);
  });

  it('읽은 값의 대소문자를 바꾸지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([]), moldsRoute([])]);

    await scanCode(user, 'sample-Lot-0001');
    await screen.findByText(t.scan.outcomes.notFound('sample-Lot-0001'));

    const lotRequest = requests.find((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequest?.url.searchParams.get('lotNo')).toBe('sample-Lot-0001');
  });

  it('자재에서 못 찾으면 금형을 찾는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([]), moldsRoute([mold()])]);

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await screen.findByText(t.scan.outcomes.mold('합성 금형 가를'))).toBeTruthy();
    expect(requests.some((request) => request.url.pathname === MOLDS_PATH)).toBe(true);
  });

  it('자재에서 찾았으면 금형은 묻지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()]), moldsRoute([mold()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(requests.some((request) => request.url.pathname === MOLDS_PATH)).toBe(false);
  });

  it('읽은 코드와 찾은 LOT이 달라도 찾은 LOT을 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, '123');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(/123/)).toBeNull();
  });

  it('같은 LOT을 두 번 읽어도 줄이 늘지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.duplicate('예시 자재 A는'))).toBeTruthy();
    expect(within(scannedList()).getAllByText('SAMPLE-LOT-0001')).toHaveLength(1);
  });

  it('이미 담긴 LOT을 다시 읽으면 그 LOT을 편집 영역에 연다', async () => {
    const user = userEvent.setup();
    const lots = [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })];
    renderScreen([
      {
        match: (request) => isGet(request, LOTS_PATH),
        respond: (request) => {
          const lotNo = new URL(request.url).searchParams.get('lotNo');

          return jsonResponse(listBody(lots.filter((one) => one.lotNo === lotNo)));
        },
      },
    ]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));
    await scanCode(user, 'SAMPLE-LOT-0002');
    await within(editor()).findByText('예시 자재 B (SAMPLE-MAT-B)');

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await within(editor()).findByText('예시 자재 A (SAMPLE-MAT-A)')).toBeTruthy();
  });

  it('여러 건이 걸리면 담지 않고 다시 읽으라고 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([partialOnlyLotsRoute([lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })])]);

    await scanCode(user, 'SAMPLE-LOT');

    expect(await screen.findByText(t.scan.outcomes.ambiguous(2))).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    expect(scannedHas('SAMPLE-LOT-0002')).toBe(false);
  });

  it('어디에서도 못 찾으면 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([]), moldsRoute([])]);

    await scanCode(user, 'SAMPLE-X');

    expect(await screen.findByText(t.scan.outcomes.notFound('SAMPLE-X'))).toBeTruthy();
    expect(screen.queryByText(t.scanned.pendingMark)).toBeNull();
  });

  it('조회가 실패하면 실패로 말한다 — 「못 찾았다」로 뭉뚱그리지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([
      {
        match: (request) => isGet(request, LOTS_PATH),
        respond: () =>
          jsonResponse(
            { errors: [{ scope: 'screen', code: 'X', message: '합성 실패' }] },
            { status: 500 },
          ),
      },
    ]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.failed)).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notFound('SAMPLE-LOT-0001'))).toBeNull();
  });

  it('읽고 나면 칸이 비워지고 포커스가 돌아온다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    const field = screen.getByLabelText(t.scan.label);

    await user.type(field, 'SAMPLE-LOT-0001{Enter}');

    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    await waitFor(() => {
      expect(document.activeElement).toBe(field);
    });
    expect((field as HTMLInputElement).value).toBe('');
  });

  it('들어오면 스캔 칸에 포커스가 있다', () => {
    renderScreen([lotsRoute([lot()])]);

    expect(document.activeElement).toBe(screen.getByLabelText(t.scan.label));
  });

  it('조회가 도는 동안에도 칸을 잠그지 않는다', async () => {
    const user = userEvent.setup();

    let releaseLots = (): void => undefined;
    const lotsHeld = new Promise<void>((resolve) => {
      releaseLots = resolve;
    });

    let lotsReached = false;
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) {
        lotsReached = true;
        await lotsHeld;
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');

    await waitFor(() => {
      expect(lotsReached).toBe(true);
    });
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('disabled', false);
    expect(document.activeElement).toBe(screen.getByLabelText(t.scan.label));

    releaseLots();
    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });

  it('조회가 도는 동안 겹쳐 보내지 않는다', async () => {
    const user = userEvent.setup();

    let releaseLots = (): void => undefined;
    const lotsHeld = new Promise<void>((resolve) => {
      releaseLots = resolve;
    });

    const requests: RecordedRequest[] = [];
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      requests.push({ method: request.method, url: new URL(request.url) });
      if (isGet(request, LOTS_PATH)) await lotsHeld;

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    const field = screen.getByLabelText(t.scan.label);
    await user.type(field, 'SAMPLE-LOT-0001{Enter}');
    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === LOTS_PATH)).toHaveLength(1);
    });

    await user.type(field, 'SAMPLE-LOT-0002{Enter}');

    expect(requests.filter((request) => request.url.pathname === LOTS_PATH)).toHaveLength(1);

    releaseLots();
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));
  });

  it('조회 중에 뺀 자재는 응답이 와도 되살아나지 않는다', async () => {
    const user = userEvent.setup();

    let releaseSecond = (): void => undefined;
    const secondHeld = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });

    let lotCalls = 0;
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) {
        lotCalls += 1;
        if (lotCalls === 1) {
          return jsonResponse({ items: [lot()], page: { page: 1, size: 50, total: 1 } });
        }

        await secondHeld;

        return jsonResponse({
          items: [lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })],
          page: { page: 1, size: 50, total: 1 },
        });
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    const field = screen.getByLabelText(t.scan.label);
    await user.type(field, 'SAMPLE-LOT-0001{Enter}');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    await user.type(field, 'SAMPLE-LOT-0002{Enter}');
    await waitFor(() => {
      expect(lotCalls).toBe(2);
    });

    await user.click(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    );
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);

    releaseSecond();
    await screen.findByText(t.scan.outcomes.material('예시 자재 B를'));

    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    expect(scannedHas('SAMPLE-LOT-0002')).toBe(true);
  });

  it('빈 값으로는 조회하지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await user.type(screen.getByLabelText(t.scan.label), '   {Enter}');

    expect(requests.some((request) => request.url.pathname === LOTS_PATH)).toBe(false);
  });

  it('담은 자재를 다시 뺄 수 있다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(scannedHas('SAMPLE-LOT-0001')).toBe(true);

    await user.click(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    );

    await waitFor(() => {
      expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    });
    expect(screen.getByText(t.scanned.removed('예시 자재 A'))).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 분할 LOT 번호 (008)', () => {
  const ORIGINAL_LOT_NO = 'SYN-MAT-A|1000|261117|100330|0001';
  const SPLIT_LOT_NO = 'SYN-MAT-A|300|261117|100330|0001-S1';
  const original = lot({ lotId: 7311, lotNo: ORIGINAL_LOT_NO, initialQty: 1000 });
  const split = lot({ lotId: 7312, lotNo: SPLIT_LOT_NO, initialQty: 300 });

  const exactLotsRoute = (lots: { lotNo: string }[]): StubRoute => ({
    match: (request) => isGet(request, LOTS_PATH),
    respond: (request) => {
      const params = new URL(request.url).searchParams;
      const lotNo = params.get('lotNo');
      const q = params.get('q') ?? '';

      return jsonResponse(
        listBody(
          lotNo === null
            ? lots.filter((one) => one.lotNo.includes(q))
            : lots.filter((one) => one.lotNo === lotNo),
        ),
      );
    },
  });

  const lotQueries = (requests: RecordedRequest[]): (string | null)[] =>
    requests
      .filter((request) => request.method === 'GET' && request.url.pathname === LOTS_PATH)
      .map(
        (request) =>
          request.url.searchParams.get('lotNo') ?? `q=${request.url.searchParams.get('q') ?? ''}`,
      );

  it('US3-3 분할 LOT 번호(`|`·`-S1`)를 정확 일치로 찾아 분할 LOT 을 담는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([exactLotsRoute([original, split]), moldsRoute([])]);

    await scanCode(user, SPLIT_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(SPLIT_LOT_NO)).toBe(true);
    });
    expect(scannedHas(ORIGINAL_LOT_NO)).toBe(false);
    expect(lotQueries(requests)).toEqual([SPLIT_LOT_NO]);
  });

  it('US3-4 원래 LOT 라벨을 읽으면 원래 LOT 이 담긴다 — 분할 LOT 과 섞이지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([exactLotsRoute([original, split]), moldsRoute([])]);

    await scanCode(user, ORIGINAL_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(ORIGINAL_LOT_NO)).toBe(true);
    });
    expect(scannedHas(SPLIT_LOT_NO)).toBe(false);

    await scanCode(user, SPLIT_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(SPLIT_LOT_NO)).toBe(true);
    });
    expect(scannedHas(ORIGINAL_LOT_NO)).toBe(true);
    expect(lotQueries(requests)).toEqual([ORIGINAL_LOT_NO, SPLIT_LOT_NO]);
  });
});

describe('MaterialInputScanScreen — 사번 없이 들어왔을 때', () => {
  const dialogText = messages.popChrome.workerNoDialog;
  const NO_WORKER: PopIdentity = { ...GATED, workerNo: null };

  const workersRoute = (): StubRoute => ({
    match: (request) => isGet(request, '/mdm/workers'),
    respond: (request) => {
      const workerNo = new URL(request.url).searchParams.get('workerNo');

      return jsonResponse(
        listBody(
          workerNo === '7001'
            ? [
                {
                  workerId: 7001,
                  workerNo: '7001',
                  workerName: '합성 작업자',
                  businessUnitId: 1,
                  plantId: 1,
                  statusCode: 'SAMPLE_ACTIVE',
                  isActive: true,
                },
              ]
            : [],
        ),
      );
    },
  });

  afterEach(() => {
    setWorkerSession(null);
  });

  it('들어오자마자 사번 입력 창을 열고, 취소하면 잠긴 채 「사번을 입력하세요」라고 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true), workersRoute()], NO_WORKER);

    const dialog = await screen.findByRole('dialog', { name: dialogText.title });
    expect(document.activeElement).toBe(within(dialog).getByLabelText(dialogText.fieldLabel));

    await user.click(within(dialog).getByRole('button', { name: dialogText.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: dialogText.title })).toBeNull();
    });

    expect(screen.getByText(t.confirm.reasons.workerMissing)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('readOnly', true);
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: dialogText.open }));
    expect(await screen.findByRole('dialog', { name: dialogText.title })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: dialogText.cancel }));

    const row = await within(scannedList()).findByText('SAMPLE-LOT-0001');
    await user.click(row);
    expect(await screen.findByRole('dialog', { name: dialogText.title })).toBeTruthy();
    expect(screen.getByRole('region', { name: t.qty.title })).toBeTruthy();
  });

  it('사번을 확인하면 창이 닫히고 같은 W/O에서 스캔을 받는다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true), workersRoute()], NO_WORKER);

    const dialog = await screen.findByRole('dialog', { name: dialogText.title });
    await user.type(within(dialog).getByLabelText(dialogText.fieldLabel), '7001{Enter}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: dialogText.title })).toBeNull();
    });
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('readOnly', false);

    await scanCode(user, 'SAMPLE-LOT-0001');
    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.confirm.reasons.workerMissing)).toBeNull();
  });

  it('없는 사번이면 창 안에서 사유를 말하고 잠근 채 둔다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(true), workersRoute()], NO_WORKER);

    const dialog = await screen.findByRole('dialog', { name: dialogText.title });
    await user.type(within(dialog).getByLabelText(dialogText.fieldLabel), '9999{Enter}');

    expect(await within(dialog).findByText(dialogText.unknown)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toHaveProperty('readOnly', true);
  });
});

describe('MaterialInputScanScreen — 터치 타겟', () => {
  it('주 동작은 하단 동작 바에 선다', () => {
    renderScreen([lotsRoute([lot()])]);

    const bar = screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });
  });

  it('되돌릴 수 있는 조작에는 걸지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }).className,
    ).not.toContain('pop-touch-target');
  });
});

describe('MaterialInputScanScreen — 금형', () => {
  const header = (): HTMLElement => screen.getByRole('group', { name: t.band.title });

  it('지정한 금형을 머리줄에 보이고, 타수를 넘었으면 경고한다 — 다만 막지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([]),
        moldsRoute([mold({ currentShotCount: 50000, availableShotCount: 0 })]),
        gateRoute(true),
      ],
      GATED,
    );

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await within(header()).findByText('합성 금형 가 (SAMPLE-MLD-01)')).toBeTruthy();
    expect(await screen.findByText(t.scanned.shotCountExceeded('합성 금형 가'))).toBeTruthy();
    expect(screen.queryByText(DENIED_TEXT)).toBeNull();
    expect(within(scannedList()).queryByText(/금형/)).toBeNull();
  });

  it('타수를 넘지 않았으면 경고를 두지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([
      lotsRoute([]),
      moldsRoute([mold({ guaranteedShotCount: null, availableShotCount: null })]),
    ]);

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await screen.findByText(t.scan.outcomes.mold('합성 금형 가를'))).toBeTruthy();
    expect(screen.queryByText(t.scanned.shotCountExceeded('합성 금형 가'))).toBeNull();
    expect(
      screen
        .queryAllByRole('progressbar')
        .every((bar) => bar.getAttribute('aria-label') === t.pairs.progressLabel),
    ).toBe(true);
  });
});

describe('MaterialInputScanScreen — 단말 게이팅', () => {
  it('단말을 모르면 막고 그 사실을 말한다', async () => {
    renderScreen([lotsRoute([lot()])]);

    expect(screen.getByText(UNIDENTIFIED_TEXT)).toBeTruthy();
  });

  it('사번이 없으면 막고 「남은 일」로만 말한다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true)], { ...GATED, workerNo: null });

    expect(await screen.findByText(t.confirm.reasons.workerMissing)).toBeTruthy();
    expect(screen.queryByText(messages.popChrome.workerMissing)).toBeNull();
  });

  it('권한이 닫혀 있으면 막고 관리자를 가리킨다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), gateRoute(false)], GATED);

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(screen.getByText(DENIED_TEXT)).toBeTruthy();
  });

  it('권한을 확인하지 못하면 「확인할 수 없다」고 말하고 다시 시도할 길을 준다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
          respond: () => new Response(null, { status: 500 }),
        },
      ],
      GATED,
    );

    expect(await screen.findByText(t.confirm.reasons.unavailable)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.confirm.retry })).toBeTruthy();
    expect(screen.queryByText(DENIED_TEXT)).toBeNull();
  });

  it('이 공정의 구성이 아예 없으면 닫힌 것으로 읽는다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
          respond: () =>
            jsonResponse({ items: [{ processes: [{ processId: 7999 }], canInputMaterial: true }] }),
        },
      ],
      GATED,
    );

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();
  });

  it('행은 있는데 플래그가 없으면 닫힌 것으로 읽는다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
          respond: () => jsonResponse({ items: [{ processId: PROCESS_ID }] }),
        },
      ],
      GATED,
    );

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();
  });

  it('권한이 닫힌 것에는 다시 시도를 붙이지 않는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(false)], GATED);

    await screen.findByText(DENIED_TEXT);
    expect(screen.queryByRole('button', { name: t.confirm.retry })).toBeNull();
  });

  it('확인이 끝나기 전에는 열지 않는다', async () => {
    let releaseGate = (): void => undefined;
    const gateHeld = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()]), gateRoute(true)]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, TERMINAL_PROCESSES_PATH)) await gateHeld;

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await waitFor(() => {
      expect(screen.getByText(t.confirm.reasons.checking)).toBeTruthy();
    });

    releaseGate();
    await waitFor(() => {
      expect(screen.queryByText(t.confirm.reasons.checking)).toBeNull();
    });
  });

  it('단말을 모르면 게이팅을 조회하지 않는다', async () => {
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await screen.findByText(UNIDENTIFIED_TEXT);
    expect(requests.some((request) => request.url.pathname.includes('/processes'))).toBe(false);
  });
});

describe('MaterialInputScanScreen — 자재 상태 표시', () => {
  it('⛔ 정상이 아닌 LOT 은 담지 않고 그 자리에서 사유를 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot({ statusCode: 'INSPECTION_PENDING', held: true })])]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    await screen.findByText(t.scan.outcomes.blockedStatus('예시 자재 A는', '검사 대기'));
    expect(screen.queryByText(t.scan.outcomes.material('예시 자재 A를'))).toBeNull();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
  });

  it('정상 LOT 은 담고 상태와 보류 표식을 그대로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot({ statusCode: 'NORMAL', held: true })])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    const item = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li');
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).getByText(t.scanned.heldMark)).toBeTruthy();
    expect(within(editor()).queryByText(/정상/)).toBeNull();
    expect(within(editor()).getByText(t.scanned.heldMark)).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 스캔 실패의 대체 경로', () => {
  it('칸에 바로 친 코드를 Enter로 담고, 받는 대상을 안내 문구로 알린다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()])]);

    const field = screen.getByLabelText(t.scan.label);
    expect(field.getAttribute('placeholder')).toBeNull();
    expect(screen.getByRole('button', { name: messages.popUniform.scan.manual })).toBeTruthy();

    await user.type(field, 'SAMPLE-LOT-0001{Enter}');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 머리줄', () => {
  const workOrderRoute = (): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 공정',
      }),
  });

  const header = (): HTMLElement => screen.getByRole('group', { name: t.band.title });

  it('현재 W/O 번호와 공정을 보인다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute()], GATED);

    expect(await within(header()).findByText('SAMPLE-WO-0001')).toBeTruthy();
    expect(within(header()).getByText('합성 공정')).toBeTruthy();
  });

  it('내부 번호를 보이지 않는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute()], GATED);

    await within(header()).findByText('합성 공정');
    expect(within(header()).queryByText(/#/)).toBeNull();
    expect(within(header()).queryByText(new RegExp(String(TERMINAL_ID)))).toBeNull();
    expect(within(header()).queryByText(new RegExp(String(WORK_ORDER_ID)))).toBeNull();
  });
});

describe('MaterialInputScanScreen — 끊겼을 때의 스캔', () => {
  it('끊긴 상태에서는 「다시 읽어라」고 하지 않는다', async () => {
    const user = userEvent.setup();

    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) throw new TypeError('Failed to fetch');

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });
    globalThis.dispatchEvent(new Event('offline'));

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.offline)).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.failed)).toBeNull();

    Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
  });
});

describe('MaterialInputScanScreen — 게이팅 캐시', () => {
  const OTHER_PROCESS = 7903;

  const SwitchableProcess = () => {
    const [processId, setProcessId] = useState(PROCESS_ID);

    return (
      <PopIdentityProvider value={{ ...GATED, processes: [{ processId }] }}>
        <button
          type="button"
          onClick={() => {
            setProcessId(OTHER_PROCESS);
          }}
        >
          공정 바꾸기
        </button>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>
    );
  };

  it('같은 단말이라도 공정이 다르면 판정을 다시 받는다', async () => {
    const user = userEvent.setup();

    const twoProcesses: StubRoute = {
      match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
      respond: () =>
        jsonResponse({
          items: [
            { processId: PROCESS_ID, canInputMaterial: true },
            { processId: OTHER_PROCESS, canInputMaterial: false },
          ],
        }),
    };

    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()]), twoProcesses]);
    renderWithProviders(<SwitchableProcess />, { fetch: stub, route: ROUTE });

    await screen.findByRole('button', { name: t.scanned.keypadSubmit });
    await user.click(screen.getByRole('button', { name: '공정 바꾸기' }));

    expect(await screen.findByText(DENIED_TEXT)).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 공정이 여럿인 단말', () => {
  const OTHER_PROCESS_ID = 7903;
  const MULTI: PopIdentity = {
    ...GATED,
    processes: [{ processId: OTHER_PROCESS_ID }, { processId: PROCESS_ID }],
  };
  const workOrderRoute: StubRoute = {
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO',
        processId: PROCESS_ID,
        processName: '합성 사출',
      }),
  };
  const mappingRoute = (canInputMaterial: boolean): StubRoute => ({
    match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
    respond: () =>
      jsonResponse({
        items: [
          {
            processId: OTHER_PROCESS_ID,
            processName: '합성 조립',
            canInputMaterial: !canInputMaterial,
          },
          { processId: PROCESS_ID, processName: '합성 사출', canInputMaterial },
        ],
      }),
  });

  it('W/O 의 공정으로 판정해 「단말 미확인」 없이 연다', async () => {
    const user = userEvent.setup();
    renderScreen([lotsRoute([lot()]), workOrderRoute, mappingRoute(true)], MULTI);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    await waitFor(() => expect(screen.queryByText(t.confirm.reasons.checking)).toBeNull());
    for (const blocked of [
      UNIDENTIFIED_TEXT,
      t.confirm.reasons.unavailable,
      DENIED_TEXT,
      popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial'),
    ]) {
      expect(screen.queryByText(blocked)).toBeNull();
    }
  });

  it('작업지시를 일시적으로 읽지 못하면(500) 「확인할 수 없다」와 다시 시도를 주고, 다시 읽으면 풀린다', async () => {
    const user = userEvent.setup();
    let reads = 0;
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
          respond: () => {
            reads += 1;
            return reads === 1
              ? jsonResponse({ message: 'Internal server error' }, { status: 500 })
              : jsonResponse({
                  workOrderId: WORK_ORDER_ID,
                  workOrderNo: 'SAMPLE-WO',
                  processId: PROCESS_ID,
                  processName: '합성 사출',
                });
          },
        },
        mappingRoute(false),
      ],
      MULTI,
    );

    expect(await screen.findByText(t.confirm.reasons.unavailable)).toBeTruthy();
    expect(screen.queryByText(/Internal server error/)).toBeNull();
    await user.click(screen.getByRole('button', { name: t.confirm.retry }));

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial')),
    ).toBeTruthy();
    expect(reads).toBe(2);
  });

  it('작업지시를 읽지 못하면(401) 원인·조치와 매핑 확인 곳 아래에 서버 이유를 덧붙인다', async () => {
    const reason = '단말 인증 범위 밖입니다.';
    renderScreen(
      [
        lotsRoute([lot()]),
        {
          match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
          respond: () =>
            jsonResponse(
              { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: reason }] },
              { status: 401 },
            ),
        },
        mappingRoute(true),
      ],
      MULTI,
    );

    expect(
      await screen.findByText(popGateUnidentifiedText(t.confirm.reasons.unidentified, reason)),
    ).toBeTruthy();
  });

  it('W/O 공정의 자재 투입이 꺼져 있으면 공정 이름과 켜는 곳을 말하며 막는다', async () => {
    renderScreen([lotsRoute([lot()]), workOrderRoute, mappingRoute(false)], MULTI);

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 사출' }, 'canInputMaterial')),
    ).toBeTruthy();
  });
});

describe('MaterialInputScanScreen — 투입 스캔 미사용 공정', () => {
  const workOrderRoute = (materialInputManaged: boolean): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 포장',
        materialInputManaged,
      }),
  });

  it('US6-4 W/O 공정이 투입 스캔을 쓰지 않으면 안내를 보이고 스캔 칸·[투입 등록]을 막고 [생산 작업으로]를 연다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute(false)], GATED);

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.getByText(t.inputScanOff.body)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toBeDisabled();
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
  });

  it('US6-4 O5 수령 자재가 없어도 「불출된 자재가 없습니다 / 자재 LOT을 스캔하면…」 빈 상태를 내지 않는다', async () => {
    renderScreen([lotsRoute([]), gateRoute(true), workOrderRoute(false)], GATED);

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText(t.loading.receipt)).toBeNull();
    });
    expect(screen.queryByText(t.empty.receiptTitle)).toBeNull();
    expect(screen.queryByText(t.empty.receiptHint)).toBeNull();
  });

  it('US6-4 투입 스캔을 쓰는 공정은 안내 없이 지금처럼 스캔을 받는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute(true)], GATED);

    await within(screen.getByRole('group', { name: t.band.title })).findByText('합성 포장');
    expect(screen.queryByText(t.inputScanOff.title)).toBeNull();
    expect(screen.getByLabelText(t.scan.label)).toBeEnabled();
  });

  it('US6-4 단말 공정 배정이 막혔으면 그 막힘을 먼저 보이고 스캔 미사용 안내는 내지 않는다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(false), workOrderRoute(false)], GATED);

    expect(
      await screen.findByText(popGateDeniedText({ processName: '합성 포장' }, 'canInputMaterial')),
    ).toBeTruthy();
    expect(screen.queryByText(t.inputScanOff.title)).toBeNull();
  });
});

describe('MaterialInputScanScreen — 출고됐지만 아직 투입 안 한 LOT', () => {
  const ISSUED_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`;
  const scanWorkOrder: StubRoute = {
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 조립',
        materialInputManaged: true,
      }),
  };
  const issuedRow = (extra: Record<string, unknown>) => ({
    lotId: 1,
    lotNo: 'SYN-A-LOT1',
    itemId: 1,
    itemCode: 'SYN-A',
    itemName: '합성 자재 A',
    uomId: 1,
    uomCode: 'EA',
    issuedQty: 120,
    fieldReturnQty: 0,
    warehouseReturnQty: 0,
    returnedQty: 0,
    scrappedQty: 0,
    filledQty: 0,
    remainingQty: 120,
    inputState: 'SCANNED',
    inputRequired: true,
    lastIssuedAt: '2026-11-30T08:10:00+07:00',
    ...extra,
  });
  const issuedRoute = (items: unknown[]): StubRoute => ({
    match: (request) => isGet(request, ISSUED_PATH),
    respond: () => jsonResponse({ items }),
  });

  it('US6-4 스캔 공정 W/O — 스캔 안 한 LOT 만 남은 양과 함께, 관리자 투입 확인·채움 LOT 은 「관리자 확인」 칩으로 남긴다', async () => {
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([
          issuedRow({}),
          issuedRow({ lotId: 2, lotNo: 'SYN-A-LOT2', remainingQty: 80, inputState: 'NONE' }),
          issuedRow({
            lotId: 3,
            lotNo: 'SYN-B-LOT2',
            itemId: 2,
            itemCode: 'SYN-B',
            itemName: '합성 자재 B',
            remainingQty: 30,
            inputState: 'CONFIRMED',
          }),
          issuedRow({ lotId: 4, lotNo: 'SYN-B-LOT3', remainingQty: 0, inputState: 'NONE' }),
        ]),
      ],
      GATED,
    );

    const block = await screen.findByRole('region', { name: t.issuedLots.title });
    expect(await within(block).findByText('SYN-A-LOT2')).toBeTruthy();
    expect(within(block).getByText('잔량 80 EA')).toBeTruthy();
    expect(within(block).getByText('SYN-B-LOT2')).toBeTruthy();
    expect(within(block).getByText(t.issuedLots.adminConfirmed)).toBeTruthy();
    expect(within(block).queryByText('SYN-A-LOT1')).toBeNull();
    expect(within(block).queryByText('SYN-B-LOT3')).toBeNull();
    expect(within(block).getByText(t.issuedLots.note)).toBeTruthy();
  });

  it('US6-4 남은 LOT 이 없으면 「출고된 자재 LOT 을 모두 투입했습니다.」', async () => {
    renderScreen(
      [lotsRoute([lot()]), gateRoute(true), scanWorkOrder, issuedRoute([issuedRow({})])],
      GATED,
    );

    expect(await screen.findByText(t.issuedLots.emptyTitle)).toBeTruthy();
  });

  it('#480 출고 목록에 없는 자재 LOT 을 스캔하면 담지 않고 바로 알린다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });
    const before = requests.filter((request) => request.url.pathname === ISSUED_PATH).length;

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.notIssued)).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    expect(requests.filter((request) => request.url.pathname === ISSUED_PATH).length).toBe(
      before + 1,
    );
  });

  it('출고 목록에 없는 재공 반제품 생산 LOT 은 막지 않고 판정을 서버에 맡긴다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot({ lotTypeCode: 'PRODUCTION' })]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();
  });

  it('#480 출고 목록에 있는 자재 LOT 은 종전처럼 담는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([
          issuedRow({ lotId: lot().lotId, lotNo: 'SAMPLE-LOT-0001', inputState: 'NONE' }),
        ]),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();
  });

  it('#480 출고 목록이 비었으면(추적 시스템 연동 작업지시 등) 막지 않고 판정을 서버에 맡긴다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [lotsRoute([lot()]), gateRoute(true), scanWorkOrder, issuedRoute([])],
      GATED,
    );
    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === ISSUED_PATH)).toBe(true);
    });
    await screen.findByText('SAMPLE-LOT-0001');
    expect(screen.queryByRole('region', { name: t.issuedLots.title })).toBeNull();
    expect(screen.queryByText(t.issuedLots.emptyTitle)).toBeNull();

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();
  });

  const INPUT_CHECK_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/input-check`;
  const inputCheckRoute = (respond: () => Response): StubRoute => ({
    match: (request) => isGet(request, INPUT_CHECK_PATH),
    respond,
  });
  const NOT_IN_BOM = '자재 명세에 없는 품목입니다.';

  it('#2312 BOM 명세에 없는 품목 LOT 은 출고 목록이 비어도 스캔 즉시 서버 사유로 막는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([]),
        inputCheckRoute(() =>
          jsonResponse({ accepted: false, code: 'INVALID', field: 'itemId', message: NOT_IN_BOM }),
        ),
      ],
      GATED,
    );
    await screen.findByText('SAMPLE-LOT-0001');

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(
      await screen.findByText(t.scan.outcomes.rejected(NOT_IN_BOM, 'SAMPLE-LOT-0001')),
    ).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    const checked = requests.find((request) => request.url.pathname === INPUT_CHECK_PATH);
    expect(checked?.url.searchParams.get('lotId')).toBe(String(lot().lotId));
  });

  it('#2312 재공의 생산 LOT 도 BOM 밖이면 스캔 즉시 막는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot({ lotTypeCode: 'PRODUCTION' })]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
        inputCheckRoute(() =>
          jsonResponse({ accepted: false, code: 'INVALID', field: 'itemId', message: NOT_IN_BOM }),
        ),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(
      await screen.findByText(t.scan.outcomes.rejected(NOT_IN_BOM, 'SAMPLE-LOT-0001')),
    ).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
  });

  it('#2312 서버가 받는다고 하면 출고 목록에 없어도(넘겨받은 LOT 등) 담는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
        inputCheckRoute(() => jsonResponse({ accepted: true })),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();
  });

  const issuedLater = (): { route: StubRoute; open: () => void } => {
    let isOpen = false;
    return {
      route: {
        match: (request) => isGet(request, ISSUED_PATH),
        respond: () =>
          jsonResponse({
            items: isOpen
              ? [
                  issuedRow({
                    lotId: 7399,
                    lotNo: 'SAMPLE-LOT-0099',
                    itemId: 7201,
                    uomId: 7401,
                    lotTypeCode: 'MATERIAL',
                    remainingQty: 80,
                    inputState: 'NONE',
                  }),
                ]
              : [],
          }),
      },
      open: () => {
        isOpen = true;
      },
    };
  };

  it('#2394 출고 목록에 아직 없는 LOT 을 스캔하면 목록을 다시 읽어 남은 양을 채운다', async () => {
    const user = userEvent.setup();
    const issued = issuedLater();
    renderScreen(
      [
        lotsRoute([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099', lotTypeCode: 'MATERIAL' })]),
        gateRoute(true),
        scanWorkOrder,
        issued.route,
        inputCheckRoute(() => jsonResponse({ accepted: true })),
      ],
      GATED,
    );
    await screen.findByText(t.issuedLots.emptyTitle).catch(() => undefined);
    issued.open();

    await scanCode(user, 'SAMPLE-LOT-0099');

    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'));
    await waitFor(() => {
      expect(field).toHaveProperty('value', '80');
    });
  });

  it('#2394 남은 양을 몰라 빈 LOT 을 다시 스캔하면 남은 양을 채운다', async () => {
    const user = userEvent.setup();
    const issued = issuedLater();
    renderScreen(
      [
        lotsRoute([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099', lotTypeCode: 'MATERIAL' })]),
        gateRoute(true),
        scanWorkOrder,
        issued.route,
        inputCheckRoute(() => jsonResponse({ accepted: true })),
      ],
      GATED,
    );
    await screen.findByText(t.issuedLots.emptyTitle).catch(() => undefined);

    await scanCode(user, 'SAMPLE-LOT-0099');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(field).toHaveProperty('value', '');

    issued.open();
    await scanCode(user, 'SAMPLE-LOT-0099');

    await waitFor(() => {
      expect(field).toHaveProperty('value', '80');
    });
  });

  it('#2312 미리 판정이 401(다른 공장 LOT 등)이면 거절로 보고 담지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([]),
        inputCheckRoute(() =>
          jsonResponse(
            { errors: [{ scope: 'screen', code: 'UNAUTHENTICATED', message: '범위 밖' }] },
            { status: 401 },
          ),
        ),
      ],
      GATED,
    );
    await screen.findByText('SAMPLE-LOT-0001');

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(
      await screen.findByText(
        t.scan.outcomes.rejected(t.scan.outcomes.rejectedUnknown, 'SAMPLE-LOT-0001'),
      ),
    ).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
  });

  it('#2312 미리 판정이 응답하지 않으면 종전 출고 목록 대조로 판정한다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
        inputCheckRoute(() => jsonResponse({ errors: [] }, { status: 503 })),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.notIssued)).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
  });

  it('US6-10 투입 스캔 미사용 공정은 미투입 목록을 묻지도 그리지도 않는다', async () => {
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        {
          ...scanWorkOrder,
          respond: () =>
            jsonResponse({
              workOrderId: WORK_ORDER_ID,
              workOrderNo: 'SAMPLE-WO-0001',
              workOrderTypeCode: 'NORMAL',
              processId: PROCESS_ID,
              processName: '합성 포장',
              materialInputManaged: false,
            }),
        },
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
      ],
      GATED,
    );

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.queryByRole('region', { name: t.issuedLots.title })).toBeNull();
    expect(requests.some((request) => request.url.pathname === ISSUED_PATH)).toBe(false);
  });
});
