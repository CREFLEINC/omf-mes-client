import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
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
import { PopStockInquiryScreen } from './screen';

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;

/* 값은 모두 지어낸 것이다. 번호와 코드를 닮지 않게 둔다 — 코드에서 번호를 유추하는 잘못을 잡으려는 것이다. */
const IDENTITY: PopIdentity = {
  terminalId: 101,
  processes: [],
  equipment: null,
  workerNo: '3391',
  plantId: 1,
  warehouseId: 21,
};

const WAREHOUSES = [
  {
    warehouseId: 21,
    plantId: 1,
    warehouseCode: 'SYN-WH21',
    warehouseName: '원자재 창고',
    isActive: true,
  },
  {
    warehouseId: 22,
    plantId: 1,
    warehouseCode: 'SYN-WH22',
    warehouseName: '부자재 창고',
    isActive: true,
  },
];

const SUMMARY = {
  itemCount: 1,
  lotCount: 2,
  onHandQty: 3000,
  availableQty: 2000,
  blockedQty: 1000,
  asOf: '2026-12-02T00:00:00Z',
};

/** 잔액 줄 — 시험이 읽는 칸만 타입으로 적는다. */
interface Row {
  itemId: number;
  itemCode: string;
  itemName: string;
  lotId?: number;
  lotNo: string | null;
  [key: string]: unknown;
}

const balance = (fields: Record<string, unknown>): Row => ({
  groupBy: 'ITEM',
  itemId: 701,
  itemCode: 'SYN-ITEM-A',
  itemName: '합성 품목 A',
  ownershipTypeCode: 'OWN',
  ownerPartnerId: null,
  onHandQty: 3000,
  reservedQty: 0,
  pickedQty: 0,
  blockedQty: 1000,
  availableQty: 2000,
  uomId: 5,
  heldLotCount: 0,
  lotNo: null,
  locationCode: null,
  ...fields,
});

const ITEM_ROWS = [
  balance({}),
  balance({
    itemId: 702,
    itemCode: 'SYN-ITEM-B',
    itemName: '합성 품목 B',
    onHandQty: 500,
    availableQty: 500,
    blockedQty: 0,
  }),
];

const ITEM_A_LOTS = [
  balance({
    groupBy: 'LOCATION',
    lotId: 9001,
    lotNo: 'SYN-ITEM-A|1000|261201|SYN-P|0001',
    locationId: 61,
    locationCode: 'SYN-Z01-R001',
    onHandQty: 2000,
    availableQty: 2000,
    blockedQty: 0,
    qualityStatusCode: 'NORMAL',
  }),
  balance({
    groupBy: 'LOCATION',
    lotId: 9002,
    lotNo: 'SYN-ITEM-A|1000|261201|SYN-P|0002',
    locationId: 62,
    locationCode: 'SYN-STAGING',
    onHandQty: 1000,
    availableQty: 0,
    blockedQty: 1000,
    qualityStatusCode: 'INSPECTION_PENDING',
  }),
];

const LOCATIONS = [
  {
    locationId: 61,
    warehouseId: 21,
    parentLocationId: null,
    locationCode: 'SYN-Z01-R001',
    locationName: '1열 1단',
    isActive: true,
  },
  {
    locationId: 62,
    warehouseId: 21,
    parentLocationId: null,
    locationCode: 'SYN-STAGING',
    locationName: '적치 대기',
    isActive: true,
  },
];

const pathOf = (request: Request): string => new URL(request.url).pathname;
const searchOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

