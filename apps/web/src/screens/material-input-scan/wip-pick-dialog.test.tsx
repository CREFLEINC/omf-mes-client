import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { pickDate } from '../../test/date-picker';
import { expandItemGroups } from '../../test/item-groups';
import { lot, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';

const t = messages.materialInputScan;
const ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const TERMINAL_ID = 7901;
const PROCESS_ID = 7902;
const WORKER_NO = 'SAMPLE-W-0001';
const LOTS_PATH = '/trace/lots';
const CONSUMPTIONS_PATH = '/production/material-consumptions';
const WORK_ORDER_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}`;
const CANDIDATES_PATH = `${WORK_ORDER_PATH}/wip-candidates`;
const ISSUED_PATH = `${WORK_ORDER_PATH}/issued-lots`;

const GATED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

const WIP_ITEM_ID = 7251;
const WIP_S1 = 'SAMPLE-WIP-S1';
const WIP_S2 = 'SAMPLE-WIP-S2';
const MATERIAL_LOT = 'SAMPLE-LOT-0001';

const wipLot = (lotId: number, lotNo: string, remaining: number) =>
  lot({
    lotId,
    lotNo,
    itemId: WIP_ITEM_ID,
    lotTypeCode: 'WIP',
    producedOperation: {
      workOrderId: 7800,
      operationSeq: 10,
      processCode: 'SAMPLE-P10',
      processName: '가공',
    },
    wipProducedQty: remaining,
    wipRemainingQty: remaining,
  });

const candidate = (lotId: number, lotNo: string, producedOn: string, remainingQty: number) => ({
  lotId,
  lotNo,
  producedOn,
  workOrderId: 7800,
  workOrderNo: 'SAMPLE-WO-P10',
  productionPlanNo: 'SAMPLE-PP-1',
  remainingQty,
  uomId: 7401,
  uomCode: 'EA',
});

const SOURCE = { operationSeq: 10, processCode: 'SAMPLE-P10', processName: '가공' };

const SEMI_ITEM_ID = 7252;
const SEMI_LOT = 'SAMPLE-SEMI-0001';

const semiLot = () =>
  lot({ lotId: 7361, lotNo: SEMI_LOT, itemId: SEMI_ITEM_ID, lotTypeCode: 'PRODUCTION' });

const inProcessCandidate = (remainingQty: number) => ({
  lotId: 7361,
  lotNo: SEMI_LOT,
  itemId: SEMI_ITEM_ID,
  itemCode: 'SAMPLE-SEMI',
  itemName: '합성 반제품',
  itemNameKo: null,
  itemNameVi: null,
  producedOn: '2026-12-11',
  workOrderId: 7810,
  workOrderNo: 'SAMPLE-WO-SEMI',
  remainingQty,
  uomId: 7401,
  uomCode: 'EA',
});

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

interface WorkOrderShape {
  materialInputManaged?: boolean;
  wipReconcile?: boolean;
  wipSourceOperation?: typeof SOURCE | null;
}

interface Harness {
  posts: Record<string, unknown>[];
  urls: URL[];
}

const renderScreen = (
  shape: WorkOrderShape,
  options: { candidates?: unknown[]; truncated?: boolean; inProcess?: unknown[] } = {},
): Harness => {
  const posts: Record<string, unknown>[] = [];
  const urls: URL[] = [];
  const lots = [wipLot(7351, WIP_S1, 60), wipLot(7352, WIP_S2, 40), lot(), semiLot()];
  const routes: StubRoute[] = [
    {
      match: (request) => isGet(request, WORK_ORDER_PATH),
      respond: () =>
        jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'SAMPLE-WO-P20',
          workOrderTypeCode: 'NORMAL',
          processId: PROCESS_ID,
          processName: '합성 조립',
          itemId: WIP_ITEM_ID,
          itemCode: 'SAMPLE-HA',
          uomId: 7401,
          orderQty: 100,
          ...shape,
        }),
    },
    {
      match: (request) => isGet(request, `/mdm/terminals/${String(TERMINAL_ID)}/processes`),
      respond: () => jsonResponse({ items: [{ processId: PROCESS_ID, canInputMaterial: true }] }),
    },
    {
      match: (request) => isGet(request, CANDIDATES_PATH),
      respond: (request) => {
        const query = new URL(request.url).searchParams;
        const day = query.get('producedOn');
        const all = (options.candidates ?? []) as { producedOn: string }[];
        const filtered = day === null ? all : all.filter((one) => one.producedOn === day);
        const items = query.get('sort') === 'asc' ? [...filtered].reverse() : filtered;

        return jsonResponse({
          workOrderId: WORK_ORDER_ID,
          sourceOperation: SOURCE,
          items,
          truncated: options.truncated ?? false,
          ...(options.inProcess === undefined
            ? {}
            : { inProcessItems: options.inProcess, inProcessTruncated: false }),
        });
      },
    },
    {
      match: (request) => isGet(request, ISSUED_PATH),
      respond: () => jsonResponse({ items: [] }),
    },
    {
      match: (request) => isGet(request, LOTS_PATH),
      respond: (request) => {
        const lotNo = new URL(request.url).searchParams.get('lotNo');
        const items =
          lotNo === null ? [] : lots.filter((one) => (one as { lotNo: string }).lotNo === lotNo);

        return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
      },
    },
    {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === CONSUMPTIONS_PATH,
      respond: async (request) => {
        const body = (await request.clone().json()) as Record<string, unknown>;
        posts.push(body);

        return jsonResponse(
          { ...body, materialConsumptionId: 9000 + posts.length, consumptionNo: 'SAMPLE-MC' },
          { status: 201 },
        );
      },
    },
    {
      match: (request) =>
        request.method === 'GET' &&
        [CONSUMPTIONS_PATH, '/logistics/shopfloor-receipts', '/mdm/code-values'].includes(
          new URL(request.url).pathname,
        ),
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
    },
    {
      match: (request) =>
        request.method === 'GET' && new URL(request.url).pathname === '/production/work-sessions',
      respond: () =>
        jsonResponse({
          items: [
            {
              workSessionId: 7601,
              workOrderId: 1,
              sessionNo: 1,
              terminalId: 1,
              startedAt: '2026-09-01T08:00:00+09:00',
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (request) => isGet(request, '/mdm/uoms'),
      respond: () =>
        jsonResponse({
          items: [{ uomId: 7401, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (request) =>
        request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
      respond: (request) => {
        const itemId = Number(new URL(request.url).pathname.split('/').pop());

        return jsonResponse({
          item: { itemId, itemCode: `SAMPLE-ITEM-${String(itemId)}`, itemName: '합성 품목' },
          editability: {},
        });
      },
    },
  ];
  const stub = createStubFetch(routes);
  const fetch: StubFetch = async (request) => {
    urls.push(new URL(request.url));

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

  return { posts, urls };
};

const WIP_ONLY: WorkOrderShape = {
  materialInputManaged: false,
  wipReconcile: true,
  wipSourceOperation: SOURCE,
};

const scan = async (user: ReturnType<typeof userEvent.setup>, code: string): Promise<void> => {
  await user.type(screen.getByLabelText(t.scan.wipLabel), `${code}{Enter}`);
};

const candidateRequests = (urls: URL[]): URL[] =>
  urls.filter((url) => url.pathname === CANDIDATES_PATH);

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
  globalThis.localStorage.clear();
});

describe('P-02-03 「자재 투입 스캔」 끔 공정 — 반제품 대조 대상 W/O(피처 018 이야기 4)', () => {
  it('US4-2 끔 공정 + wipReconcile → 스캔 칸이 열리고 안내 「… 앞 공정 반제품만 투입하세요」, [생산 작업으로]도 열린다', async () => {
    renderScreen(WIP_ONLY);

    expect(await screen.findByText(t.inputScanOff.wipOnlyTitle)).toBeTruthy();
    expect(screen.getByText(t.inputScanOff.wipOnlyBody)).toBeTruthy();
    expect(screen.queryByText(t.inputScanOff.title)).toBeNull();
    expect(screen.getByLabelText(t.scan.wipLabel)).toBeEnabled();
    expect(screen.queryByLabelText(t.scan.label)).toBeNull();
    expect(screen.getByText(t.remaining.wip)).toBeTruthy();
  });

  it('US4-1 자재 LOT 을 스캔하면 담지 않고 서버와 같은 문구로 거절한다(조회 응답 LOT 유형으로 미리)', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(WIP_ONLY);
    await screen.findByText(t.inputScanOff.wipOnlyTitle);

    await scan(user, MATERIAL_LOT);

    expect(
      await screen.findByText(t.inputScanOff.materialRejected(`${MATERIAL_LOT}은`)),
    ).toBeTruthy();
    expect(
      t.inputScanOff
        .materialRejected('X')
        .endsWith('이 공정은 자재 투입 스캔을 사용하지 않고 출고된 자재로 연결됩니다.'),
    ).toBe(true);
    expect(screen.queryByLabelText(t.scanned.qtyLabel(MATERIAL_LOT))).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it('US4-2 반제품 라벨은 받고(남은 전량을 채움) [투입 등록]에서 길 없이(스캔) 보낸다', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(WIP_ONLY);
    await screen.findByText(t.inputScanOff.wipOnlyTitle);

    await scan(user, WIP_S1);
    expect(await screen.findByLabelText(t.scanned.qtyLabel(WIP_S1))).toHaveProperty('value', '60');
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]).toMatchObject({ lotId: 7351, inputQty: 60 });
    expect(posts[0]).not.toHaveProperty('inputPathCode');
  });

  it('P20 반제품을 다 넣으면 켬 공정 자재처럼 「투입 완료」, 수령 자재를 세는 요약은 두지 않는다', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(WIP_ONLY);
    await screen.findByText(t.inputScanOff.wipOnlyTitle);

    await scan(user, WIP_S1);
    await screen.findByLabelText(t.scanned.qtyLabel(WIP_S1));
    await scan(user, WIP_S2);
    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    const list = screen.getByRole('list', { name: t.scanned.materialsLabel });
    expandItemGroups(list);
    const row = within(list)
      .getAllByRole('listitem')
      .find((item) => within(item).queryByText(WIP_S1) !== null);
    if (row === undefined) throw new Error('S1 줄이 없다');
    expect(await within(row).findByText(t.scanned.completeMark)).toBeTruthy();
    expect(screen.queryByText(/투입할 자재/)).toBeNull();
  });

  it('US4-3 끔 공정은 「출고됐지만 아직 투입 안 한 LOT」 목록을 묻지도 그리지도 않는다', async () => {
    const { urls } = renderScreen(WIP_ONLY);
    await screen.findByText(t.inputScanOff.wipOnlyTitle);

    expect(screen.queryByRole('region', { name: t.issuedLots.title })).toBeNull();
    expect(urls.some((url) => url.pathname === ISSUED_PATH)).toBe(false);
  });

  it('K-2 끔 공정 + wipReconcile=false(배포 전 W/O)는 지금처럼 통째 막히고 목록 단추도 없다', async () => {
    renderScreen({ materialInputManaged: false, wipReconcile: false, wipSourceOperation: SOURCE });

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toBeDisabled();
    expect(screen.queryByText(t.inputScanOff.wipOnlyTitle)).toBeNull();
    expect(screen.queryByRole('button', { name: t.wipPick.open })).toBeNull();
  });

  it('켬 공정은 그대로(회귀) — 안내 없이 스캔을 받고 출고 LOT 목록을 읽는다', async () => {
    const { urls } = renderScreen({ materialInputManaged: true, wipReconcile: true });

    await waitFor(() => {
      expect(urls.some((url) => url.pathname === ISSUED_PATH)).toBe(true);
    });
    expect(screen.queryByText(t.inputScanOff.wipOnlyTitle)).toBeNull();
    expect(screen.getByLabelText(t.scan.label)).toBeEnabled();
  });
});

describe('P-02-03 「반제품 목록에서 고르기」(피처 018 이야기 5)', () => {
  const CANDIDATES = [
    candidate(7352, WIP_S2, '2026-11-29', 40),
    candidate(7353, 'SAMPLE-WIP-S3', '2026-11-26', 30),
  ];

  it('US5-1·시안 ① 단추를 누르면 화면 가운데 큰 창 — LOT 번호 · 생산일 · W/O · 남은 수량, 생산일 내림차순(desc)으로 묻는다', async () => {
    const user = userEvent.setup();
    const { urls } = renderScreen(WIP_ONLY, { candidates: CANDIDATES });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));

    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    expect(dialog.querySelector('.mi-wip-pick')).not.toBeNull();
    expect(dialog.closest('.pu-dialog')?.classList.contains('wide')).toBe(true);
    const rows = await within(dialog).findAllByRole('button', { name: /선택, 투입 가능 수량/ });
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      t.wipPick.rowLabel(WIP_S2, '40 EA'),
      t.wipPick.rowLabel('SAMPLE-WIP-S3', '30 EA'),
    ]);
    const firstRow = rows[0]?.closest('li') as HTMLElement;
    expect(within(firstRow).getByText(WIP_S2)).toBeTruthy();
    expect(within(firstRow).getByText('2026-11-29')).toBeTruthy();
    expect(within(firstRow).getByText('SAMPLE-WO-P10')).toBeTruthy();
    expect(within(firstRow).getByText('SAMPLE-PP-1')).toBeTruthy();
    expect(within(firstRow).getByText('40 EA')).toBeTruthy();
    expect(dialog.querySelector('.pu-dialog-head .pu-dialog-head-close')).not.toBeNull();
    expect(dialog.querySelector('.pu-dialog-foot')).toBeNull();
    expect(within(dialog).getByText(t.wipPick.scope('SAMPLE-HA', '10 가공'))).toBeTruthy();
    expect(candidateRequests(urls).at(-1)?.searchParams.get('sort')).toBe('desc');
    expect(candidateRequests(urls).at(-1)?.searchParams.has('producedOn')).toBe(false);
  });

  it('US5-2·시안 ② 오래된순으로 바꾸면 asc, 생산일 날짜 칸 하나(처음 비움 = 전체)로 그 날만', async () => {
    const user = userEvent.setup();
    const { urls } = renderScreen(WIP_ONLY, { candidates: CANDIDATES });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    await within(dialog).findAllByRole('button', { name: /선택, 투입 가능 수량/ });
    expect(within(dialog).getByLabelText(t.wipPick.producedOn)).toHaveTextContent(
      t.wipPick.producedOnAll,
    );

    await user.click(within(dialog).getByRole('tab', { name: messages.popUniform.order.oldest }));
    await waitFor(() => {
      expect(candidateRequests(urls).at(-1)?.searchParams.get('sort')).toBe('asc');
    });
    const asc = await within(dialog).findAllByRole('button', { name: /선택, 투입 가능 수량/ });
    expect(asc[0]?.getAttribute('aria-label')).toBe(t.wipPick.rowLabel('SAMPLE-WIP-S3', '30 EA'));

    await pickDate(user, within(dialog).getByLabelText(t.wipPick.producedOn), '2026-11-29');
    await waitFor(() => {
      expect(candidateRequests(urls).at(-1)?.searchParams.get('producedOn')).toBe('2026-11-29');
    });
    await waitFor(() => {
      expect(within(dialog).getAllByRole('button', { name: /선택, 투입 가능 수량/ })).toHaveLength(
        1,
      );
    });
  });

  it('P10 이 창의 생산일 달력은 POP 창 덮개(1000) 위로 올린다', async () => {
    const user = userEvent.setup();
    renderScreen(WIP_ONLY, { candidates: CANDIDATES });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    await user.click(within(dialog).getByLabelText(t.wipPick.producedOn));

    const selector =
      "body:has(.mi-wip-pick [aria-haspopup='dialog'][aria-expanded='true']) > [role='dialog'][aria-modal='true']";
    const calendar = document.querySelector(selector);
    expect(calendar).not.toBeNull();
    expect(calendar?.parentElement).toBe(document.body);
    const css = readFileSync(
      join(process.cwd(), 'src/screens/material-input-scan/uniform.css'),
      'utf8',
    ).replace(/\s+/g, ' ');
    expect(css).toContain(`${selector} { z-index: 1001; }`);
  });

  it('US5-4 고른 날(또는 전체)에 없으면 「넣을 수 있는 반제품이 없습니다」', async () => {
    const user = userEvent.setup();
    renderScreen(WIP_ONLY, { candidates: [] });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    expect(await within(dialog).findByText(t.wipPick.emptyTitle)).toBeTruthy();
  });

  it('200줄을 넘어 잘렸으면 생산일로 좁히라고 알린다', async () => {
    const user = userEvent.setup();
    renderScreen(WIP_ONLY, { candidates: CANDIDATES, truncated: true });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    expect(await within(dialog).findByText(t.wipPick.truncated)).toBeTruthy();
  });

  it('US5-3·FR-009c 줄을 고르면 창이 닫히고 스캔과 같은 줄(남은 전량)로 담기며, 보낼 때 inputPathCode LIST', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(WIP_ONLY, { candidates: CANDIDATES });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    await user.click(
      await within(dialog).findByRole('button', { name: t.wipPick.rowLabel(WIP_S2, '40 EA') }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.wipPick.title })).toBeNull();
    });
    const field = await screen.findByLabelText(t.scanned.qtyLabel(WIP_S2));
    expect(field).toHaveProperty('value', '40');
    expect(screen.getByText(t.wipPick.listMark)).toBeTruthy();

    await user.clear(field);
    await user.type(field, '15');
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]).toMatchObject({ lotId: 7352, inputQty: 15, inputPathCode: 'LIST' });
  });

  it('같은 LOT 이 이미 대기 줄이면 스캔과 같은 처리(중복 — 줄을 늘리지 않는다)', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(WIP_ONLY, { candidates: CANDIDATES });
    await screen.findByText(t.inputScanOff.wipOnlyTitle);

    await scan(user, WIP_S2);
    await screen.findByLabelText(t.scanned.qtyLabel(WIP_S2));
    await user.click(screen.getByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    await user.click(
      await within(dialog).findByRole('button', { name: t.wipPick.rowLabel(WIP_S2, '40 EA') }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.wipPick.title })).toBeNull();
    });
    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    const list = screen.getByRole('list', { name: t.scanned.materialsLabel });
    expect(
      within(list)
        .getAllByRole('listitem')
        .filter((item) => within(item).queryByText(WIP_S2) !== null),
    ).toHaveLength(1);
    expect(await screen.findByText(t.wip.allInput('SAMPLE-ITEM-7251'))).toBeTruthy();
  });

  it('US5-5·FR-009a wipSourceOperation 이 없으면(첫 공정) 단추가 없다', async () => {
    renderScreen({ materialInputManaged: true, wipReconcile: true, wipSourceOperation: null });

    await screen.findByText('SAMPLE-WO-P20');
    expect(screen.queryByRole('button', { name: t.wipPick.open })).toBeNull();
  });

  it('켬 공정이어도 앞 공정이 있으면 단추가 선다(FR-009a)', async () => {
    renderScreen({ materialInputManaged: true, wipReconcile: true, wipSourceOperation: SOURCE });

    expect(await screen.findByRole('button', { name: t.wipPick.open })).toBeTruthy();
  });

  it('오프라인이면 창을 열지 않고 「연결된 뒤 다시 여세요」', async () => {
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });
    const user = userEvent.setup();
    const { urls } = renderScreen(WIP_ONLY, { candidates: CANDIDATES });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));

    expect(await screen.findByText(t.wipPick.offline)).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: t.wipPick.title })).toBeNull();
    expect(candidateRequests(urls)).toHaveLength(0);
  });
});

describe('P-02-03 「반제품 목록에서 고르기」 — 재공창고 반제품 생산 LOT', () => {
  const NO_SOURCE: WorkOrderShape = {
    materialInputManaged: true,
    wipReconcile: true,
    wipSourceOperation: null,
  };

  it('앞 공정이 없어도 재공 반제품 생산 LOT 이 있으면 단추가 서고, 창에 재공 줄과 품목을 보인다', async () => {
    const user = userEvent.setup();
    renderScreen(NO_SOURCE, { inProcess: [inProcessCandidate(25)] });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });

    expect(await within(dialog).findByText(t.wipPick.inProcessScope('SAMPLE-SEMI'))).toBeTruthy();
    expect(within(dialog).getByText('SAMPLE-WO-SEMI')).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: t.wipPick.rowLabel(SEMI_LOT, '25 EA') }),
    ).toBeTruthy();
  });

  it('재공 줄을 고르면 재공 남은 양으로 채워 담고, 보낼 때 그 LOT 품목 · inputPathCode LIST', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(NO_SOURCE, { inProcess: [inProcessCandidate(25)] });

    await user.click(await screen.findByRole('button', { name: t.wipPick.open }));
    const dialog = await screen.findByRole('dialog', { name: t.wipPick.title });
    await user.click(
      await within(dialog).findByRole('button', { name: t.wipPick.rowLabel(SEMI_LOT, '25 EA') }),
    );

    const field = await screen.findByLabelText(t.scanned.qtyLabel(SEMI_LOT));
    expect(field).toHaveProperty('value', '25');
    expect(screen.queryByText(t.scan.outcomes.notIssued)).toBeNull();

    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]).toMatchObject({
      lotId: 7361,
      itemId: SEMI_ITEM_ID,
      inputQty: 25,
      inputPathCode: 'LIST',
    });
  });

  it('재공 반제품 생산 LOT을 스캔하면 재공 남은 양으로 채우고, 보낼 때 inputPathCode 는 싣지 않는다', async () => {
    const user = userEvent.setup();
    const { posts } = renderScreen(NO_SOURCE, { inProcess: [inProcessCandidate(25)] });

    await screen.findByRole('button', { name: t.wipPick.open });
    await user.type(screen.getByLabelText(t.scan.label), `${SEMI_LOT}{Enter}`);

    const field = await screen.findByLabelText(t.scanned.qtyLabel(SEMI_LOT));
    expect(field).toHaveProperty('value', '25');

    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      expect(posts).toHaveLength(1);
    });
    expect(posts[0]).toMatchObject({ lotId: 7361, itemId: SEMI_ITEM_ID, inputQty: 25 });
    expect(posts[0]).not.toHaveProperty('inputPathCode');
  });

  it('재공 후보에 없는 생산 LOT을 스캔하면 채우지 않고 직접 입력으로 돌린다', async () => {
    const user = userEvent.setup();
    renderScreen(NO_SOURCE, { inProcess: [] });

    await user.type(await screen.findByLabelText(t.scan.label), `${SEMI_LOT}{Enter}`);

    const field = await screen.findByLabelText(t.scanned.qtyLabel(SEMI_LOT));
    expect(field).toHaveProperty('value', '');
    expect(screen.getByText(t.scanned.manualReasons.unknown)).toBeTruthy();
  });

  it('앞 공정도 재공 후보도 없으면 단추가 없다', async () => {
    const { urls } = renderScreen(NO_SOURCE, { inProcess: [] });

    await waitFor(() => {
      expect(candidateRequests(urls).length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('button', { name: t.wipPick.open })).toBeNull();
  });
});