interface Options {
  balanceCalls?: URLSearchParams[];
  identity?: PopIdentity;
  /** 라벨 재출력이 보낸 요청(LOT 조회 · 번호 찾기 · 발행 · 결과 보고) */
  sent?: Sent[];
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/mdm/warehouses',
    respond: () => jsonResponse({ items: WAREHOUSES, page: { total: 2 } }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개' }] }),
  },
  {
    match: (request) =>
      pathOf(request) === '/mdm/code-values' &&
      searchOf(request).get('codeGroupCode') === 'REISSUE_REASON',
    respond: () =>
      jsonResponse({
        items: [
          { codeValueId: 9, code: 'DAMAGED', codeName: '훼손', displayOrder: 1, isActive: true },
        ],
        page: { page: 1, size: 50, total: 1 },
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
            supportedDocumentTypeCodes: ['MATERIAL_LOT_LABEL', 'PRODUCTION_LOT_LABEL'],
          },
        ],
      }),
  },
  {
    /* 두 LOT 모두 자재 LOT — 공급사를 모르는 LOT 이라 번호 찾기는 404, LOT 조회 값으로 찍는다. */
    match: (request) => /^\/trace\/lots\/\d+$/u.test(pathOf(request)),
    respond: (request) => {
      const lotId = Number(pathOf(request).split('/').at(-1));
      const row = ITEM_A_LOTS.find((each) => each.lotId === lotId);
      options.sent?.push({ path: pathOf(request), search: searchOf(request), body: null });
      return jsonResponse({
        lot: {
          lotId,
          lotNo: row?.lotNo,
          lotTypeCode: 'MATERIAL',
          itemId: 701,
          initialQty: 1000,
          uomId: 5,
        },
        externalIdentifiers: [
          { identifierTypeCode: 'SUPPLIER_LOT', externalIdentifier: `SYN-SUP-LOT-${lotId}` },
        ],
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/logistics/material-lots/lookup',
    respond: (request) => {
      options.sent?.push({ path: pathOf(request), search: searchOf(request), body: null });
      return jsonResponse({ message: '없는 LOT' }, { status: 404 });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
    respond: async (request) => {
      const body = (await request.json()) as {
        documentTypeCode: string;
        targets: { targetId: number }[];
      };
      const targetId = body.targets[0]?.targetId ?? 0;
      options.sent?.push({ path: pathOf(request), search: searchOf(request), body });
      return jsonResponse(
        {
          items: [
            {
              documentIssueLogId: 7000 + targetId,
              documentTypeCode: body.documentTypeCode,
              issueSeq: 2,
              target: { targetTypeCode: 'LOT', targetId, displayName: 'SYN' },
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
      options.sent?.push({ path: 'report', search: searchOf(request), body: await request.json() });
      return jsonResponse({});
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [
          { codeValueId: 1, code: 'NORMAL', codeName: '정상', displayOrder: 1, isActive: true },
          {
            codeValueId: 2,
            code: 'INSPECTION_PENDING',
            codeName: '검사 대기',
            displayOrder: 2,
            isActive: true,
          },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === '/inventory/balances',
    respond: (request) => {
      const search = searchOf(request);
      options.balanceCalls?.push(search);
      const page = (items: unknown[], summary = SUMMARY) =>
        jsonResponse({
          summary,
          items,
          page: { page: 1, size: 20, total: items.length },
          expiryUnknownCount: 0,
        });

      if (search.get('groupBy') === 'ITEM') {
        const itemId = search.get('itemId');
        return page(
          itemId === null ? ITEM_ROWS : ITEM_ROWS.filter((row) => String(row.itemId) === itemId),
        );
      }
      if (search.get('locationId') === '62') {
        return page([ITEM_A_LOTS[1]], { ...SUMMARY, lotCount: 1, itemCount: 1 });
      }
      return page(search.get('itemId') === '701' ? ITEM_A_LOTS : []);
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/locations',
    respond: (request) => {
      const code = searchOf(request).get('locationCode');
      const items =
        code === null ? LOCATIONS : LOCATIONS.filter((row) => row.locationCode === code);
      return jsonResponse({ items, page: { total: items.length } });
    },
  },
  {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: (request) => {
      const lotNo = searchOf(request).get('lotNo');
      const lot = ITEM_A_LOTS.find((row) => row.lotNo === lotNo);
      return jsonResponse({
        items: lot === undefined ? [] : [{ lotId: lot.lotId, lotNo: lot.lotNo, itemId: 701 }],
        page: { total: lot === undefined ? 0 : 1 },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/items',
    respond: (request) => {
      const q = searchOf(request).get('q');
      const items = ITEM_ROWS.filter((row) => row.itemCode === q).map((row) => ({
        itemId: row.itemId,
        itemCode: row.itemCode,
        itemName: row.itemName,
      }));
      return jsonResponse({ items, page: { total: items.length } });
    },
  },
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <PopIdentityProvider value={options.identity ?? IDENTITY}>
      <PopStockInquiryScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: createStubFetch(routes(options)), route: '/pop/stock' },
  );

/** LOT 번호 칸 — 글자는 `|` 마디마다 나뉘어 그려진다(1024 에서 접히도록). 칸 전체 글로 찾는다. */
const findLotCell = (lotNo: string): Promise<HTMLElement> =>
  screen.findByText((_, element) => element?.tagName === 'TD' && element.textContent === lotNo);

const scan = async (user: ReturnType<typeof userEvent.setup>, value: string): Promise<void> => {
  await user.type(screen.getByLabelText(t.scan.label), `${value}{Enter}`);
};

/** 셸 인쇄 통로 — 보낸 라벨 글을 모은다. */
const shellPrints = (): string[] => {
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

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { pop?: unknown }).pop;
});

describe('P-06-02 재고 조회', () => {
  it('단말에 지정된 창고로 시작해 품목별 재고를 보인다', async () => {
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });

    expect(await screen.findByText('합성 품목 A')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.warehouse.label })).toHaveTextContent(
      'SYN-WH21 원자재 창고',
    );
    const first = balanceCalls[0];
    expect(first?.get('groupBy')).toBe('ITEM');
    expect(first?.get('warehouseId')).toBe('21');
    expect(first?.get('includeZero')).toBe('false');
    /* 보류 0 은 「—」, 단위는 코드. */
    const rowB = screen.getByText('합성 품목 B').closest('tr');
    expect(rowB).not.toBeNull();
    expect(within(rowB as HTMLElement).getByText(t.none)).toBeInTheDocument();
    expect(within(rowB as HTMLElement).getByText('EA')).toBeInTheDocument();
  });

  it('품목을 누르면 오른쪽에 그 품목의 LOT 과 위치, 품질 상태가 나온다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });

    await user.click(await screen.findByRole('button', { name: 'SYN-ITEM-A' }));

    expect(await findLotCell('SYN-ITEM-A|1000|261201|SYN-P|0001')).toBeInTheDocument();
    expect(screen.getByText('SYN-Z01-R001')).toBeInTheDocument();
    expect(screen.getByText('정상')).toBeInTheDocument();
    expect(screen.getByText('검사 대기')).toBeInTheDocument();
    expect(screen.getByText(t.summary.lots(2))).toBeInTheDocument();
    const detailCall = balanceCalls.find((call) => call.get('groupBy') === 'LOCATION');
    expect(detailCall?.get('itemId')).toBe('701');
    expect(detailCall?.get('warehouseId')).toBe('21');
  });

  it('LOT 번호를 스캔하면 그 품목으로 좁히고 그 LOT 줄을 표시한다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText('합성 품목 A');

    await scan(user, 'SYN-ITEM-A|1000|261201|SYN-P|0002');

    const lotCell = await findLotCell('SYN-ITEM-A|1000|261201|SYN-P|0002');
    expect(lotCell.closest('tr')).toHaveClass('is-selected');
    expect(screen.queryByText('합성 품목 B')).not.toBeInTheDocument();
    const chip = screen.getByRole('button', {
      name: `${t.filter.lot('SYN-ITEM-A|1000|261201|SYN-P|0002')} ${t.filter.clear}`,
    });

    await user.click(chip);
    expect(await screen.findByText('합성 품목 B')).toBeInTheDocument();
  });

  it('위치 코드를 스캔하면 위치별 보기로 옮겨 그 위치의 재고를 보인다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText('합성 품목 A');

    await scan(user, 'SYN-STAGING');

    expect(await screen.findByRole('tab', { name: t.views.location })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await findLotCell('SYN-ITEM-A|1000|261201|SYN-P|0002')).toBeInTheDocument();
    expect(screen.getByText(t.summary.items(1))).toBeInTheDocument();
    expect(screen.queryByText('1열 1단')).not.toBeInTheDocument();
  });

  it('품목코드를 스캔하면 그 품목으로 좁힌다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText('합성 품목 A');

    await scan(user, 'SYN-ITEM-B');

    expect(
      await screen.findByRole('button', {
        name: `${t.filter.item('SYN-ITEM-B')} ${t.filter.clear}`,
      }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('합성 품목 A')).not.toBeInTheDocument();
    });
  });

  it('맞는 것이 없으면 스캔 칸 아래에 알린다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText('합성 품목 A');

    await scan(user, 'NOPE-1');

    expect(await screen.findByText(t.scan.notFound('NOPE-1'))).toBeInTheDocument();
  });

  it('[재고 0 포함]을 켜면 0 인 품목까지 묻는다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });
    await screen.findByText('합성 품목 A');

    await user.click(screen.getByRole('checkbox', { name: t.includeZero }));

    await waitFor(() => {
      expect(balanceCalls.some((call) => call.get('includeZero') === 'true')).toBe(true);
    });
  });

  /* 라벨 재출력(사용자 결정 2026-12-10 · 시안 안 A) — 스캔한 LOT 은 처음부터 골라 둔다. */
  it('LOT 번호를 스캔하면 그 LOT 을 라벨 재출력 대상으로 골라 둔다', async () => {
    const user = userEvent.setup();
    renderScreen();
    await screen.findByText('합성 품목 A');

    expect(screen.getByRole('button', { name: history.bar.reprint })).toBeDisabled();

    await scan(user, 'SYN-ITEM-A|1000|261201|SYN-P|0002');

    expect(
      await screen.findByRole('checkbox', {
        name: t.detail.select('SYN-ITEM-A|1000|261201|SYN-P|0002'),
      }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('checkbox', { name: t.detail.select('SYN-ITEM-A|1000|261201|SYN-P|0001') }),
    ).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: history.bar.reprint })).toBeEnabled();
  });

  it('고른 LOT 의 라벨을 사유와 함께 한 장씩 다시 찍는다', async () => {
    const user = userEvent.setup();
    const printed = shellPrints();
    const sent: Sent[] = [];
    renderScreen({ sent });

    await user.click(await screen.findByRole('button', { name: 'SYN-ITEM-A' }));
    await user.click(await screen.findByRole('checkbox', { name: t.detail.selectAll }));
    await user.click(screen.getByRole('button', { name: history.bar.reprint }));

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(t.bar.target(2))).toBeInTheDocument();
    await user.click(await within(dialog).findByText('훼손'));
    await user.click(within(dialog).getByRole('button', { name: history.bar.reprint }));

    expect(await screen.findByText(history.result.printed(2))).toBeInTheDocument();
    expect(
      sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body),
    ).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 9001, lotId: 9001 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 9002, lotId: 9002 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
    ]);
    /* 공급사 묶음 라벨 값은 공장 · LOT 번호로 먼저 찾는다. */
    const lookup = sent.find((each) => each.path === '/logistics/material-lots/lookup');
    expect(lookup?.search.get('plantId')).toBe('1');
    expect(lookup?.search.get('lotNo')).toBe('SYN-ITEM-A|1000|261201|SYN-P|0001');
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
      { outcome: 'SUCCEEDED' },
    ]);
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('SYN-SUP-LOT-9001');
    expect(printed[1]).toContain('SYN-SUP-LOT-9002');
    /* 다 찍으면 고른 것을 비운다. */
    await waitFor(() => {
      expect(screen.getByRole('button', { name: history.bar.reprint })).toBeDisabled();
    });
  });

  it('창고가 지정되지 않은 단말이면 창고부터 고르게 한다', async () => {
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls, identity: { ...IDENTITY, warehouseId: null } });

    expect(await screen.findAllByText(t.empty.awaitingWarehouse)).not.toHaveLength(0);
    expect(balanceCalls).toHaveLength(0);
  });
});
