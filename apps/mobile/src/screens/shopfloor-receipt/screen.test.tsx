import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  itemTextsRoute,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { scanLikeDevice } from '../../test/scanner-keys';
import { resultTitle } from '../../test/result-title';
import { itemRoutes } from '../../test/master-routes';
import { runBackStep } from '../../patterns/back-step';
import { hasUnsavedWork } from '../../patterns/unsaved-guard';
import { signal } from '../../patterns/scan-feedback';
import { LIST_REFRESH_MS } from '../../patterns/list-refresh';
import { useWorkerSession } from '../../patterns/worker-session';
import { answerReceiptLookup } from './lookup-stub';
import { PROGRESS_KEY } from './progress';
import { ShopfloorReceiptScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
const held = vi.hoisted(() => ({ failWrite: null as string | null }));
const token = vi.hoisted(() => ({ value: null as string | null }));

vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    if (held.failWrite === key) {
      return Promise.reject(new Error('보관소가 가득 찼습니다'));
    }

    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const page = { page: 0, size: 200, total: 0 };

const REJECT_REASON = '취소(요청)된 출고입니다.';
const ISSUE_NO = 'GI-2026-000402';

interface Options {
  alreadyReceived?: boolean;
  cart?: { cartNo: number; goodsIssueNo: string | null };
  rejectReceipt?: boolean;
  seen?: Request[];
  issueQty?: number;
  receivedCheckUnreachable?: boolean;
  noReasonOptions?: boolean;
  reasonsPending?: boolean;
  sourceTypeCode?: string;
  issueStatusCode?: string;
  pickingSourceTypeCode?: string;
  asked?: string[];
  issueQueries?: string[];
  extra?: StubRoute[];
  lots?: { lotId: number; lotNo: string }[];
  byLot?: { goodsIssueId: number; goodsIssueNo: string; issuedAt: string }[];
  linesById?: Record<number, unknown[]>;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname.startsWith('/logistics/picking-carts/'),
    respond: () => jsonResponse(options.cart),
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/goods-issues',
    respond: (req) => {
      options.issueQueries?.push(new URL(req.url).search);

      if (new URL(req.url).searchParams.has('lotId')) {
        return jsonResponse({
          items: (options.byLot ?? []).map((each) => ({
            issueTypeCode: 'PRODUCTION',
            sourceDocumentTypeCode: 'PICKING_ORDER',
            sourceDocumentId: 300,
            sourceWarehouseId: 5,
            destinationTypeCode: 'LOCATION',
            destinationId: 42,
            statusCode: 'POSTED',
            ...each,
          })),
          page,
        });
      }

      return jsonResponse({
        items: [
          {
            goodsIssueId: 500,
            goodsIssueNo: ISSUE_NO,
            issueTypeCode: 'PRODUCTION',
            sourceDocumentTypeCode: options.sourceTypeCode ?? 'PICKING_ORDER',
            sourceDocumentId: 300,
            sourceWarehouseId: 5,
            issuedAt: '2026-09-07T09:00:00+09:00',
            statusCode: options.issueStatusCode ?? 'POSTED',
          },
          {
            goodsIssueId: 501,
            goodsIssueNo: SECOND_ISSUE_NO,
            issueTypeCode: 'PRODUCTION',
            sourceDocumentTypeCode: 'PICKING_ORDER',
            sourceDocumentId: 300,
            sourceWarehouseId: 5,
            issuedAt: '2026-09-07T10:00:00+09:00',
            statusCode: 'POSTED',
          },
        ],
        page,
      });
    },
  },
  {
    match: (req) => /\/logistics\/goods-issues\/\d+\/lines$/.test(new URL(req.url).pathname),
    respond: (req) =>
      jsonResponse({
        items: options.linesById?.[Number(new URL(req.url).pathname.split('/')[3])] ?? [
          {
            goodsIssueLineId: 1,
            goodsIssueId: 500,
            lineNo: 1,
            itemId: 100,
            lotId: 1000,
            issueQty: options.issueQty ?? 500,
            uomId: 9,
          },
        ],
        page,
      }),
  },
  {
    match: (req) => /\/logistics\/picking-orders\/\d+$/.test(new URL(req.url).pathname),
    respond: (req) => {
      options.asked?.push(new URL(req.url).pathname);

      return jsonResponse({
        pickingOrder: {
          pickingOrderId: 300,
          pickingOrderNo: 'PK-2026-000300',
          pickingTypeCode: 'MATERIAL',
          sourceDocumentTypeCode: options.pickingSourceTypeCode ?? 'MATERIAL_ISSUE_REQUEST',
          sourceDocumentId: 200,
          warehouseId: 5,
          statusCode: 'REGISTERED',
        },
        lines: [],
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () =>
      jsonResponse({
        items: [{ uomId: 9, uomCode: 'EA', uomName: '개', isActive: true }],
        page: { ...page, total: 1 },
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/equipments',
    respond: () =>
      jsonResponse({
        items: [
          {
            equipmentId: 7,
            plantId: 1,
            equipmentCode: 'EQ-01',
            equipmentName: '사출 1호',
            equipmentTypeCode: 'INJECTION',
            locationId: 55,
            statusCode: 'IN_SERVICE',
            calibrationRequired: false,
            isActive: true,
          },
          {
            equipmentId: 8,
            plantId: 1,
            equipmentCode: 'EQ-02',
            equipmentName: '조립 1호',
            equipmentTypeCode: 'ASSEMBLY',
            locationId: null,
            statusCode: 'IN_SERVICE',
            calibrationRequired: false,
            isActive: true,
          },
        ],
        page: { ...page, total: 2 },
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations/55',
    respond: () =>
      jsonResponse({
        location: {
          locationId: 55,
          warehouseId: 12,
          locationCode: 'HOP-01',
          locationName: '사출 1호 호퍼',
          aliasName: null,
          locationLevelCode: 'CELL',
          isLeaf: true,
          systemRoleCode: null,
          hasItemRestriction: false,
          isActive: true,
        },
        editability: {},
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/inventory/balances',
    respond: () =>
      jsonResponse({
        items: [
          {
            groupBy: 'LOT',
            itemId: 100,
            lotId: 4,
            lotNo: 'LOT-A',
            onHandQty: 120,
            reservedQty: 0,
            pickedQty: 0,
            blockedQty: 0,
            availableQty: 120,
            uomId: 9,
            ownershipTypeCode: 'OWN',
          },
          {
            groupBy: 'LOT',
            itemId: 100,
            lotId: 5,
            lotNo: 'LOT-B',
            onHandQty: 30,
            reservedQty: 0,
            pickedQty: 0,
            blockedQty: 0,
            availableQty: 30,
            uomId: 9,
            ownershipTypeCode: 'OWN',
          },
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations/42',
    respond: () =>
      jsonResponse({
        location: {
          locationId: 42,
          warehouseId: 12,
          locationCode: 'L1-STG',
          locationName: '사출 1호 라인사이드',
          aliasName: null,
          locationLevelCode: 'CELL',
          isLeaf: true,
          systemRoleCode: null,
          hasItemRestriction: false,
          isActive: true,
        },
        editability: {},
      }),
  },
  {
    match: (req) => /\/logistics\/material-issue-requests\/\d+$/.test(new URL(req.url).pathname),
    respond: (req) => {
      options.asked?.push(new URL(req.url).pathname);

      return jsonResponse({
        materialIssueRequest: {
          materialIssueRequestId: 200,
          issueRequestNo: 'MR-2026-000200',
          workOrderId: 700,
          destinationLocationId: 42,
          requiredAt: '2026-09-07T08:00:00+09:00',
          statusCode: 'REGISTERED',
          requestedBy: 900028,
        },
        lines: [],
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/shopfloor-receipts',
    respond: (req) => {
      if (req.method === 'POST') {
        options.seen?.push(req.clone());

        if (options.rejectReceipt === true) {
          return jsonResponse(
            {
              code: 'VALIDATION_FAILED',
              message: '입력값을 확인해 주세요.',
              errors: [{ scope: 'screen', code: 'INVALID', message: REJECT_REASON }],
            },
            { status: 400 },
          );
        }

        return jsonResponse({ shopfloorReceiptId: 900 }, { status: 201 });
      }

      if (options.receivedCheckUnreachable === true) {
        return jsonResponse(
          { code: 'SERVICE_UNAVAILABLE', message: '연결할 수 없습니다.', errors: [] },
          { status: 503 },
        );
      }

      return jsonResponse({
        items: options.alreadyReceived === true ? [{ shopfloorReceiptId: 900 }] : [],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) => {
      const lotNo = new URL(req.url).searchParams.get('lotNo');

      return jsonResponse({
        items: (options.lots ?? []).filter((each) => each.lotNo === lotNo),
        page,
      });
    },
  },
  {
    match: (req) => /^\/trace\/lots\/\d+$/.test(new URL(req.url).pathname),
    respond: (req) => {
      const id = Number(new URL(req.url).pathname.split('/').pop());

      return jsonResponse({
        lot: {
          lotId: id,
          lotNo:
            options.lots?.find((each) => each.lotId === id)?.lotNo ?? `FLOT-2026-0${String(id)}`,
        },
        externalIdentifiers: [],
        holds: [],
      });
    },
  },
  ...itemRoutes([{ itemId: 100, itemCode: 'RM-1001', itemName: '원자재', fifoPolicyCode: 'FEFO' }]),
  {
    match: (req) => new URL(req.url).pathname === '/mdm/code-values',
    respond: (req) => {
      if (new URL(req.url).searchParams.get('codeGroupCode') === 'INVENTORY_ADJUSTMENT_REASON') {
        return jsonResponse({
          items: [
            {
              code: 'HOPPER_MEASUREMENT',
              codeName: 'Hopper measurement',
              nameKo: '호퍼 실측',
              isActive: true,
              displayOrder: 1,
            },
          ],
          page,
        });
      }

      if (options.reasonsPending === true) {
        return new Promise<Response>(() => {});
      }

      return jsonResponse({
        items:
          options.noReasonOptions === true
            ? []
            : [
                {
                  code: 'TRANSPORT_DAMAGE',
                  codeName: 'Transport damage',
                  nameKo: '운반 중 파손',
                  isActive: true,
                  displayOrder: 1,
                },
              ],
        page,
      });
    },
  },
];

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '900028', workerName: '김철수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (options: Options = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <ShopfloorReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    {
      fetch: answerReceiptLookup(createStubFetch([...(options.extra ?? []), ...routes(options)])),
    },
  );

const scan = (code: string) => {
  const field = screen.getByLabelText(/자재 라벨 또는 출고번호/) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const closeLots = () => {
  screen.queryByRole('button', { name: 'LOT 팝업 닫기' })?.click();
};

const openItem = async (item = /RM-1001/) => {
  const rows = await screen.findAllByRole('button', { name: /입고 수량 보기$/ });
  const row = rows.find((each) => item.test(each.getAttribute('aria-label') ?? '')) ?? rows[0];
  row?.click();
  await screen.findByRole('dialog');
};

const showLot = async (lotNo: string, item?: RegExp) => {
  const label = new RegExp(`${lotNo} 입고 수량`);
  const shown = screen.queryByLabelText(label);
  if (shown !== null) return shown;

  closeLots();
  await openItem(item);
  const inPopup = () => document.querySelector(`.lot-popup [data-full-lot$="${lotNo}"]`);
  if (inPopup() === null) {
    const other = screen
      .getAllByRole('button', { name: /^(스캔|남음) \d+$/ })
      .find((each) => each.getAttribute('aria-pressed') === 'false');
    act(() => {
      other?.click();
    });
  }
  await waitFor(() => {
    expect(inPopup()).not.toBeNull();
  });
  return screen.queryByLabelText(label);
};

const receivedField = async (lotNo = 'FLOT-2026-01000'): Promise<HTMLElement> => {
  const shown = await showLot(lotNo);
  if (shown !== null) return shown;

  scan(lotNo);
  await waitFor(() => {
    expect(
      screen.queryByRole('dialog') === null ||
        screen.queryByLabelText(new RegExp(`${lotNo} 입고 수량`)) !== null,
    ).toBe(true);
  });
  const field = await showLot(lotNo);
  if (field === null) throw new Error(`${lotNo} 입고 수량 칸이 없습니다`);
  return field;
};

const confirmByLabel = async (lotNo = 'FLOT-2026-01000') => {
  await showLot(lotNo);
  closeLots();
  scan(lotNo);
  await screen.findByText(/확인했습니다$/);
};

const typeReceived = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  const field = await receivedField();
  await user.clear(field);
  await user.type(field, value);
  closeLots();
};

beforeEach(() => {
  token.value = null;
  held.failWrite = null;
  store.clear();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.mocked(signal).mockClear();
});

const OTHER_ISSUE_NO = 'GI-2026-000999';
const SECOND_ISSUE_NO = 'GI-2026-000403';

const doneRows = () => document.querySelectorAll("tr[data-done='true']");

describe('자재 입고 화면', () => {
  it('도착 위치가 404 면 연결을 확인하라고 말하지 않는다', async () => {
    mount({
      extra: [
        {
          match: (req) => new URL(req.url).pathname === '/mdm/locations/42',
          respond: () => jsonResponse({ message: 'not found' }, { status: 404 }),
        },
      ],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);

    expect(
      await screen.findByText(
        '도착 위치를 확인하지 못했습니다. 연결 문제가 아니므로 담당자에게 문의해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('도착 위치를 확인할 수 없습니다. 연결을 확인해 주세요.')).toBeNull();
  });

  it('도착 위치 조회가 끊기면 연결을 확인하라고 말한다', async () => {
    mount({
      extra: [
        {
          match: (req) => new URL(req.url).pathname === '/mdm/locations/42',
          respond: () => {
            throw new TypeError('Failed to fetch');
          },
        },
      ],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);

    expect(
      await screen.findByText('도착 위치를 확인할 수 없습니다. 연결을 확인해 주세요.'),
    ).toBeTruthy();
  });

  it('피킹지시 원천이 아니면 피킹지시를 부르지 않는다', async () => {
    const asked: string[] = [];
    mount({ sourceTypeCode: 'GOODS_RECEIPT', asked });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('자재 입고 대상이 아닌 출고 전표입니다')).toBeTruthy();
    expect(asked.some((url) => url.includes('/logistics/picking-orders/'))).toBe(false);
    expect(screen.queryByText(/기기 설정을 확인해 주세요/)).toBeNull();
  });

  it('출고 QR 을 대면 라인 축으로 전표를 찾는다', async () => {
    const issueQueries: string[] = [];
    mount({ issueQueries });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(`OMF-GIL|17|${ISSUE_NO}|1`);

    expect(await receivedField()).toBeTruthy();

    expect(issueQueries.some((query) => query.includes('goodsIssueLineId=17'))).toBe(true);
    expect(issueQueries.some((query) => query.includes('q='))).toBe(false);
  });

  it('출고번호를 직접 치면 예전처럼 번호 축으로 찾는다', async () => {
    const issueQueries: string[] = [];
    mount({ issueQueries });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await receivedField()).toBeTruthy();
    expect(issueQueries.some((query) => query.includes(`q=${ISSUE_NO}`))).toBe(true);
    expect(issueQueries.some((query) => query.includes('goodsIssueLineId='))).toBe(false);
  });

  it('출하 피킹에서 나온 출고면 자재 출고요청을 부르지 않는다', async () => {
    const asked: string[] = [];
    mount({ pickingSourceTypeCode: 'SHIPMENT_REQUEST', asked });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('자재 입고 대상이 아닌 출고 전표입니다')).toBeTruthy();
    expect(asked.some((url) => url.includes('/logistics/material-issue-requests/'))).toBe(false);
    expect(screen.queryByText(/기기 설정을 확인해 주세요/)).toBeNull();
  });

  it('피킹지시 원천이 아니면 입고 기록을 열지 않는다', async () => {
    mount({ sourceTypeCode: 'GOODS_RECEIPT' });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await screen.findByText('자재 입고 대상이 아닌 출고 전표입니다');

    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
  });

  describe('받을 출고 목록', () => {
    const terminalRoute = (warehouseId: number | null): StubRoute => ({
      match: (req) => new URL(req.url).pathname === '/mdm/terminals/55',
      respond: () =>
        jsonResponse({
          terminalId: 55,
          terminalCode: 'PDA-55',
          warehouseId,
          warehouseName: 'WH51',
        }),
    });
    const waitingIssue = (overrides: Record<string, unknown>) => ({
      goodsIssueId: 500,
      goodsIssueNo: ISSUE_NO,
      issueTypeCode: 'PRODUCTION',
      sourceDocumentTypeCode: 'PICKING_ORDER',
      sourceDocumentId: 300,
      sourceWarehouseId: 5,
      issuedAt: '2026-12-15T00:30:00Z',
      statusCode: 'POSTED',
      destinationTypeCode: 'LOCATION',
      destinationId: 42,
      destinationWarehouse: { warehouseId: 51, warehouseCode: 'WH51', warehouseName: '재공' },
      leadItem: { itemId: 100, itemCode: 'RM-1001', itemName: '원자재' },
      itemCount: 2,
      lotCount: 3,
      issueRequestNo: 'MIR-20261215-0001',
      workOrderNo: null,
      ...overrides,
    });
    const WO_DIRECT = waitingIssue({
      goodsIssueId: 501,
      goodsIssueNo: 'GI-2026-000501',
      issuedAt: '2026-12-15T02:00:00Z',
      destinationTypeCode: null,
      destinationId: null,
      destinationWarehouse: null,
      leadItem: { itemId: 101, itemCode: 'AD0303-00037', itemName: '부자재' },
      itemCount: 1,
      lotCount: 1,
      workOrderNo: 'WO-20261215-0002',
    });
    const OTHER_WAREHOUSE = waitingIssue({
      goodsIssueId: 502,
      goodsIssueNo: 'GI-2026-000502',
      destinationWarehouse: { warehouseId: 52, warehouseCode: 'WH52', warehouseName: '2행' },
    });
    const waitingRoute = (asked: URLSearchParams[]): StubRoute => ({
      match: (req) => {
        const query = new URL(req.url).searchParams;
        return (
          new URL(req.url).pathname === '/logistics/goods-issues' &&
          query.get('awaitingShopfloorReceiptOnly') === 'true' &&
          !query.has('lotId')
        );
      },
      respond: (req) => {
        const query = new URL(req.url).searchParams;
        asked.push(query);
        const items = query.has('destinationWarehouseId')
          ? [waitingIssue({})]
          : [waitingIssue({}), WO_DIRECT, OTHER_WAREHOUSE];

        return jsonResponse({ items, page: { ...page, total: items.length } });
      },
    });

    it.each([
      ['다른 창고로 보낸 출고는 받지 못하게 막는다', 52, true],
      ['이 창고로 보낸 출고는 받는다', 51, false],
    ])('%s', async (_, warehouseId, blocked) => {
      token.value = tokenFor(55);
      const sentTo: StubRoute = {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/goods-issues' &&
          new URL(req.url).searchParams.has('q'),
        respond: () =>
          jsonResponse({
            items: [
              waitingIssue({
                destinationWarehouse: {
                  warehouseId,
                  warehouseCode: `WH${String(warehouseId)}`,
                  warehouseName: '',
                },
              }),
            ],
            page,
          }),
      };
      mount({ extra: [terminalRoute(51), sentTo, waitingRoute([])] });
      await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
      scan(ISSUE_NO);

      if (blocked) {
        expect(await screen.findByText('WH52 창고로 보낸 자재입니다')).toBeTruthy();
        expect(screen.queryByRole('button', { name: '입고 확정' })).toBeNull();
        expect(signals()).toContain('reject');
      } else {
        expect(await screen.findByRole('button', { name: '입고 확정' })).toBeTruthy();
        expect(screen.queryByText(/창고로 보낸 자재입니다/)).toBeNull();
      }
    });

    it('창고가 지정된 단말이면 스캔 전에 그 창고로 받을 출고를 보이고, 줄을 누르면 그 전표를 연다', async () => {
      token.value = tokenFor(55);
      const asked: URLSearchParams[] = [];
      mount({ extra: [terminalRoute(51), waitingRoute(asked)] });

      const open = await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
      const mine = asked.find((query) => query.has('destinationWarehouseId'));
      expect(mine?.get('destinationWarehouseId')).toBe('51');

      const row = open.closest('tr') as HTMLElement;
      expect(row).toHaveTextContent('RM-1001');
      expect(row).toHaveTextContent('외 1종');
      expect(row).not.toHaveTextContent('/3');

      await userEvent.setup().click(row);

      expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
      expect(screen.queryByRole('button', { name: `${ISSUE_NO} 입고` })).toBeNull();
    });

    describe('피킹 요청마다 한 줄', () => {
      const ORDER_NO = 'MIR-20261215-0001';
      const order = (overrides: Record<string, unknown> = {}) => ({
        pickingOrderId: 300,
        pickingOrderNo: 'PK-300',
        issueRequestNo: ORDER_NO,
        statusCode: 'REGISTERED',
        itemCount: 18,
        issuedItemCount: 9,
        receivedItemCount: 5,
        leadItem: { itemId: 100, itemCode: 'RM-1001', itemName: '원자재' },
        planDate: '2026-12-31',
        toWarehouse: { warehouseId: 51, warehouseCode: 'WH51', warehouseName: '재공' },
        demandWorkOrders: [
          {
            workOrderId: 1,
            workOrderNo: 'WO-1',
            productionLine: {
              productionLineId: 1,
              lineCode: 'L1',
              lineName: 'FS-54x',
              nameVi: null,
            },
            item: { itemId: 9, itemCode: 'P-9', itemName: 'FS-540 BLACK', nameVi: null },
          },
        ],
        ...overrides,
      });
      const ordersRoute = (items: () => unknown[], asked: URLSearchParams[] = []): StubRoute => ({
        match: (req) => new URL(req.url).pathname === '/logistics/picking-orders',
        respond: (req) => {
          asked.push(new URL(req.url).searchParams);
          return jsonResponse({ items: items(), page });
        },
      });
      const issuesRoute = (items: () => unknown[]): StubRoute => ({
        match: waitingRoute([]).match,
        respond: () => jsonResponse({ items: items(), page }),
      });
      const SECOND = waitingIssue({
        goodsIssueId: 501,
        goodsIssueNo: SECOND_ISSUE_NO,
        issuedAt: '2026-12-15T02:00:00Z',
      });
      const openRequest = () => screen.findByRole('button', { name: `${ORDER_NO} 입고` });

      it('서버가 출고된 품목 수를 주면 그 수를 기준으로 진척을 보인다', async () => {
        token.value = tokenFor(55);
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [order({ sentItemCount: 8, sentReceivedItemCount: 1 })]),
            issuesRoute(() => [waitingIssue({}), SECOND]),
          ],
        });

        const row = (await openRequest()).closest('tr') as HTMLElement;
        expect(within(row).getByRole('img', { name: '입고 1/8' })).toBeTruthy();
        await userEvent.setup().click(row);
        expect(await screen.findByRole('img', { name: '입고 1/8' })).toBeTruthy();
      });

      it('창고코드와 생산라인으로 묶어 날짜가 빠른 순으로 보이고, 생산라인이 없는 요청은 맨 아래에 둔다', async () => {
        token.value = tokenFor(55);
        const ids = [300, 301, 302];
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [
              order({
                pickingOrderId: 301,
                demandWorkOrders: [],
                requiredAt: '2026-12-10T01:00:00Z',
              }),
              order({ requiredAt: '2026-12-18T01:00:00Z' }),
              order({ pickingOrderId: 302, requiredAt: '2026-12-17T01:00:00Z' }),
            ]),
            issuesRoute(() =>
              ids.map((sourceDocumentId, index) =>
                waitingIssue({
                  goodsIssueId: 500 + index,
                  goodsIssueNo: `GI-${String(sourceDocumentId)}`,
                  sourceDocumentId,
                }),
              ),
            ),
          ],
        });

        await waitFor(() => {
          expect(screen.getAllByRole('rowheader').map((each) => each.textContent)).toEqual([
            'WH51 FS-54x대기 2',
            'WH51 생산라인 미지정대기 1',
          ]);
        });
        const rows = screen.getAllByRole('button', { name: /^MIR-.* 입고$/ });
        expect(
          rows.map((each) => /\d\d-\d\d \(.\)/.exec(each.closest('tr')?.textContent ?? '')?.[0]),
        ).toEqual(['12-17 (목)', '12-18 (금)', '12-10 (목)']);
      });

      it('일부만 확인한 출고를 맨 위에 하던 작업으로 보이고, 누르면 이어서 입고한다', async () => {
        token.value = tokenFor(55);
        const saved = (goodsIssueId: number, workerNo: string) => ({
          goodsIssueId,
          workerNo,
          lines: [
            {
              goodsIssueLineId: 1,
              itemId: 100,
              lotId: 1000,
              issuedQty: 500,
              uomId: 1,
              receivedQty: '500',
              varianceReasonCode: '',
            },
          ],
          confirmedIds: [1],
          editedIds: [],
          places: [],
        });
        store.set(PROGRESS_KEY, JSON.stringify([saved(500, '900028'), saved(501, 'OTHER')]));
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [order({ requiredAt: '2026-12-18T01:00:00Z' })]),
            issuesRoute(() => [waitingIssue({ lotCount: 5 }), SECOND]),
          ],
        });

        const card = await screen.findByRole('region', { name: '하던 작업' });
        expect(card).toHaveTextContent('FS-540 BLACK');
        expect(card).toHaveTextContent('WH51 FS-54x');
        expect(card).toHaveTextContent('12-18 (금)');
        expect(card).toHaveTextContent('확인한 LOT 1/5');
        expect((await openRequest()).closest('tr')).toHaveAttribute('data-active', 'true');

        await userEvent.setup().click(within(card).getByRole('button', { name: '이어서 입고' }));
        expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
      });

      it('요청의 입고 진척을 보이고, 누르면 그 요청에서 나온 출고만 보이며 뒤로 가면 목록으로 돌아온다', async () => {
        token.value = tokenFor(55);
        const asked: URLSearchParams[] = [];
        const other = waitingIssue({
          goodsIssueId: 502,
          goodsIssueNo: 'GI-2026-000502',
          sourceDocumentId: 301,
        });
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(
              () => [
                order(),
                order({
                  pickingOrderId: 301,
                  issueRequestNo: 'MIR-20261215-0002',
                  demandWorkOrders: [],
                }),
              ],
              asked,
            ),
            issuesRoute(() => [waitingIssue({}), SECOND, other]),
          ],
        });

        const row = (await openRequest()).closest('tr') as HTMLElement;
        expect(row).toHaveTextContent('FS-540 BLACK');
        expect(row).toHaveTextContent('자재 18종');
        expect(row).toHaveTextContent('12-31 (목)');
        expect(row.closest('tbody')).toHaveTextContent('WH51 FS-54x');
        expect(within(row).getByRole('img', { name: '입고 5/18' })).toBeTruthy();
        expect(
          screen.getByRole('button', { name: 'MIR-20261215-0002 입고' }).closest('tbody'),
        ).toHaveTextContent('생산라인 미지정');
        expect(screen.getByRole('heading', { name: '입고 대기2' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^GI-/ })).toBeNull();
        expect(asked[0]?.get('shopfloorReceiptWaiting')).toBe('true');
        expect(asked[0]?.get('toWarehouseId')).toBe('51');

        await userEvent.setup().click(row);

        expect(await screen.findByRole('region', { name: 'FS-540 BLACK' })).toBeTruthy();
        expect(screen.getByRole('img', { name: '입고 5/18' })).toBeTruthy();
        expect(screen.getAllByRole('button', { name: /^GI-.* 입고$/ })).toHaveLength(2);
        expect(screen.queryByRole('button', { name: 'GI-2026-000502 입고' })).toBeNull();

        act(() => {
          runBackStep();
        });
        expect(await openRequest()).toBeTruthy();
      });

      it('제품명으로도 요청을 찾고, 한 출고에만 맞는 검색어로 찾아도 그 요청의 출고를 모두 보인다', async () => {
        token.value = tokenFor(55);
        const user = userEvent.setup();
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [order()]),
            issuesRoute(() => [
              waitingIssue({}),
              {
                ...SECOND,
                leadItem: { itemId: 101, itemCode: 'AD0303-00037', itemName: '부자재' },
              },
            ]),
          ],
        });
        await openRequest();
        await user.click(screen.getByRole('button', { name: '필터' }));
        const field = screen.getByRole('searchbox');
        await user.type(field, '540 black');
        expect(await openRequest()).toBeTruthy();

        await user.clear(field);
        await user.type(field, 'AD0303');
        await user.click(await openRequest());

        expect(await screen.findAllByRole('button', { name: /^GI-.* 입고$/ })).toHaveLength(2);
      });

      it('받을 출고가 한 건인 요청은 바로 입고 화면을 연다', async () => {
        token.value = tokenFor(55);
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [order()]),
            issuesRoute(() => [waitingIssue({})]),
          ],
        });

        await userEvent.setup().click(await openRequest());

        expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
      });

      it('연 요청의 출고에서 뒤로 가면 그 요청의 출고 목록으로 돌아온다', async () => {
        token.value = tokenFor(55);
        const user = userEvent.setup();
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [order()]),
            issuesRoute(() => [waitingIssue({}), SECOND]),
          ],
        });

        await user.click(await openRequest());
        await user.click(await screen.findByRole('button', { name: `${ISSUE_NO} 입고` }));
        await screen.findByRole('region', { name: ISSUE_NO });
        act(() => {
          runBackStep();
        });

        expect(await screen.findByRole('region', { name: 'FS-540 BLACK' })).toBeTruthy();
      });

      it('연 요청에서 받을 출고가 없어지면 목록으로 돌아온다', async () => {
        token.value = tokenFor(55);
        const runs: (() => void)[] = [];
        const start = window.setInterval.bind(window);
        vi.spyOn(window, 'setInterval').mockImplementation(((run: () => void, ms?: number) => {
          if (ms === 10_000) runs.push(run);
          return start(run, ms);
        }) as typeof window.setInterval);
        let left = true;
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => (left ? [order()] : [])),
            issuesRoute(() => (left ? [waitingIssue({}), SECOND] : [])),
          ],
        });
        await userEvent.setup().click(await openRequest());
        await screen.findByRole('region', { name: 'FS-540 BLACK' });

        left = false;
        act(() => {
          for (const run of runs) run();
        });

        expect(await screen.findByText('이 창고로 받을 자재가 없습니다')).toBeTruthy();
      });

      it('요청 목록에 없는 출고는 지금처럼 출고마다 보여 받을 수 있게 한다', async () => {
        token.value = tokenFor(55);
        mount({
          extra: [
            terminalRoute(51),
            ordersRoute(() => [order()]),
            issuesRoute(() => [
              waitingIssue({}),
              waitingIssue({
                goodsIssueId: 502,
                goodsIssueNo: 'GI-2026-000502',
                sourceDocumentId: 999,
              }),
            ]),
          ],
        });

        expect(await openRequest()).toBeTruthy();
        const rest = screen.getByRole('button', { name: 'GI-2026-000502 입고' }).closest('tr');
        expect(within(rest as HTMLElement).getByText('2')).toBeTruthy();
      });
    });

    describe('필터', () => {
      const LINE = (lineName: string) => [
        {
          workOrderId: 1,
          workOrderNo: 'WO-1',
          productionLine: { productionLineId: 1, lineCode: 'L1', lineName, nameVi: null },
        },
      ];
      const openList = async (asked: URLSearchParams[] = []) => {
        token.value = tokenFor(55);
        const first = waitingIssue({ demandWorkOrders: LINE('FS-54x') });
        const second = { ...WO_DIRECT, demandWorkOrders: LINE('RU-514') };
        const list: StubRoute = {
          match: waitingRoute([]).match,
          respond: (req) => {
            const query = new URL(req.url).searchParams;
            asked.push(query);
            const items = query.has('withLines')
              ? [
                  { ...first, lines: [{ itemId: 100 }, { itemId: 777 }] },
                  { ...second, lines: [{ itemId: 101 }] },
                ]
              : [first, second];
            return jsonResponse({ items, page: { ...page, total: 2 } });
          },
        };
        const names = itemTextsRoute((itemId) =>
          itemId === 777
            ? { itemId, itemCode: 'PIPE-777', itemName: '배관' }
            : { itemId, itemCode: `RM-${String(itemId)}`, itemName: '원자재' },
        );
        mount({ extra: [terminalRoute(51), names, list] });
        await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
      };
      const shown = () =>
        screen.queryAllByRole('button', { name: /^GI-.* 입고$/ }).map((each) => each.ariaLabel);
      const search = async (text: string) => {
        const user = userEvent.setup();
        await user.click(screen.getByRole('button', { name: '필터' }));
        await user.type(screen.getByRole('searchbox'), text);
      };

      it('생산라인 이름으로 찾고, 필터를 닫으면 모두 보인다', async () => {
        await openList();
        await search('ru-5');

        expect(shown()).toEqual(['GI-2026-000501 입고']);

        await userEvent.setup().click(screen.getByRole('button', { name: '필터' }));
        expect(shown()).toHaveLength(2);
      });

      it('목록에 이름이 나오지 않은 둘째 품목으로도 찾고, 검색하기 전에는 줄을 조회하지 않는다', async () => {
        const asked: URLSearchParams[] = [];
        await openList(asked);
        expect(asked.some((query) => query.has('withLines'))).toBe(false);

        await search('PIPE');

        await waitFor(() => {
          expect(shown()).toEqual([`${ISSUE_NO} 입고`]);
        });
      });

      it('검색 칸에 들어온 자재 라벨은 검색어로 쓰지 않고 스캔으로 처리한다', async () => {
        await openList();
        const user = userEvent.setup();
        await user.click(screen.getByRole('button', { name: '필터' }));
        await user.click(screen.getByRole('searchbox'));
        const label = 'RM-1001|300|261117|100330|0001';
        await user.paste(label);

        expect(
          await screen.findByText(`자재 라벨 또는 출고 전표를 찾을 수 없습니다 (${label})`),
        ).toBeTruthy();
      });

      it('맞는 자재가 없으면 없다고 알리고 필터는 남는다', async () => {
        await openList();
        await search('ZZZ');

        expect(await screen.findByText('검색된 품목이 없습니다')).toBeTruthy();
        expect(screen.getByRole('button', { name: '필터' })).toBeTruthy();
      });
    });

    describe('확인한 출고 한 번에 입고', () => {
      const LOTS = [1000, 1001, 2000, 3000, 3001].map((lotId) => ({
        lotId,
        lotNo: `BOX-${String(lotId)}`,
      }));
      const OWNER: Record<string, number> = {
        1000: 500,
        1001: 500,
        2000: 501,
        3000: 502,
        3001: 502,
      };
      const numberOf = (goodsIssueId: number) => `GI-BATCH-${String(goodsIssueId)}`;
      const batchRoutes = (
        answer: (goodsIssueId: number) => Response | Promise<Response>,
        sent: number[],
      ): StubRoute[] => {
        const received = new Set<number>();
        const all = [500, 501, 502].map((goodsIssueId, index) =>
          waitingIssue({
            goodsIssueId,
            goodsIssueNo: numberOf(goodsIssueId),
            itemCount: 1,
            lotCount: goodsIssueId === 501 ? 1 : 2,
            pickingCart:
              goodsIssueId === 501 ? null : { pickingCartId: index + 1, cartNo: index + 1 },
          }),
        );

        return [
          terminalRoute(51),
          {
            match: (req) =>
              req.method === 'GET' && new URL(req.url).pathname === '/logistics/goods-issues',
            respond: (req) => {
              const query = new URL(req.url).searchParams;
              const lotId = query.get('lotId');
              const q = query.get('q');
              const items = all.filter(
                (each) =>
                  !received.has(each.goodsIssueId) &&
                  (lotId === null || OWNER[lotId] === each.goodsIssueId) &&
                  (q === null || each.goodsIssueNo === q),
              );
              return jsonResponse({ items, page: { ...page, total: items.length } });
            },
          },
          {
            match: (req) =>
              req.method === 'POST' &&
              new URL(req.url).pathname === '/logistics/shopfloor-receipts',
            respond: async (req) => {
              const { goodsIssueId } = (await req.clone().json()) as { goodsIssueId: number };
              const response = await answer(goodsIssueId);
              sent.push(goodsIssueId);
              if (response.ok) received.add(goodsIssueId);
              return response;
            },
          },
        ];
      };
      const linesById = Object.fromEntries(
        [500, 501, 502].map((goodsIssueId) => [
          goodsIssueId,
          LOTS.filter((lot) => OWNER[lot.lotId] === goodsIssueId).map((lot, index) => ({
            goodsIssueLineId: lot.lotId,
            goodsIssueId,
            lineNo: index + 1,
            itemId: 100,
            lotId: lot.lotId,
            lotNo: lot.lotNo,
            issueQty: 10,
            uomId: 9,
          })),
        ]),
      );
      const accept = () =>
        jsonResponse({ shopfloorReceipt: { shopfloorReceiptId: 900 } }, { status: 201 });
      const openBatchScreen = async (
        answer: (goodsIssueId: number) => Response | Promise<Response> = accept,
      ) => {
        token.value = tokenFor(55);
        const sent: number[] = [];
        mount({ lots: LOTS, linesById, extra: batchRoutes(answer, sent) });
        await screen.findByRole('button', { name: `${numberOf(500)} 입고` });
        return { sent, user: userEvent.setup() };
      };
      const scanIn = async (goodsIssueId: number, ...lotNos: string[]) => {
        for (const lotNo of lotNos) {
          scan(lotNo);
          await screen.findByRole('region', { name: numberOf(goodsIssueId) });
          await waitFor(() => {
            const saved = JSON.parse(store.get(PROGRESS_KEY) ?? '[]') as {
              lines: { lotId: number }[];
            }[];
            expect(saved.flatMap((each) => each.lines.map((line) => line.lotId))).toContain(
              Number(lotNo.slice(4)),
            );
          });
        }
      };

      it('모두 확인한 출고가 한 건이면 지금처럼 그 출고만 확정한다', async () => {
        await openBatchScreen();
        await scanIn(502, 'BOX-3000');
        await scanIn(501, 'BOX-2000');

        expect(await screen.findByRole('button', { name: '입고 확정' })).toBeEnabled();
        expect(screen.queryByRole('button', { name: /^일괄 입고/ })).toBeNull();
      });

      it('방금 모두 스캔한 출고를 일부만 스캔한 옛 작업보다 먼저 하던 작업으로 보인다', async () => {
        await openBatchScreen();
        await scanIn(502, 'BOX-3000');
        await scanIn(500, 'BOX-1000', 'BOX-1001');
        act(() => {
          runBackStep();
        });

        const card = await screen.findByRole('region', { name: '하던 작업' });
        expect(card).toHaveTextContent('확인한 LOT 2/2');
      });

      it('모두 확인한 출고만 함께 입고하고 덜 확인한 출고는 남긴다', async () => {
        const { sent, user } = await openBatchScreen();
        await scanIn(502, 'BOX-3000');
        await scanIn(500, 'BOX-1000', 'BOX-1001');
        await scanIn(501, 'BOX-2000');

        await user.click(await screen.findByRole('button', { name: '일괄 입고 스캔 완료 2건' }));
        const dialog = await screen.findByRole('dialog', { name: '2건을 일괄 입고할까요?' });
        expect(within(dialog).getByRole('row', { name: '1번 대차 RM-1001 2/2' })).toBeTruthy();
        expect(within(dialog).getByRole('row', { name: '대차 없음 RM-1001 1/1' })).toBeTruthy();
        expect(within(dialog).getByText('LOT을 덜 확인한 1건은 목록에 남습니다.')).toBeTruthy();
        expect(sent).toEqual([]);

        await user.click(within(dialog).getByRole('button', { name: '일괄 입고' }));

        expect(await screen.findByText(resultTitle('출고 2건을 입고했습니다'))).toBeTruthy();
        expect(sent).toEqual([500, 501]);
        expect(await screen.findByRole('button', { name: `${numberOf(502)} 입고` })).toBeTruthy();
        expect(screen.queryByRole('button', { name: `${numberOf(500)} 입고` })).toBeNull();
        expect(screen.queryByRole('button', { name: /^일괄 입고/ })).toBeNull();
      });

      it('수량을 줄인 출고는 함께 입고하지 않는다', async () => {
        const { user } = await openBatchScreen();
        await scanIn(500, 'BOX-1000', 'BOX-1001');
        await scanIn(501, 'BOX-2000');
        await screen.findByRole('button', { name: '일괄 입고 스캔 완료 2건' });
        const field = await receivedField('BOX-2000');
        await user.clear(field);
        await user.type(field, '4');

        expect(await screen.findByRole('button', { name: '입고 확정' })).toBeDisabled();
        expect(screen.queryByRole('button', { name: /^일괄 입고/ })).toBeNull();
      });

      it('목록에서도 확인한 출고를 입고하고, 돌아가기를 누르면 아무것도 보내지 않는다', async () => {
        const { sent, user } = await openBatchScreen();
        await scanIn(500, 'BOX-1000', 'BOX-1001');
        await scanIn(501, 'BOX-2000');
        act(() => {
          runBackStep();
        });
        const button = await screen.findByRole('button', { name: '일괄 입고 스캔 완료 2건' });
        await screen.findByRole('button', { name: `${numberOf(502)} 입고` });
        await user.click(button);
        await user.click(await screen.findByRole('button', { name: '돌아가기' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(sent).toEqual([]);

        await user.click(button);
        await user.click(await screen.findByRole('button', { name: '일괄 입고' }));

        expect(await screen.findByText(resultTitle('출고 2건을 입고했습니다'))).toBeTruthy();
        expect(sent).toEqual([500, 501]);
        await waitFor(() => {
          expect(screen.queryByRole('button', { name: `${numberOf(500)} 입고` })).toBeNull();
        });
        expect(await screen.findByRole('button', { name: `${numberOf(502)} 입고` })).toBeTruthy();
      });

      it('일부가 거절되면 나머지는 입고하고 안 된 출고와 이유를 알린다', async () => {
        const reason = '취소된 출고입니다.';
        const { sent, user } = await openBatchScreen((goodsIssueId) =>
          goodsIssueId === 500
            ? jsonResponse(
                { errors: [{ scope: 'screen', code: 'INVALID', message: reason }] },
                { status: 400 },
              )
            : accept(),
        );
        await scanIn(500, 'BOX-1000', 'BOX-1001');
        await scanIn(501, 'BOX-2000');
        await user.click(await screen.findByRole('button', { name: '일괄 입고 스캔 완료 2건' }));
        await user.click(await screen.findByRole('button', { name: '일괄 입고' }));

        expect(await screen.findByText(resultTitle('1건은 입고하지 못했습니다'))).toBeTruthy();
        expect(
          screen.getByText(/1번 대차: 취소된 출고입니다\.\s+나머지 1건은 입고했습니다\./),
        ).toBeTruthy();
        expect(sent).toEqual([500, 501]);
        const row = (await screen.findByRole('button', { name: `${numberOf(500)} 입고` })).closest(
          'tr',
        ) as HTMLElement;
        expect(row).toHaveTextContent(`1번 대차: ${reason}`);
        expect(row).toHaveTextContent('2/2');
        expect(screen.queryByRole('button', { name: /^일괄 입고/ })).toBeNull();
      });

      it('보내는 중에 연결이 끊기면 못 보낸 출고는 전송 대기로 알린다', async () => {
        const { user } = await openBatchScreen(() => {
          throw new TypeError('Failed to fetch');
        });
        await scanIn(500, 'BOX-1000', 'BOX-1001');
        await scanIn(501, 'BOX-2000');
        await user.click(await screen.findByRole('button', { name: '일괄 입고 스캔 완료 2건' }));
        await user.click(await screen.findByRole('button', { name: '일괄 입고' }));

        expect(await screen.findByText(resultTitle('출고 2건 전송 대기'))).toBeTruthy();
        expect(await screen.findByRole('button', { name: `${numberOf(502)} 입고` })).toBeTruthy();
        expect(screen.queryByRole('button', { name: `${numberOf(500)} 입고` })).toBeNull();
      });
    });

    it('연결이 끊긴 채 받은 출고는 전송 대기로 알리고, 전송된 뒤에도 받을 자재 목록에 다시 나오지 않는다', async () => {
      token.value = tokenFor(55);
      const user = userEvent.setup();
      let connected = false;
      let askedAfterSend = false;
      const lostReceipt: StubRoute = {
        match: (req) =>
          req.method === 'POST' && new URL(req.url).pathname === '/logistics/shopfloor-receipts',
        respond: () => {
          if (!connected) throw new TypeError('Failed to fetch');
          return jsonResponse({ shopfloorReceipt: { shopfloorReceiptId: 900 } }, { status: 201 });
        },
      };
      const waiting = waitingRoute([]);
      mount({
        extra: [
          terminalRoute(51),
          {
            match: waiting.match,
            respond: (req) => {
              if (!connected) return waiting.respond(req);
              askedAfterSend = true;
              return jsonResponse({ items: [], page });
            },
          },
          lostReceipt,
        ],
      });
      await user.click(await screen.findByRole('button', { name: `${ISSUE_NO} 입고` }));
      await typeReceived(user, '500');
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      globalThis.dispatchEvent(new Event('offline'));
      expect(await screen.findByText('오프라인입니다')).toBeTruthy();
      await user.click(screen.getByRole('button', { name: '입고 확정' }));

      expect(await screen.findByText(resultTitle('RM-1001 500 EA 전송 대기'))).toBeTruthy();
      expect(screen.queryByText('오프라인입니다')).toBeNull();
      expect(await screen.findByRole('region', { name: '입고 대기' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: `${ISSUE_NO} 입고` })).toBeNull();

      connected = true;
      onLine.mockReturnValue(true);
      globalThis.dispatchEvent(new Event('online'));

      await waitFor(() => {
        expect(askedAfterSend).toBe(true);
      });
      expect(await screen.findByText('이 창고로 받을 자재가 없습니다')).toBeTruthy();
      expect(screen.queryByRole('button', { name: `${ISSUE_NO} 입고` })).toBeNull();
      expect(await screen.findByText(resultTitle('RM-1001 500 EA 전송 완료'))).toBeTruthy();
      expect(screen.queryByText('연결되면 자동 전송됩니다.')).toBeNull();
    });

    it('연결이 끊긴 채 확정해도 받아 둔 목록에서 확정한 출고만 빠진다', async () => {
      token.value = tokenFor(55);
      const user = userEvent.setup();
      let connected = true;
      mount({
        extra: [
          terminalRoute(51),
          {
            match: waitingRoute([]).match,
            respond: () => {
              if (!connected) throw new TypeError('Failed to fetch');
              return jsonResponse({
                items: [
                  waitingIssue({}),
                  waitingIssue({ goodsIssueId: 403, goodsIssueNo: SECOND_ISSUE_NO }),
                ],
                page,
              });
            },
          },
          {
            match: (req) =>
              req.method === 'POST' &&
              new URL(req.url).pathname === '/logistics/shopfloor-receipts',
            respond: () => {
              throw new TypeError('Failed to fetch');
            },
          },
        ],
      });
      await user.click(await screen.findByRole('button', { name: `${ISSUE_NO} 입고` }));
      await typeReceived(user, '500');
      connected = false;
      await user.click(screen.getByRole('button', { name: '입고 확정' }));
      await screen.findByText(resultTitle('RM-1001 500 EA 전송 대기'));

      expect(screen.getByRole('button', { name: `${SECOND_ISSUE_NO} 입고` })).toBeTruthy();
      expect(screen.queryByRole('button', { name: `${ISSUE_NO} 입고` })).toBeNull();
      expect(screen.getByRole('heading', { name: '입고 대기1' })).toBeTruthy();
    });

    it('전송 대기였던 입고를 서버가 거절하면 전송 완료로 알리지 않는다', async () => {
      token.value = tokenFor(55);
      const user = userEvent.setup();
      let connected = false;
      mount({
        extra: [
          terminalRoute(51),
          waitingRoute([]),
          {
            match: (req) =>
              req.method === 'POST' &&
              new URL(req.url).pathname === '/logistics/shopfloor-receipts',
            respond: () => {
              if (!connected) throw new TypeError('Failed to fetch');
              return jsonResponse(
                { code: 'VALIDATION_FAILED', message: '이미 받은 전표입니다.', errors: [] },
                { status: 400 },
              );
            },
          },
        ],
      });
      await user.click(await screen.findByRole('button', { name: `${ISSUE_NO} 입고` }));
      await typeReceived(user, '500');
      await user.click(screen.getByRole('button', { name: '입고 확정' }));
      await screen.findByText(resultTitle('RM-1001 500 EA 전송 대기'));

      connected = true;
      globalThis.dispatchEvent(new Event('online'));

      await waitFor(() => {
        expect(screen.queryByText(resultTitle('RM-1001 500 EA 전송 대기'))).toBeNull();
      });
      expect(screen.queryByText(resultTitle('RM-1001 500 EA 전송 완료'))).toBeNull();
    });

    it('받을 자재가 없을 때 기다리면 새로 출고된 자재가 스스로 나타난다', async () => {
      token.value = tokenFor(55);
      const runs: (() => void)[] = [];
      const start = window.setInterval.bind(window);
      vi.spyOn(window, 'setInterval').mockImplementation(((run: () => void, ms?: number) => {
        if (ms === LIST_REFRESH_MS) runs.push(run);
        return start(run, ms);
      }) as typeof window.setInterval);
      const server = { items: [] as unknown[] };
      const changing: StubRoute = {
        ...waitingRoute([]),
        respond: () => jsonResponse({ items: server.items, page }),
      };
      mount({ extra: [terminalRoute(51), changing] });
      expect(await screen.findByText('이 창고로 받을 자재가 없습니다')).toBeInTheDocument();

      server.items = [waitingIssue({})];
      act(() => {
        runs.at(-1)?.();
      });
      expect(await screen.findByRole('button', { name: `${ISSUE_NO} 입고` })).toBeInTheDocument();
    });

    it('이 단말 창고로 오는 출고만 묻고, 도착 위치 없이 작업지시로 바로 나간 출고는 보이지 않는다', async () => {
      token.value = tokenFor(55);
      const asked: URLSearchParams[] = [];
      mount({ extra: [terminalRoute(51), waitingRoute(asked)] });

      await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
      const rows = screen
        .getAllByRole('button', { name: /입고$/ })
        .map((button) => button.getAttribute('aria-label'));

      expect(rows).toEqual([`${ISSUE_NO} 입고`]);
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every((query) => query.get('destinationWarehouseId') === '51')).toBe(true);
    });

    it('받을 출고는 오래된 출고부터 생산라인과 요청 날짜로 묶어 보인다', async () => {
      token.value = tokenFor(55);
      const asked: URLSearchParams[] = [];
      mount({ extra: [terminalRoute(null), waitingRoute(asked)] });

      const older = await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
      const newer = screen.getByRole('button', { name: 'GI-2026-000501 입고' });

      expect(asked[0]?.get('sort')).toBe('issuedAt,asc');
      expect(older.compareDocumentPosition(newer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(older.closest('tbody')).toHaveTextContent(/생산라인 미지정요청 12-15/);
      expect(older.closest('tbody')).not.toHaveTextContent('MIR');
      expect(older.closest('tbody')).toHaveTextContent('3건');
      expect(older.closest('tbody')).not.toHaveTextContent('지남');
    });

    it('확인하다 나온 출고는 목록에 확인한 LOT 수를 보인다', async () => {
      token.value = tokenFor(55);
      mount({
        extra: [terminalRoute(51), waitingRoute([])],
        linesById: {
          500: [1000, 1001, 1002].map((lotId, index) => ({
            goodsIssueLineId: index + 1,
            goodsIssueId: 500,
            lineNo: index + 1,
            itemId: 100,
            lotId,
            issueQty: 5,
            uomId: 9,
          })),
        },
      });
      const row = async () =>
        (await screen.findByRole('button', { name: `${ISSUE_NO} 입고` })).closest('tr');
      expect(await row()).not.toHaveTextContent('스캔');
      scan(ISSUE_NO);
      await confirmByLabel();

      act(() => {
        expect(runBackStep()).toBe(true);
      });

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(await row()).toHaveTextContent('스캔 1/3');
    });

    it('창고가 없는 단말(공장 전체)이면 도착 창고를 묻지 않고 공장의 받을 출고를 모두 보인다(#2600)', async () => {
      token.value = tokenFor(55);
      const asked: URLSearchParams[] = [];
      mount({ extra: [terminalRoute(null), waitingRoute(asked)] });

      await screen.findByRole('button', { name: 'GI-2026-000502 입고' });
      const rows = screen
        .getAllByRole('button', { name: /입고$/ })
        .map((button) => button.getAttribute('aria-label'));

      expect(rows).toHaveLength(3);
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every((query) => !query.has('destinationWarehouseId'))).toBe(true);
    });

    it('단말 정보를 못 불러오면 받을 출고를 묻지 않는다', async () => {
      token.value = tokenFor(55);
      const asked: URLSearchParams[] = [];
      mount({
        extra: [
          {
            match: (req) => new URL(req.url).pathname === '/mdm/terminals/55',
            respond: () => new Response('{}', { status: 500 }),
          },
          waitingRoute(asked),
        ],
      });

      await screen.findByLabelText(/자재 라벨 또는 출고번호/);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      expect(asked).toHaveLength(0);
      expect(screen.queryByRole('region', { name: '입고 대기' })).toBeNull();
    });

    const PARTIAL = waitingIssue({
      goodsIssueId: 503,
      goodsIssueNo: 'GI-2026-000503',
      issuedAt: '2026-12-14T00:30:00Z',
      leadItem: { itemId: 101, itemCode: 'AD0303-00037', itemName: '부자재' },
      itemCount: 9,
      lotCount: 74,
    });
    const countsRoute = (counts: Record<string, number>): StubRoute => ({
      match: (req) => new URL(req.url).pathname === '/app/terminal-work-counts',
      respond: () => jsonResponse(counts),
    });
    const partialRoute = (asked: URLSearchParams[]): StubRoute => ({
      match: (req) => {
        const query = new URL(req.url).searchParams;
        return (
          new URL(req.url).pathname === '/logistics/goods-issues' &&
          query.get('partiallyReceivedOnly') === 'true' &&
          !query.has('lotId')
        );
      },
      respond: (req) => {
        asked.push(new URL(req.url).searchParams);
        return jsonResponse({ items: [PARTIAL], page: { ...page, total: 1 } });
      },
    });

    it('덜 받은 출고가 있으면 받을 출고와 함께 보이고, 일부 입고 표시와 누적 LOT 수를 적는다', async () => {
      token.value = tokenFor(55);
      const partialAsked: URLSearchParams[] = [];
      mount({
        extra: [
          terminalRoute(51),
          countsRoute({ shopfloorReceipt: 1, shopfloorReceiptPartial: 1 }),
          partialRoute(partialAsked),
          waitingRoute([]),
        ],
        linesById: {
          503: [
            { lotId: 1000, itemId: 101, receivedQty: 10, remainingQty: 0 },
            { lotId: 1001, itemId: 100, receivedQty: 150, remainingQty: 50 },
          ].map((line, index) => ({
            ...line,
            goodsIssueLineId: index + 1,
            goodsIssueId: 503,
            lineNo: index + 1,
            issueQty: line.receivedQty + line.remainingQty,
            uomId: 9,
          })),
        },
      });

      const partial = await screen.findByRole('button', { name: 'GI-2026-000503 입고' });
      const waiting = screen.getByRole('button', { name: `${ISSUE_NO} 입고` });

      expect(partial.closest('tr')).toHaveTextContent('일부 입고');
      await waitFor(() => {
        expect(partial.closest('tr')).toHaveTextContent('1/2');
      });
      expect(partial.closest('tr')).toHaveTextContent('AD0303-00037');
      expect(partial.closest('tr')).toHaveTextContent('외 8종');
      expect(waiting.closest('tr')).not.toHaveTextContent('일부 입고');
      expect(partialAsked[0]?.get('destinationWarehouseId')).toBe('51');
      expect(partialAsked[0]?.has('awaitingShopfloorReceiptOnly')).toBe(false);
    });

    describe('생산 창고로 오는 재고 이동', () => {
      const TRANSFER_NO = 'ST-2026-000071';
      const productionRoute = (warehouseTypeCode: string): StubRoute => ({
        match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
        respond: () =>
          jsonResponse({
            items: [
              {
                warehouseId: 51,
                plantId: 1,
                businessUnitId: 1,
                warehouseCode: 'S210',
                warehouseName: '생산창고',
                warehouseTypeCode,
                isActive: true,
              },
              {
                warehouseId: 61,
                plantId: 1,
                businessUnitId: 1,
                warehouseCode: 'S220',
                warehouseName: '다른 생산창고',
                warehouseTypeCode: 'PRODUCTION',
                isActive: true,
              },
            ],
            page,
          }),
      });
      const transferRoutes = (
        asked: URLSearchParams[],
        seen: Request[] = [],
        status = 200,
      ): StubRoute[] => [
        {
          match: (req) =>
            new URL(req.url).pathname === '/logistics/stock-transfers' && req.method === 'GET',
          respond: (req) => {
            asked.push(new URL(req.url).searchParams);
            if (status !== 200) return jsonResponse({ message: '' }, { status });

            return jsonResponse({
              items: [
                {
                  stockTransferId: 71,
                  stockTransferNo: TRANSFER_NO,
                  transferTypeCode: 'NORMAL',
                  fromBusinessUnitId: 1,
                  toBusinessUnitId: 1,
                  fromWarehouseId: 61,
                  toWarehouseId: 51,
                  requestedAt: '2026-12-15T01:00:00Z',
                  statusCode: 'IN_TRANSIT',
                  interPlant: false,
                },
              ],
              page,
            });
          },
        },
        {
          match: (req) => new URL(req.url).pathname === '/logistics/stock-transfers/71/lines',
          respond: () =>
            jsonResponse({
              items: [
                {
                  stockTransferLineId: 7101,
                  stockTransferId: 71,
                  lineNo: 1,
                  itemId: 100,
                  lotId: 4400,
                  requestedQty: 80,
                  shippedQty: 80,
                  receivedQty: 0,
                  uomId: 9,
                  fromLocationId: 3001,
                  toLocationId: 3951,
                },
              ],
              page,
            }),
        },
        {
          match: (req) => new URL(req.url).pathname === '/logistics/stock-transfers/71:arrive',
          respond: (req) => {
            seen.push(req.clone());
            return jsonResponse({ stockTransferId: 71 });
          },
        },
        {
          match: (req) =>
            new URL(req.url).pathname === '/mdm/locations' &&
            new URL(req.url).searchParams.get('locationLevelCode') === 'ZONE',
          respond: () =>
            jsonResponse({
              items: [
                {
                  locationId: 3951,
                  warehouseId: 51,
                  locationCode: 'S210-SYS-WHOLE',
                  locationName: '창고 전체',
                  systemRoleCode: 'WAREHOUSE_WHOLE',
                  locationLevelCode: 'ZONE',
                  isLeaf: true,
                  isActive: true,
                },
              ],
              page,
            }),
        },
      ];
      const scanWaiting = async (code: string) => {
        await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
        scan(code);
      };

      it('목록에는 보이지 않고, 받을 출고가 없는 LOT 을 스캔하면 그 이동을 바로 받는다', async () => {
        token.value = tokenFor(55);
        const user = userEvent.setup();
        const asked: URLSearchParams[] = [];
        const seen: Request[] = [];
        mount({
          lots: [{ lotId: 4400, lotNo: 'FLOT-2026-04400' }],
          extra: [
            terminalRoute(51),
            productionRoute('PRODUCTION'),
            waitingRoute([]),
            ...transferRoutes(asked, seen),
          ],
        });

        await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
        await waitFor(() => {
          expect(asked.length).toBeGreaterThan(0);
        });
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 50));
        });
        expect(screen.queryByText(/재고 이동/)).toBeNull();
        expect(screen.queryByRole('button', { name: `${TRANSFER_NO} 입고` })).toBeNull();
        expect(asked[0]?.get('toWarehouseId')).toBe('51');
        expect(asked[0]?.get('inTransitOnly')).toBe('true');

        await scanWaiting('FLOT-2026-04400');
        const submit = await screen.findByRole('button', { name: '이동 완료' });
        await waitFor(() => {
          expect(submit).toBeEnabled();
        });
        await user.click(submit);

        await waitFor(() => {
          expect(seen).toHaveLength(1);
        });
        const body = (await seen[0]?.json()) as {
          lines: { stockTransferLineId: number; receivedQty: number; toLocationId: number }[];
        };
        expect(body.lines).toMatchObject([
          { stockTransferLineId: 7101, receivedQty: 80, toLocationId: 3951 },
        ]);
        expect(seen[0]?.headers.get('X-Worker-No')).toBe('900028');
      });

      it('목록을 받은 뒤에 보내진 자재도 스캔하면 목록을 다시 받아 바로 받는다', async () => {
        token.value = tokenFor(55);
        const asked: URLSearchParams[] = [];
        const [list, ...rest] = transferRoutes(asked);
        if (list === undefined) throw new Error('missing route');
        mount({
          lots: [{ lotId: 4400, lotNo: 'FLOT-2026-04400' }],
          extra: [
            terminalRoute(51),
            productionRoute('PRODUCTION'),
            waitingRoute([]),
            {
              match: list.match,
              respond: (req) => {
                const response = list.respond(req);
                return asked.length === 1 ? jsonResponse({ items: [], page }) : response;
              },
            },
            ...rest,
          ],
        });

        await waitFor(() => {
          expect(asked).toHaveLength(1);
        });
        await scanWaiting('FLOT-2026-04400');

        expect(await screen.findByRole('button', { name: '이동 완료' })).toBeInTheDocument();
        expect(screen.queryByText('받을 자재 목록에 없는 LOT입니다')).toBeNull();
      });

      it('같은 LOT 에 받을 출고가 있으면 출고 전표를 먼저 연다', async () => {
        token.value = tokenFor(55);
        mount({
          lots: [{ lotId: 4400, lotNo: 'FLOT-2026-04400' }],
          byLot: [{ goodsIssueId: 500, goodsIssueNo: ISSUE_NO, issuedAt: '2026-12-15T00:00:00Z' }],
          extra: [
            terminalRoute(51),
            productionRoute('PRODUCTION'),
            waitingRoute([]),
            ...transferRoutes([]),
          ],
        });

        await scanWaiting('FLOT-2026-04400');

        expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
        expect(screen.queryByRole('button', { name: '이동 완료' })).toBeNull();
      });

      it('이동 목록을 못 불러오면 받을 자재에 없다고 단정하지 않는다', async () => {
        token.value = tokenFor(55);
        mount({
          lots: [{ lotId: 4400, lotNo: 'FLOT-2026-04400' }],
          extra: [
            terminalRoute(51),
            productionRoute('PRODUCTION'),
            waitingRoute([]),
            ...transferRoutes([], [], 503),
          ],
        });

        await scanWaiting('FLOT-2026-04400');

        expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
        expect(screen.queryByText('받을 자재 목록에 없는 LOT입니다')).toBeNull();
      });

      it('생산 창고가 아닌 기기는 재고 이동을 묻지 않는다', async () => {
        token.value = tokenFor(55);
        const asked: URLSearchParams[] = [];
        mount({
          extra: [
            terminalRoute(51),
            productionRoute('MATERIAL'),
            waitingRoute([]),
            ...transferRoutes(asked),
          ],
        });

        await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });
        expect(asked).toHaveLength(0);
      });
    });

    it('덜 받은 출고 건수를 알려 주지 않는 서버에는 덜 받은 출고를 묻지 않는다', async () => {
      token.value = tokenFor(55);
      const partialAsked: URLSearchParams[] = [];
      mount({
        extra: [
          terminalRoute(51),
          countsRoute({ shopfloorReceipt: 1 }),
          partialRoute(partialAsked),
          waitingRoute([]),
        ],
      });

      await screen.findByRole('button', { name: `${ISSUE_NO} 입고` });

      expect(partialAsked).toHaveLength(0);
      expect(screen.queryByRole('button', { name: 'GI-2026-000503 입고' })).toBeNull();
    });
  });

  it('스캔한 출고 전표의 라인을 보인다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(await receivedField()).toBeTruthy();
  });

  it('전표를 되돌리면 숫자판도 함께 접는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await user.click(await receivedField());
    expect(screen.getByRole('button', { name: '7' })).toBeTruthy();

    act(() => {
      runBackStep();
    });

    scan(ISSUE_NO);
    await screen.findByRole('region', { name: ISSUE_NO });

    expect(screen.queryByRole('button', { name: '7' })).toBeNull();
  });

  it('숫자판이 서면 아래를 비울 표시를 붙인다', async () => {
    const user = userEvent.setup();
    const { container } = mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);

    await user.click(await receivedField());

    expect(container.querySelector('.docked-pad-open')).not.toBeNull();
  });

  it('숫자판으로 출고 수량을 넘겨 적으면 까닭과 다음 걸음을 말한다', async () => {
    const user = userEvent.setup();
    mount({ issueQty: 12 });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);

    const field = await receivedField();
    await user.click(field);

    await user.click(await screen.findByRole('button', { name: '1' }));
    await user.click(screen.getByRole('button', { name: '3' }));

    expect((field as HTMLInputElement).value).toBe('13');
    expect(await screen.findByText('출고 수량(12)보다 많이 입고할 수 없습니다')).toBeTruthy();
    expect(await screen.findByText('출고 수량보다 많이 입고할 수 없습니다')).toBeTruthy();
    expect(await screen.findByText(/물류 전표 조회·취소/)).toBeTruthy();
    expect(await screen.findByText(/추가 출고 요청/)).toBeTruthy();
  });

  it('오프라인이면 출고분도 이 기기에서 한다고 알린다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mount();

    expect(await screen.findByText('오프라인입니다')).toBeTruthy();
  });

  it('연결돼 있으면 그 말을 하지 않는다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    expect(screen.queryByText('오프라인입니다')).toBeNull();
  });

  it('받은 수량은 출고 수량으로 채워져 있고, 줄마다 라벨을 스캔해 확인하면 확정할 수 있다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('품목 0/1')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();

    await confirmByLabel();

    expect(screen.getByText('RM-1001 확인했습니다')).toBeTruthy();
    expect(screen.getByText('품목 1/1')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeEnabled();
    expect(((await receivedField()) as HTMLInputElement).value).toBe('500');
    expect(signals()).toEqual(['confirm', 'confirm']);
    expect(screen.queryByText('호퍼 잔량')).toBeNull();
  });

  it('이미 확인한 라벨을 또 스캔하면 다시 세지 않고 알린다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);
    await confirmByLabel();

    scan('FLOT-2026-01000');

    expect(await screen.findByText('RM-1001 이미 확인했습니다')).toBeTruthy();
    expect(screen.getByText('품목 1/1')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('채워 둔 수량을 숫자판으로 고치면 첫 키가 덮어쓴다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);

    await user.click(await receivedField());
    await user.click(await screen.findByRole('button', { name: '4' }));
    await user.click(screen.getByRole('button', { name: '8' }));
    await user.click(screen.getByRole('button', { name: '0' }));

    expect(((await receivedField()) as HTMLInputElement).value).toBe('480');
  });

  it('목록은 품목 한 줄로 보이고, 품목을 누르면 LOT마다 입고 수량 칸이 나온다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await screen.findByText('품목 0/1');
    expect(screen.queryByLabelText(/FLOT-2026-01000 입고 수량/)).toBeNull();

    expect((await receivedField()).closest('td')).not.toBeNull();
  });

  it('카드에는 수량만 보이고, LOT에서 수량을 줄이면 카드에 부족을 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);

    const card = await screen.findByRole('region', { name: '입고 자재 확인' });
    expect(within(card).getByText('0/500')).toBeTruthy();
    expect(within(card).queryByRole('button')).toBeNull();
    expect(within(card).queryByText(/이번/)).toBeNull();

    await confirmByLabel();
    expect(within(card).getByText('500/500')).toBeTruthy();
    expect(within(card).getByText('이번 500 EA')).toBeTruthy();

    await typeReceived(user, '499');
    expect(within(card).getByText('499/500')).toBeTruthy();
    expect(within(card).getByRole('status')).toHaveTextContent('1 EA 부족합니다');
  });

  it('입고 수량을 숫자판으로 넣는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await user.click(await receivedField());
    await user.click(await screen.findByRole('button', { name: '5' }));
    await user.click(screen.getByRole('button', { name: '0' }));

    expect(((await receivedField()) as HTMLInputElement).value).toBe('50');
  });

  it('출고 수량보다 많이 받지 못한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '501');

    expect(await screen.findByText(/출고 수량\(500\)보다 많이 입고할 수 없습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
  });

  it('모자라면 사유를 선택 전에는 확정할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '480');

    expect(await screen.findByText('차이 20 부족')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: /차이 사유/ }));
    await user.click(screen.getByRole('option', { name: '운반 중 파손' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 확정' })).not.toBeDisabled();
    });
  });

  it('선택할 사유가 없으면 모자라도 확정할 수 있다', async () => {
    const user = userEvent.setup();
    mount({ noReasonOptions: true });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '480');

    expect(await screen.findByText('차이 20 부족')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: /차이 사유/ })).toBeNull();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 확정' })).not.toBeDisabled();
    });
  });

  it('사유 목록을 기다리는 동안에는 모자란 입고을 확정하지 않는다', async () => {
    const user = userEvent.setup();
    mount({ reasonsPending: true });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '480');

    expect(await screen.findByText('차이 20 부족')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
  });

  it('출고보다 많이 받으면 모자라다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '501');

    expect(await screen.findByText(/출고 수량\(500\)보다 많이 입고할 수 없습니다/)).toBeTruthy();
    expect(screen.queryByText(/부족/)).toBeNull();
    expect(screen.queryByRole('combobox', { name: /차이 사유/ })).toBeNull();
  });

  it('전량 받으면 사유 없이 확정한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 확정' })).not.toBeDisabled();
    });
    expect(screen.queryByText('차이 0 부족')).toBeNull();
  });

  it('이미 받은 출고 전표로 들어오면 그 사실을 말하고 막는다', async () => {
    mount({ alreadyReceived: true });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('이미 입고된 출고 전표입니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '입고 확정' })).toBeNull();
  });

  it('이미 받은 전표의 출고 QR 을 대면 오류만 보이고, 지울 작업이 없어 나갈 때 묻지 않는다 (omf-all-around#500)', async () => {
    mount({ alreadyReceived: true });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(`OMF-GIL|1|${ISSUE_NO}|1`);

    expect(await screen.findByText('이미 입고된 출고 전표입니다')).toBeTruthy();
    expect(screen.queryByText(/확인했습니다/)).toBeNull();
    expect(hasUnsavedWork()).toBe(false);
  });

  it('취소된 출고의 묶음 라벨은 받지 못하고, 다른 라벨을 바로 스캔할 수 있다', async () => {
    mount({ issueStatusCode: 'CANCELLED' });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(`OMF-GIB|1|${ISSUE_NO}|1`);

    expect(await screen.findByText('취소된 출고입니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '입고 확정' })).toBeNull();
    expect(hasUnsavedWork()).toBe(false);

    scan(SECOND_ISSUE_NO);
    expect(await screen.findByRole('button', { name: '입고 확정' })).toBeTruthy();
  });

  it('이미 받았는지 확인하지 못하면 그 사실을 밝히되 막지는 않는다', async () => {
    const user = userEvent.setup();
    mount({ receivedCheckUnreachable: true });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('이미 입고한 전표인지 확인하지 못했습니다')).toBeTruthy();

    await typeReceived(user, '500');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 확정' })).not.toBeDisabled();
    });
  });

  it('확인이 끝나면 확인하지 못했다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 확정' })).not.toBeDisabled();
    });
    expect(screen.queryByText('이미 입고한 전표인지 확인하지 못했습니다')).toBeNull();
  });

  it('작업지시 출고의 도착 위치가 없으면 위치 없이 받은 수량을 등록한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({
      seen,
      extra: [
        {
          match: (req) =>
            /\/logistics\/material-issue-requests\/\d+$/.test(new URL(req.url).pathname),
          respond: () =>
            jsonResponse({
              materialIssueRequest: {
                materialIssueRequestId: 200,
                workOrderId: 700,
                workOrderNo: 'WO-700',
                destinationLocationId: null,
              },
              lines: [],
            }),
        },
      ],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);
    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeInTheDocument();
    await typeReceived(user, '500');
    await user.click(screen.getByRole('button', { name: '입고 확정' }));
    expect(await screen.findByText(/입고 완료$/)).toBeInTheDocument();
    expect(seen).toHaveLength(1);
    const body = await seen[0]!.json();
    expect(body).toMatchObject({
      goodsIssueId: 500,
      workOrderId: 700,
      lines: [{ receivedQty: 500 }],
    });
    expect(body).not.toHaveProperty('destinationLocationId');
  });

  it('확정하면 작업지시와 도착 위치를 함께 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');
    await user.click(screen.getByRole('button', { name: '입고 확정' }));

    expect(await screen.findByText(/입고 완료$/)).toBeTruthy();

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as {
      goodsIssueId: number;
      workOrderId: number;
      destinationLocationId: number;
      lines: { receivedQty: number }[];
    };

    expect(body.goodsIssueId).toBe(500);
    expect(body.workOrderId).toBe(700);
    expect(body.destinationLocationId).toBe(42);
    expect(body.lines[0]?.receivedQty).toBe(500);
  });

  describe('여러 줄 중 한 줄의 수량을 지웠을 때', () => {
    const twoLines = [1000, 1001].map((lotId, index) => ({
      goodsIssueLineId: index + 1,
      goodsIssueId: 500,
      lineNo: index + 1,
      itemId: 100,
      lotId,
      issueQty: 500,
      uomId: 9,
    }));

    const openWithSecondCleared = async (
      user: ReturnType<typeof userEvent.setup>,
      options: Options = {},
    ): Promise<HTMLElement> => {
      mount({ linesById: { 500: twoLines }, ...options });
      await screen.findByLabelText(/자재 라벨 또는 출고번호/);
      scan(ISSUE_NO);
      await confirmByLabel('FLOT-2026-01000');
      scan('FLOT-2026-01001');
      expect(await screen.findByText('품목 1/1')).toBeTruthy();

      const field = await receivedField('FLOT-2026-01001');
      await user.clear(field);
      closeLots();
      return field;
    };

    it('확정을 막고 빈 칸이 있는 품목을 알리며, 확인한 품목으로 세지 않는다', async () => {
      const user = userEvent.setup();
      await openWithSecondCleared(user);

      expect(
        screen.getByText('RM-1001 입고 수량을 입력해 주세요. 받지 못했으면 0을 입력해 주세요.'),
      ).toBeTruthy();
      expect(screen.getByText('품목 0/1')).toBeTruthy();
      expect(screen.queryByText(/확인했습니다$/)).toBeNull();
      expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
    });

    it('빈 줄의 라벨을 스캔해도 확인한 것으로 알리지 않는다', async () => {
      const user = userEvent.setup();
      await openWithSecondCleared(user);
      vi.mocked(signal).mockClear();

      scan('FLOT-2026-01001');

      await waitFor(() => {
        expect(signals()).toEqual(['warn']);
      });
      expect(screen.getByText('품목 0/1')).toBeTruthy();
      expect(screen.queryByText(/확인했습니다$/)).toBeNull();
      expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
    });

    it('0 과 차이 사유를 넣으면 두 줄을 모두 보낸다', async () => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      await openWithSecondCleared(user, { seen });

      await user.type(await receivedField('FLOT-2026-01001'), '0');
      expect(screen.queryByText(/RM-1001 입고 수량을 입력해 주세요/)).toBeNull();
      await user.click(screen.getByRole('combobox', { name: /차이 사유/ }));
      await user.click(screen.getByRole('option', { name: '운반 중 파손' }));
      await user.click(screen.getByRole('button', { name: '입고 확정' }));

      expect(await screen.findByText('받지 못한 자재가 있습니다')).toBeTruthy();
      expect(screen.getByText('입고 확정은 한 번만 할 수 있습니다.')).toBeTruthy();
      expect(seen).toHaveLength(0);
      await user.click(screen.getByRole('button', { name: '이대로 입고 확정' }));

      expect(await screen.findByText(/입고 완료$/)).toBeTruthy();
      expect(seen).toHaveLength(1);
      expect(await seen[0]?.json()).toMatchObject({
        lines: [
          { goodsIssueLineId: 1, receivedQty: 500, varianceReasonCode: null },
          { goodsIssueLineId: 2, receivedQty: 0 },
        ],
      });
    });
  });

  it('연타해도 한 건만 담는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');

    const button = screen.getByRole('button', { name: '입고 확정' });
    button.click();
    button.click();
    button.click();

    expect(await screen.findByText(/입고 완료$/)).toBeTruthy();

    const keys = new Set(seen.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });

  it('단말 보관소가 거절하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '입고 확정' }));

    expect(await screen.findByText('입고를 저장하지 못했습니다')).toBeTruthy();
  });

  it('서버가 되돌리면 되돌아왔다고 말한다', async () => {
    const user = userEvent.setup();
    mount({ rejectReceipt: true });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');
    await user.click(screen.getByRole('button', { name: '입고 확정' }));

    expect((await screen.findByText('입고를 전송하지 못했습니다')).textContent).toContain(
      REJECT_REASON,
    );
  });
  it('받는 중에 모르는 라벨을 읽으면 하던 출고에 그대로 머물며 알린다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);
    await screen.findByRole('region', { name: ISSUE_NO });

    scan(OTHER_ISSUE_NO);

    expect(
      await screen.findByText(`자재 라벨 또는 출고 전표를 찾을 수 없습니다 (${OTHER_ISSUE_NO})`),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(signals()).toContain('reject');
  });

  it('찾지 못한 라벨의 안내에서 뒤로 가면 화면을 나가지 않고 처음으로 돌아간다', async () => {
    mount();
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(OTHER_ISSUE_NO);
    await screen.findByText(`자재 라벨 또는 출고 전표를 찾을 수 없습니다 (${OTHER_ISSUE_NO})`);

    act(() => {
      expect(runBackStep()).toBe(true);
    });

    expect(screen.queryByText(/찾을 수 없습니다/)).toBeNull();
    expect(runBackStep()).toBe(false);
  });
});

const replenishmentRequest = (seen?: Request[], putawayTaskIds: number[] = []): StubRoute[] => [
  {
    match: (req) => /\/logistics\/material-issue-requests\/\d+$/.test(new URL(req.url).pathname),
    respond: () =>
      jsonResponse({
        materialIssueRequest: {
          materialIssueRequestId: 200,
          issueRequestNo: 'MIR-2026-000777',
          workOrderId: null,
          destinationLocationId: 42,
          statusCode: 'REGISTERED',
          requestTypeCode: 'REPLENISHMENT',
          replenishmentOriginCode: 'DIRECT',
        },
        lines: [],
      }),
  },
  {
    match: (req) =>
      req.method === 'POST' && new URL(req.url).pathname === '/logistics/shopfloor-receipts',
    respond: (req) => {
      seen?.push(req.clone());
      return jsonResponse(
        {
          shopfloorReceipt: {
            shopfloorReceiptId: 901,
            shopfloorReceiptNo: 'SR-2026-000901',
            goodsIssueId: 500,
            workOrderId: null,
            destinationLocationId: 42,
            receivedAt: '2026-11-05T09:00:00+07:00',
            statusCode: 'RECEIVED',
            putawayTaskIds,
          },
          lines: [],
        },
        { status: 201 },
      );
    },
  },
];

describe('자재 입고 화면 — 창고 보충 출고(004)', () => {
  it('US2-6 창고 보충 출고를 대면 W/O 없이 열리고 목록 아래에 전표 정보를 붙이지 않는다', async () => {
    mount({ extra: replenishmentRequest() });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await receivedField()).toBeTruthy();
    expect(screen.queryByText('창고 보충')).toBeNull();
    expect(screen.queryByText('요청 MIR-2026-000777')).toBeNull();
    expect(screen.queryByText('자재 입고 대상이 아닌 출고 전표입니다')).toBeNull();
  });

  it('US2-6 창고 보충 확정은 workOrderId 없이 도착 위치로 보내고, 적치 지시가 생기면 그 수를 알린다(US6-2)', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ extra: replenishmentRequest(seen, [61, 62]) });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '500');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 확정' })).not.toBeDisabled();
    });
    await user.click(screen.getByRole('button', { name: '입고 확정' }));

    expect(await screen.findByText(/적치 대기로 입고$/)).toBeTruthy();

    const body = (await seen[0]?.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('workOrderId');
    expect(body.destinationLocationId).toBe(42);
  });

  it('W/O 출고도 창고 보충도 아니면 지금처럼 막는다', async () => {
    mount({ pickingSourceTypeCode: 'SHIPMENT_ORDER' });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('자재 입고 대상이 아닌 출고 전표입니다')).toBeTruthy();
  });
});

describe('자재 입고 — LOT을 스캔한 뒤 위치를 스캔해 적치', () => {
  const LOT_1 = 'FLOT-2026-01000';
  const LOT_2 = 'FLOT-2026-01001';
  const LOT_3 = 'FLOT-2026-01002';
  const SCAN_LOCATION = '위치 라벨을 스캔해 주세요';

  const locationOf = (over: Record<string, unknown>) => ({
    locationId: 71,
    warehouseId: 12,
    locationCode: 'WH-L01',
    locationName: 'WH-L01',
    aliasName: 'A1.2',
    locationLevelCode: 'LEVEL',
    isLeaf: true,
    isActive: true,
    systemRoleCode: null,
    hasItemRestriction: true,
    itemRestricted: false,
    ...over,
  });

  const LOCATIONS = [
    locationOf({}),
    locationOf({ locationId: 72, locationCode: 'WH-L02', aliasName: 'A2.1' }),
    locationOf({ locationId: 73, locationCode: 'OTHER-L01', warehouseId: 99 }),
    locationOf({ locationId: 74, locationCode: 'WH-ZONE', isLeaf: false }),
    locationOf({ locationId: 75, locationCode: 'WH-STG', systemRoleCode: 'PUTAWAY_STAGING' }),
    locationOf({ locationId: 76, locationCode: 'WH-NEW', hasItemRestriction: false }),
    locationOf({
      locationId: 77,
      locationCode: 'WH-ONLY',
      hasItemRestriction: false,
      itemRestricted: true,
    }),
  ];

  const lineOf = (goodsIssueLineId: number, lotId: number) => ({
    goodsIssueLineId,
    goodsIssueId: 500,
    lineNo: goodsIssueLineId,
    itemId: 100,
    lotId,
    issueQty: 500,
    uomId: 9,
  });

  interface PlaceOptions {
    inTransit?: boolean;
    systemRoleCode?: string;
    answers?: ((body: { lines: Record<string, unknown>[] }) => Response)[];
  }

  const received = (body: { lines: Record<string, unknown>[] }): Response =>
    jsonResponse(
      {
        shopfloorReceipt: {
          shopfloorReceiptId: 901,
          putawayTaskIds: body.lines
            .filter((line) => line.putawayLocationId === undefined)
            .map((_, index) => 61 + index),
        },
        lines: [],
      },
      { status: 201 },
    );

  const placeRoutes = (seen: Record<string, unknown>[][], options: PlaceOptions): StubRoute[] => [
    {
      match: (req) =>
        new URL(req.url).pathname === '/logistics/goods-issues' &&
        new URL(req.url).searchParams.has('q'),
      respond: () =>
        jsonResponse({
          items: [
            {
              goodsIssueId: 500,
              goodsIssueNo: ISSUE_NO,
              issueTypeCode: 'PRODUCTION',
              sourceDocumentTypeCode: 'PICKING_ORDER',
              sourceDocumentId: 300,
              sourceWarehouseId: 5,
              issuedAt: '2026-09-07T09:00:00+09:00',
              statusCode: 'POSTED',
              inTransit: options.inTransit ?? true,
            },
          ],
          page,
        }),
    },
    {
      match: (req) => new URL(req.url).pathname === '/mdm/locations/42',
      respond: () =>
        jsonResponse({
          location: locationOf({
            locationId: 42,
            locationCode: 'SYS-42',
            aliasName: null,
            systemRoleCode: options.systemRoleCode ?? 'PUTAWAY_STAGING',
          }),
          editability: {},
        }),
    },
    {
      match: (req) => new URL(req.url).pathname === '/mdm/locations',
      respond: (req) => {
        const code = new URL(req.url).searchParams.get('locationCode');
        return jsonResponse({
          items: LOCATIONS.filter((each) => each.locationCode === code),
          page,
        });
      },
    },
    {
      match: (req) => /^\/mdm\/locations\/\d+\/items$/.test(new URL(req.url).pathname),
      respond: () => jsonResponse({ items: [{ itemId: 100, itemCode: 'RM-1001' }] }),
    },
    {
      match: (req) =>
        req.method === 'POST' && new URL(req.url).pathname === '/logistics/shopfloor-receipts',
      respond: async (req) => {
        const body = (await req.clone().json()) as { lines: Record<string, unknown>[] };
        const answer = options.answers?.[seen.length] ?? received;
        seen.push(body.lines);
        return answer(body);
      },
    },
    ...replenishmentRequest(),
  ];

  const openIssue = async (options: PlaceOptions = {}) => {
    const seen: Record<string, unknown>[][] = [];
    mount({
      extra: placeRoutes(seen, options),
      linesById: { 500: [lineOf(1, 1000), lineOf(2, 1001), lineOf(3, 1002)] },
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);
    await showLot(LOT_3);

    return { seen, user: userEvent.setup() };
  };

  const openPlaceable = async (options: PlaceOptions = {}) => {
    const opened = await openIssue(options);
    await screen.findByRole('columnheader', { name: '위치' });

    return opened;
  };

  const scanLots = async (...lotNos: string[]) => {
    for (const [index, lotNo] of lotNos.entries()) {
      scan(lotNo);
      await screen.findByText(`위치를 지정할 LOT ${String(index + 1)}개`);
    }
  };

  const submit = async (user: ReturnType<typeof userEvent.setup>) => {
    const button = screen.getByRole('button', { name: '입고 확정' });
    await waitFor(() => {
      expect(button).not.toBeDisabled();
    });
    await user.click(button);
  };

  const refuseWith = (status: number, index: number, name: string, code: string) => (): Response =>
    jsonResponse(
      {
        errors: [{ scope: 'field', field: `lines[${String(index)}].${name}`, code, message: code }],
      },
      { status },
    );

  it('LOT 여러 개를 스캔하고 위치를 스캔하면 앞서 스캔한 LOT이 모두 그 위치로 입고된다', async () => {
    const { seen, user } = await openPlaceable();

    await scanLots(LOT_1, LOT_2);
    scan('WH-L01');
    expect(await screen.findByText('A1.2 위치로 지정했습니다')).toBeTruthy();

    await scanLots(LOT_3);
    scan('WH-L02');
    expect(await screen.findByText('A2.1 위치로 지정했습니다')).toBeTruthy();

    await submit(user);

    expect(await screen.findByText('입고 및 적치 완료')).toBeTruthy();
    expect(seen[0]?.map((line) => line.putawayLocationId)).toEqual([71, 71, 72]);
    expect(seen[0]?.some((line) => 'confirmUndesignated' in line)).toBe(false);
  });

  it('위치를 지정하지 않으면 지금처럼 적치 대기로 입고한다', async () => {
    const { seen, user } = await openPlaceable();
    await scanLots(LOT_1, LOT_2, LOT_3);

    await submit(user);

    expect(await screen.findByText('적치 대기로 입고')).toBeTruthy();
    expect(seen[0]?.some((line) => 'putawayLocationId' in line)).toBe(false);
  });

  it('일부만 위치를 지정했으면 나머지가 적치 대기로 들어간다고 확인을 받는다', async () => {
    const { seen, user } = await openPlaceable();
    await scanLots(LOT_1, LOT_2);
    scan('WH-L01');
    await screen.findByText('A1.2 위치로 지정했습니다');
    await scanLots(LOT_3);

    await submit(user);
    const dialog = await screen.findByRole('dialog', { name: '위치가 없는 자재 1건' });
    expect(seen).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: '입고 확정' }));

    expect(await screen.findByText('적치 완료 2건, 적치 대기 1건')).toBeTruthy();
    expect(seen[0]?.map((line) => line.putawayLocationId)).toEqual([71, 71, undefined]);
  });

  it('LOT을 다시 스캔하면 위치를 바꿀 수 있다', async () => {
    const { seen, user } = await openPlaceable();
    await scanLots(LOT_1, LOT_2, LOT_3);
    scan('WH-L01');
    await screen.findByText('A1.2 위치로 지정했습니다');

    await scanLots(LOT_2);
    scan('WH-L02');
    await screen.findByText('A2.1 위치로 지정했습니다');
    await submit(user);

    await screen.findByText('입고 및 적치 완료');
    expect(seen[0]?.map((line) => line.putawayLocationId)).toEqual([71, 72, 71]);
  });

  it('위치를 지정한 LOT을 다시 스캔하면 지정이 풀려 적치 대기로 돌아간다', async () => {
    const { user } = await openPlaceable();
    await scanLots(LOT_1, LOT_2, LOT_3);
    scan('WH-L01');
    await screen.findByText('A1.2 위치로 지정했습니다');

    await scanLots(LOT_2);
    await submit(user);

    expect(await screen.findByRole('dialog', { name: '위치가 없는 자재 1건' })).toBeTruthy();
  });

  it('받은 수량이 0인 LOT에는 위치를 보내지 않는다', async () => {
    const { seen, user } = await openPlaceable();
    await scanLots(LOT_1, LOT_2, LOT_3);
    scan('WH-L01');
    await screen.findByText('A1.2 위치로 지정했습니다');

    await typeReceived(user, '0');
    await user.click(await screen.findByRole('combobox', { name: /차이 사유/ }));
    await user.click(await screen.findByRole('option', { name: '운반 중 파손' }));
    await submit(user);
    await user.click(await screen.findByRole('button', { name: '이대로 입고 확정' }));

    await screen.findByText('입고 및 적치 완료');
    expect(seen[0]?.map((line) => line.putawayLocationId)).toEqual([undefined, 71, 71]);
  });

  it.each([
    ['OTHER-L01', '이 창고의 위치가 아닙니다'],
    ['WH-STG', '적치 대기 위치에는 적치할 수 없습니다'],
    ['WH-ZONE', '구역이나 랙이 아닌 최하위 위치를 스캔해 주세요'],
    ['WH-ONLY', '이 위치는 지정 품목만 적치할 수 있습니다'],
  ])('%s 위치는 지정하지 않고 까닭을 알린다', async (code, reason) => {
    await openPlaceable();
    await scanLots(LOT_1);

    scan(code);

    expect(await screen.findByText(reason)).toBeTruthy();
    expect(signals().at(-1)).toBe('reject');
    expect(screen.queryByText(/위치로 지정했습니다/)).toBeNull();
  });

  it('LOT보다 위치를 먼저 스캔하면 LOT부터 스캔하라고 알린다', async () => {
    await openPlaceable();

    scan('WH-L01');

    expect(await screen.findByText('자재 라벨을 먼저 스캔해 주세요')).toBeTruthy();
  });

  it('위치도 이 전표의 LOT도 아닌 모르는 라벨이면 하던 전표에 머물며 알린다', async () => {
    await openPlaceable();
    await scanLots(LOT_1);

    scan(OTHER_ISSUE_NO);

    expect(await screen.findByText(/출고 전표를 찾을 수 없습니다/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeTruthy();
  });

  it('지정 위치가 아니면 확인을 받고, 확인한 LOT만 확인했다고 보낸다', async () => {
    const { seen, user } = await openPlaceable();
    await scanLots(LOT_1, LOT_2);
    scan('WH-NEW');
    const dialog = await screen.findByRole('dialog', { name: '지정 위치가 아닙니다' });
    await user.click(within(dialog).getByRole('button', { name: '이 위치에 적치' }));
    await screen.findByText('A1.2 위치로 지정했습니다');
    await scanLots(LOT_3);
    scan('WH-L02');
    await screen.findByText('A2.1 위치로 지정했습니다');

    await submit(user);

    await screen.findByText('입고 및 적치 완료');
    expect(seen[0]?.map((line) => line.confirmUndesignated)).toEqual([true, true, undefined]);
  });

  it('지정 위치 확인을 취소하면 위치를 지정하지 않고 다시 스캔을 기다린다', async () => {
    const { user } = await openPlaceable();
    await scanLots(LOT_1);
    scan('WH-NEW');
    await screen.findByRole('dialog', { name: '지정 위치가 아닙니다' });

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(await screen.findByText(SCAN_LOCATION)).toBeTruthy();
    expect(screen.getByText('위치를 지정할 LOT 1개')).toBeTruthy();
  });

  it('입고 확정에서 미지정 위치로 되돌아오면 입력을 지우지 않고 확인을 받아 다시 보낸다', async () => {
    const { seen, user } = await openPlaceable({
      answers: [refuseWith(409, 0, 'confirmUndesignated', 'UNDESIGNATED_NEEDS_CONFIRM')],
    });
    await scanLots(LOT_1, LOT_2, LOT_3);
    scan('WH-L01');
    await screen.findByText('A1.2 위치로 지정했습니다');
    await submit(user);

    await user.click(await screen.findByRole('button', { name: '이 위치에 적치' }));
    await submit(user);

    await screen.findByText('입고 및 적치 완료');
    expect(seen[1]?.map((line) => line.confirmUndesignated)).toEqual([true, true, true]);
    expect(JSON.parse(store.get('outbox-rejected') ?? '[]')).toEqual([]);
  });

  it('입고 확정에서 위치가 거절되면 그 LOT만 다시 위치를 기다린다', async () => {
    const { seen, user } = await openPlaceable({
      answers: [refuseWith(400, 1, 'putawayLocationId', 'INACTIVE')],
    });
    await scanLots(LOT_1, LOT_2, LOT_3);
    scan('WH-L01');
    await screen.findByText('A1.2 위치로 지정했습니다');
    await submit(user);

    expect(await screen.findByText('사용하지 않는 위치입니다')).toBeTruthy();
    scan('WH-L02');
    await screen.findByText('A2.1 위치로 지정했습니다');
    await submit(user);

    await screen.findByText('입고 및 적치 완료');
    expect(seen[1]?.map((line) => line.putawayLocationId)).toEqual([71, 72, 71]);
  });

  it.each([
    ['이동 중이 아닌 출고', { inTransit: false }],
    ['위치를 나누지 않은 창고', { systemRoleCode: 'WAREHOUSE_WHOLE' }],
  ])('%s에는 위치 단계가 나오지 않는다', async (_, options) => {
    await openIssue(options);

    scan(LOT_1);

    expect(await screen.findByText(/확인했습니다$/)).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: '위치' })).toBeNull();
    expect(screen.queryByText(SCAN_LOCATION)).toBeNull();
  });
});

describe('자재 입고 — 자재 LOT 라벨로 출고 찾기 (008)', () => {
  const SPLIT_LOT_NO = 'RM-1001|300|261117|100330|0001-S1';
  const ORIGINAL_LOT_NO = 'RM-1001|1000|261117|100330|0001';
  const splitLine = {
    goodsIssueLineId: 1,
    goodsIssueId: 500,
    lineNo: 1,
    itemId: 100,
    lotId: 1000,
    lotNo: SPLIT_LOT_NO,
    splitFromLotId: 999,
    splitFromLotNo: ORIGINAL_LOT_NO,
    issueQty: 300,
    uomId: 9,
  };
  const ISSUE_AT = '2026-11-17T08:42:00+09:00';

  it('Q12 · US3-1 분할 LOT 라벨을 읽으면 그 LOT 의 입고 안 된 출고를 열고 그 줄을 표시한다', async () => {
    const issueQueries: string[] = [];
    mount({
      issueQueries,
      lots: [{ lotId: 1000, lotNo: SPLIT_LOT_NO }],
      byLot: [{ goodsIssueId: 500, goodsIssueNo: ISSUE_NO, issuedAt: ISSUE_AT }],
      linesById: { 500: [splitLine] },
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(SPLIT_LOT_NO);

    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    expect(await screen.findByText(/확인했습니다$/)).toBeTruthy();
    expect(screen.queryByText(/그 라인을 표시했습니다/u)).toBeNull();
    const asked = issueQueries.map((query) => new URLSearchParams(query));
    expect(
      asked.some(
        (query) =>
          query.get('lotId') === '1000' && query.get('awaitingShopfloorReceiptOnly') === 'true',
      ),
    ).toBe(true);
    expect(asked.some((query) => query.has('q'))).toBe(false);
    await openItem();
    expect(await screen.findByText(`${ORIGINAL_LOT_NO} 박스에서 꺼냄`)).toBeTruthy();
    expect(screen.getByText('소포장')).toBeTruthy();
  });

  const threeLots = {
    lots: [1000, 1001, 1002].map((lotId) => ({ lotId, lotNo: `BOX-${String(lotId)}` })),
    byLot: [{ goodsIssueId: 500, goodsIssueNo: ISSUE_NO, issuedAt: ISSUE_AT }],
    linesById: {
      500: [1000, 1001, 1002].map((lotId, index) => ({
        ...splitLine,
        goodsIssueLineId: index + 1,
        lineNo: index + 1,
        lotId,
        lotNo: `BOX-${String(lotId)}`,
        splitFromLotId: null,
        splitFromLotNo: null,
      })),
    },
  };

  it('첫 라벨을 조회하는 동안 이어 찍은 라벨도 빠짐없이 확인한다', async () => {
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scanLikeDevice('BOX-1000');
    scanLikeDevice('BOX-1001');
    scanLikeDevice('BOX-1002');

    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  const shownLots = () =>
    within(screen.getByRole('dialog', { name: 'RM-1001' }))
      .getAllByRole('row')
      .flatMap((row) => row.querySelector('[data-full-lot]')?.getAttribute('data-full-lot') ?? []);

  it('품목을 누르면 LOT 팝업이 열리고, 스캔한 LOT과 남은 LOT을 나눠 보인다', async () => {
    const user = userEvent.setup();
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    await screen.findByText(/확인했습니다$/);
    await openItem();

    expect(screen.getByRole('button', { name: '스캔 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(shownLots()).toEqual(['BOX-1000']);

    await user.click(screen.getByRole('button', { name: '남음 2' }));
    expect(shownLots()).toEqual(['BOX-1001', 'BOX-1002']);

    act(() => {
      runBackStep();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('region', { name: ISSUE_NO })).toBeTruthy();
  });

  it('LOT 팝업을 연 채 스캔하면 방금 스캔한 LOT이 맨 위에 보이고, 목록에 없는 라벨이면 팝업을 닫고 알린다', async () => {
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    await screen.findByText(/확인했습니다$/);
    await openItem();

    scan('BOX-1002');
    expect(await screen.findByRole('button', { name: '스캔 2' })).toBeTruthy();
    expect(shownLots()).toEqual(['BOX-1002', 'BOX-1000']);

    scan('BOX-1002');
    expect(
      await within(screen.getByRole('dialog')).findByText('RM-1001 이미 확인했습니다'),
    ).toBeTruthy();

    scan('NO-SUCH-LABEL');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('스캔하지 않은 LOT은 수량만 보이고 고칠 수 없다', async () => {
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    await screen.findByText(/확인했습니다$/);

    expect(await showLot('BOX-1001')).toBeNull();
    const popup = within(screen.getByRole('dialog', { name: 'RM-1001' }));
    expect(popup.queryByRole('textbox')).toBeNull();
    expect(popup.getAllByRole('cell', { name: '300 EA' })).toHaveLength(2);
  });

  it('앱이 꺼졌다 켜져도 같은 출고를 다시 열면 확인한 LOT과 고친 수량이 이어진다', async () => {
    const user = userEvent.setup();
    const first = mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    const field = await receivedField('BOX-1000');
    await user.clear(field);
    await user.type(field, '200');
    closeLots();
    first.unmount();

    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1001');
    await screen.findByText(/확인했습니다$/);

    expect(await showLot('BOX-1000')).toHaveValue('200');
    await openItem();
    expect(shownLots()).toEqual(['BOX-1001', 'BOX-1000']);
    closeLots();
    scan('BOX-1002');
    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    expect(screen.getByText('100 EA 부족합니다')).toBeTruthy();
  });

  const SECOND_LOT_NO = 'BOX-2000';
  const twoIssues: Options = {
    lots: [...threeLots.lots, { lotId: 2000, lotNo: SECOND_LOT_NO }],
    linesById: {
      ...threeLots.linesById,
      501: [
        {
          ...splitLine,
          goodsIssueLineId: 9,
          goodsIssueId: 501,
          lotId: 2000,
          lotNo: SECOND_LOT_NO,
          splitFromLotId: null,
          splitFromLotNo: null,
        },
      ],
    },
    extra: [
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/goods-issues' &&
          new URL(req.url).searchParams.has('lotId'),
        respond: (req) => {
          const second = new URL(req.url).searchParams.get('lotId') === '2000';

          return jsonResponse({
            items: [
              {
                goodsIssueId: second ? 501 : 500,
                goodsIssueNo: second ? SECOND_ISSUE_NO : ISSUE_NO,
                issueRequestNo: second ? 'MIR-20261216-0002' : 'MIR-20261215-0001',
                issuedAt: ISSUE_AT,
                issueTypeCode: 'PRODUCTION',
                sourceDocumentTypeCode: 'PICKING_ORDER',
                sourceDocumentId: 300,
                sourceWarehouseId: 5,
                destinationTypeCode: 'LOCATION',
                destinationId: 42,
                statusCode: 'POSTED',
              },
            ],
            page,
          });
        },
      },
    ],
  };

  it('다른 출고의 LOT을 섞어 스캔해도 묻지 않고 기록하며, 돌아오면 하던 확인이 이어진다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ ...twoIssues, seen });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    await screen.findByText(/확인했습니다$/);
    await showLot('BOX-1001');
    closeLots();
    scan('BOX-1001');
    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('600/900')).toBeTruthy();
    });

    scan(SECOND_LOT_NO);

    expect(await screen.findByRole('region', { name: SECOND_ISSUE_NO })).toBeTruthy();
    expect(await screen.findByText('하던 출고의 LOT 2/3개를 저장했습니다')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('품목 1/1')).toBeTruthy();

    scan('BOX-1002');

    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    const submit = screen.getByRole('button', { name: '입고 확정' });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);
    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    expect(await seen[0]?.json()).toMatchObject({ goodsIssueId: 500 });
    await waitFor(() => {
      const saved = JSON.parse(store.get(PROGRESS_KEY) ?? '[]') as { goodsIssueId: number }[];
      expect(saved.map((each) => each.goodsIssueId)).toEqual([501]);
    });
  });

  it('요청번호 대신 생산라인 이름과 요청 날짜를 보인다', async () => {
    const lineOf = (productionLineId: number, lineName: string) => ({
      workOrderId: productionLineId,
      workOrderNo: `WO-${String(productionLineId)}`,
      planDate: null,
      plannedStartAt: null,
      productionLine: {
        productionLineId,
        lineCode: `L${String(productionLineId)}`,
        lineName,
        nameVi: null,
      },
      item: null,
    });
    const [found] = twoIssues.extra ?? [];
    if (found === undefined) throw new Error('시험 자료가 없습니다');
    mount({
      ...twoIssues,
      extra: [
        {
          match: found.match,
          respond: async (req) => {
            const body = (await (await found.respond(req)).json()) as {
              items: { goodsIssueId: number }[];
            };

            return jsonResponse({
              ...body,
              items: body.items.map((each) => ({
                ...each,
                demandWorkOrders:
                  each.goodsIssueId === 500
                    ? [lineOf(1, '조립 1라인'), lineOf(2, '조립 2라인')]
                    : [lineOf(4, '조립 4라인')],
              })),
            });
          },
        },
      ],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');

    expect(
      await screen.findByRole('heading', { name: /^조립 1라인\s*외 1\s*요청 12-15/ }),
    ).toBeTruthy();

    await screen.findByText(/확인했습니다$/);
    scan(SECOND_LOT_NO);

    expect(await screen.findByRole('heading', { name: /^조립 4라인\s*요청 12-16/ })).toBeTruthy();
    expect(await screen.findByText('조립 1라인 외 1의 LOT 1/3개를 저장했습니다')).toBeTruthy();
  });

  it('잘못 확인한 LOT은 체크를 눌러 풀고, 모두 풀면 저장한 확인도 지운다', async () => {
    const user = userEvent.setup();
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    const field = await receivedField('BOX-1000');
    await user.clear(field);
    await user.type(field, '200');
    await waitFor(() => {
      expect(store.has(PROGRESS_KEY)).toBe(true);
    });

    await user.click(screen.getByRole('button', { name: 'BOX-1000 확인 취소' }));

    expect(doneRows()).toHaveLength(0);
    expect(await showLot('BOX-1000')).toBeNull();
    expect(screen.getByRole('button', { name: '남음 3' })).toBeTruthy();
    await waitFor(() => {
      expect(store.has(PROGRESS_KEY)).toBe(false);
    });
  });

  it('다른 작업자가 하던 확인은 이어받지 않는다', async () => {
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    store.set(
      PROGRESS_KEY,
      JSON.stringify({
        goodsIssueId: 500,
        workerNo: '900099',
        lines: [
          {
            goodsIssueLineId: 3,
            itemId: 100,
            lotId: 1002,
            issuedQty: 300,
            uomId: 9,
            receivedQty: '300',
            reasonCode: '',
          },
        ],
        confirmedIds: [3],
        editedIds: [],
        places: [],
      }),
    );
    cleanup();
    mount(threeLots);
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    await screen.findByText(/확인했습니다$/);
    await showLot('BOX-1000');

    expect(doneRows()).toHaveLength(1);
  });

  it('조회에 실패한 라벨을 다시 찍으면 새로 조회해 전표를 연다', async () => {
    const server = { down: true };
    mount({
      ...threeLots,
      extra: [
        {
          match: (req: Request) => server.down && new URL(req.url).pathname === '/trace/lots',
          respond: () => jsonResponse({ message: 'down' }, { status: 400 }),
        },
      ],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan('BOX-1000');
    expect(await screen.findByRole('alert')).toBeTruthy();

    server.down = false;
    scan('BOX-1000');
    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
  });

  it('Q13 · US3-2 전량 출고한 원래 LOT 라벨도 같은 길로 열린다 — 분할 표시는 없다', async () => {
    mount({
      lots: [{ lotId: 1000, lotNo: ORIGINAL_LOT_NO }],
      byLot: [{ goodsIssueId: 500, goodsIssueNo: ISSUE_NO, issuedAt: ISSUE_AT }],
      linesById: {
        500: [{ ...splitLine, lotNo: ORIGINAL_LOT_NO, splitFromLotId: null, splitFromLotNo: null }],
      },
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ORIGINAL_LOT_NO);

    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    await openItem();
    await screen.findByLabelText(/· .* 입고 수량$/);
    expect(screen.queryByText(/박스에서 꺼냄$/u)).toBeNull();
  });

  it('LOT 은 있으나 받을 출고가 없으면 0건이라고 말하고 출고번호로 넘어가지 않는다', async () => {
    const issueQueries: string[] = [];
    mount({ issueQueries, lots: [{ lotId: 999, lotNo: ORIGINAL_LOT_NO }], byLot: [] });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ORIGINAL_LOT_NO);

    expect(await screen.findByText('받을 자재 목록에 없는 LOT입니다')).toBeTruthy();
    expect(issueQueries.some((query) => new URLSearchParams(query).has('q'))).toBe(false);
  });

  it('Q15 받을 출고가 여럿이면 오래된 순으로 보이고 선택한 전표를 연다', async () => {
    const user = userEvent.setup();
    mount({
      lots: [{ lotId: 1000, lotNo: ORIGINAL_LOT_NO }],
      byLot: [
        { goodsIssueId: 501, goodsIssueNo: SECOND_ISSUE_NO, issuedAt: '2026-11-17T07:55:00+09:00' },
        { goodsIssueId: 500, goodsIssueNo: ISSUE_NO, issuedAt: '2026-11-16T15:40:00+09:00' },
      ],
      linesById: {
        500: [{ ...splitLine, lotNo: ORIGINAL_LOT_NO, splitFromLotNo: null, issueQty: 800 }],
        501: [
          {
            ...splitLine,
            goodsIssueId: 501,
            lotNo: ORIGINAL_LOT_NO,
            splitFromLotNo: null,
            issueQty: 600,
          },
          {
            ...splitLine,
            goodsIssueLineId: 2,
            goodsIssueId: 501,
            lotId: 2000,
            lotNo: 'X',
            issueQty: 100,
          },
        ],
      },
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ORIGINAL_LOT_NO);

    expect(await screen.findByText('이 LOT으로 입고할 출고가 2건입니다')).toBeTruthy();
    const cards = screen.getAllByRole('button', { name: /GI-2026-0004/u });
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining(ISSUE_NO),
      expect.stringContaining(SECOND_ISSUE_NO),
    ]);
    expect(cards[0]?.textContent).toContain('가장 오래됨');
    expect(cards[0]?.textContent).toContain('이 LOT 800');
    expect(cards[1]?.textContent).toContain('이 LOT 600');
    expect(cards[1]?.textContent).toContain('2행');

    await user.click(cards[1] as HTMLElement);

    expect(await screen.findByRole('region', { name: SECOND_ISSUE_NO })).toBeTruthy();
    expect(screen.queryByText('이 LOT으로 입고할 출고가 2건입니다')).toBeNull();
  });

  it('Q14 옛 출고 QR 은 LOT 을 묻지 않고 지금처럼 라인으로 연다', async () => {
    const issueQueries: string[] = [];
    mount({ issueQueries, lots: [{ lotId: 1000, lotNo: SPLIT_LOT_NO }] });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(`OMF-GIL|17|${ISSUE_NO}|1`);

    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(issueQueries.some((query) => query.includes('goodsIssueLineId=17'))).toBe(true);
    expect(screen.queryByText('스캔한 LOT')).toBeNull();
  });
});

describe('자재 입고 — 묶음 라벨', () => {
  const bundleLine = (id: number, itemId: number, lotId: number, issueQty: number, uomId = 9) => ({
    goodsIssueLineId: id,
    goodsIssueId: 500,
    lineNo: id,
    itemId,
    lotId,
    issueQty,
    uomId,
  });
  const cart = [
    ...[1, 2, 3, 4, 5, 6].map((id) => bundleLine(id, 100, 999 + id, 5)),
    bundleLine(7, 100, 1006, 2),
    bundleLine(8, 101, 1007, 10),
  ];
  const itemA = cart.slice(0, 7);
  const LABEL_A = `OMF-GIB|1|${ISSUE_NO}|1`;
  const LABEL_B = `OMF-GIB|8|${ISSUE_NO}|8`;

  const start = async (lines: unknown[], code: string, options: Options = {}) => {
    mount({ linesById: { 500: lines }, ...options });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(code);
    await screen.findByRole('region', { name: ISSUE_NO });
  };

  const confirmButton = () => screen.getByRole('button', { name: '입고 확정' });

  it('라벨 한 장으로 출고를 열고 같은 품목의 줄을 모두 출고 수량으로 확인해 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const issueQueries: string[] = [];
    await start(itemA, LABEL_A, { seen, issueQueries });

    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    expect(await screen.findByText(/확인했습니다$/)).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('32/32')).toBeTruthy();
    expect(issueQueries.some((query) => query.includes('goodsIssueLineId=1'))).toBe(true);

    await waitFor(() => {
      expect(confirmButton()).toBeEnabled();
    });
    await user.click(confirmButton());

    expect(await screen.findByText(/입고 완료$/)).toBeTruthy();
    const body = (await seen[0]?.json()) as { lines: { receivedQty: number }[] };
    expect(body.lines.map((each) => each.receivedQty)).toEqual([5, 5, 5, 5, 5, 5, 2]);
  });

  it('품목이 둘이면 두 라벨을 모두 스캔해야 확정할 수 있다', async () => {
    await start(cart, LABEL_A);

    expect(await screen.findByText('품목 1/2')).toBeTruthy();
    expect(confirmButton()).toBeDisabled();

    scan(LABEL_B);

    expect(await screen.findByText('품목 2/2')).toBeTruthy();
    await waitFor(() => {
      expect(confirmButton()).toBeEnabled();
    });
  });

  it('품목이 같아도 단위가 다른 줄은 확인하지 않는다', async () => {
    await start([bundleLine(1, 100, 1000, 5), bundleLine(2, 100, 1001, 5, 10)], LABEL_A);

    expect(await screen.findByText('품목 1/2')).toBeTruthy();
  });

  it('출고번호로 연 출고에서도 묶음 라벨로 확인하고, 다시 스캔하면 이미 확인했다고 알린다', async () => {
    await start(cart, ISSUE_NO);
    expect(await screen.findByText('품목 0/2')).toBeTruthy();

    scan(LABEL_A);
    expect(await screen.findByText('품목 1/2')).toBeTruthy();

    scan(LABEL_A);
    expect(await screen.findByText(/이미 확인했습니다$/)).toBeTruthy();
    expect(screen.getByText('품목 1/2')).toBeTruthy();
  });

  it('작업자가 고친 수량은 묶음 라벨로 덮어쓰지 않는다', async () => {
    const user = userEvent.setup();
    await start(itemA, ISSUE_NO);
    const field = await receivedField('FLOT-2026-01002');
    await user.clear(field);
    await user.type(field, '4');
    closeLots();

    scan(LABEL_A);

    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    expect(await screen.findByText('1 EA 부족합니다')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('31/32')).toBeTruthy();
    expect(screen.getByLabelText(/FLOT-2026-01002 입고 수량/)).toHaveValue('4');
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText('부족한 품목은 사유를 선택해 주세요')).toBeTruthy();
  });

  it('찾지 못한 묶음 라벨이면 하던 출고에 머물고 줄은 확인하지 않는다', async () => {
    await start(cart, ISSUE_NO);
    await screen.findByText('품목 0/2');

    scan('OMF-GIB|77|GI-2026-000999|1');

    expect(await screen.findByText(/받을 자재 목록에 없는|찾을 수 없습니다/)).toBeTruthy();
    expect(screen.getByText('품목 0/2')).toBeTruthy();
  });

  const CART_LABEL = 'OMF-CART|501|PK-7|1';

  it('대차 라벨 한 장으로 출고를 열고 모든 줄을 확인한다', async () => {
    await start(itemA, CART_LABEL, { cart: { cartNo: 1, goodsIssueNo: ISSUE_NO } });

    expect(await screen.findByText('품목 1/1')).toBeTruthy();
    await waitFor(() => {
      expect(confirmButton()).toBeEnabled();
    });

    scan(CART_LABEL);
    expect(await screen.findByText(/이미 확인했습니다$/)).toBeTruthy();
  });

  it('묶음 라벨로 연 뒤 같은 출고의 대차 라벨을 찍으면 묻지 않고 모두 확인한다', async () => {
    await start(cart, LABEL_A, { cart: { cartNo: 1, goodsIssueNo: ISSUE_NO } });
    await screen.findByText('품목 1/2');

    scan(CART_LABEL);

    expect(await screen.findByText('품목 2/2')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('다른 출고의 대차 라벨이면 묻지 않고 그 출고를 연다', async () => {
    await start(cart, LABEL_A, { cart: { cartNo: 2, goodsIssueNo: SECOND_ISSUE_NO } });
    await screen.findByText('품목 1/2');

    scan(CART_LABEL);

    expect(await screen.findByRole('region', { name: SECOND_ISSUE_NO })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('아직 출고하지 않은 대차의 라벨이면 그 사실을 알린다', async () => {
    mount({ cart: { cartNo: 2, goodsIssueNo: null } });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(CART_LABEL);

    expect(await screen.findByText('2번 대차는 아직 출고하지 않았습니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '입고 확정' })).toBeNull();
  });

  it('묶음 라벨과 박스 LOT 라벨을 섞어 스캔할 수 있다', async () => {
    await start(cart, LABEL_A);
    await screen.findByText('품목 1/2');
    await showLot('FLOT-2026-01007', /^(?!RM-1001 )/);

    scan('FLOT-2026-01007');

    expect(await screen.findByText('품목 2/2')).toBeTruthy();
  });
});

describe('자재 입고 — 덜 받은 출고의 나머지 입고', () => {
  const partlyReceived = [
    {
      goodsIssueLineId: 1,
      goodsIssueId: 500,
      lineNo: 1,
      itemId: 100,
      lotId: 1000,
      issueQty: 500,
      receivedQty: 400,
      remainingQty: 100,
      uomId: 9,
    },
    {
      goodsIssueLineId: 2,
      goodsIssueId: 500,
      lineNo: 2,
      itemId: 100,
      lotId: 1001,
      issueQty: 500,
      receivedQty: 500,
      remainingQty: 0,
      uomId: 9,
    },
  ];
  const partialByLot = (items: unknown[]): StubRoute => ({
    match: (req) => {
      const query = new URL(req.url).searchParams;
      return (
        new URL(req.url).pathname === '/logistics/goods-issues' &&
        query.has('lotId') &&
        query.get('partiallyReceivedOnly') === 'true'
      );
    },
    respond: () => jsonResponse({ items, page }),
  });
  const receivedIssue = {
    goodsIssueId: 500,
    goodsIssueNo: ISSUE_NO,
    issueTypeCode: 'PRODUCTION',
    sourceDocumentTypeCode: 'PICKING_ORDER',
    sourceDocumentId: 300,
    sourceWarehouseId: 5,
    destinationTypeCode: 'LOCATION',
    destinationId: 42,
    issuedAt: '2026-11-17T08:42:00+09:00',
    statusCode: 'POSTED',
  };

  it('미입고 수량이 있는 라인만 미입고 수량으로 채우고, 확정하면 미입고 수량을 출고 수량으로 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const asked: string[] = [];
    mount({
      seen,
      linesById: { 500: partlyReceived },
      extra: [
        {
          match: (req) =>
            req.method === 'GET' && new URL(req.url).pathname === '/logistics/shopfloor-receipts',
          respond: (req) => {
            asked.push(req.url);
            return jsonResponse({ items: [], page });
          },
        },
      ],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    await confirmByLabel('FLOT-2026-01000');
    expect(screen.getByText('품목 1/1')).toBeTruthy();
    expect(await receivedField()).toHaveValue('100');
    expect(screen.queryByLabelText(/FLOT-2026-01001 입고 수량/)).toBeNull();
    expect(screen.getAllByText('1,000/1,000').length).toBeGreaterThan(0);
    expect((await receivedField()).closest('tr')).toHaveTextContent('/100 EA');

    await user.click(screen.getByRole('button', { name: '입고 확정' }));

    expect(await screen.findByText(/입고 완료$/)).toBeTruthy();
    const body = (await seen[0]?.json()) as { lines: unknown[] };
    expect(body.lines).toEqual([
      expect.objectContaining({ goodsIssueLineId: 1, issuedQty: 100, receivedQty: 100 }),
    ]);
    expect(asked).toHaveLength(0);
  });

  it('미입고 수량보다 많이 받지 못한다', async () => {
    const user = userEvent.setup();
    mount({ linesById: { 500: partlyReceived } });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '101');

    expect(await screen.findByText('미입고 수량(100)보다 많이 입고할 수 없습니다')).toBeTruthy();
    expect(screen.getByText('미입고 수량보다 많이 입고할 수 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
  });

  it('나머지를 받을 때 하나도 받지 않으면 확정하지 못한다', async () => {
    const user = userEvent.setup();
    mount({ linesById: { 500: partlyReceived } });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);
    await typeReceived(user, '0');
    await user.click(screen.getByRole('combobox', { name: /차이 사유/ }));
    await user.click(screen.getByRole('option', { name: '운반 중 파손' }));

    expect(
      screen.getByText('입고 수량이 모두 0입니다. 받은 품목의 수량을 입력해 주세요.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
  });

  it('더 받을 수량이 없으면 그 사실을 말하고 막는다', async () => {
    mount({
      linesById: {
        500: partlyReceived.map((line) => ({
          ...line,
          receivedQty: line.issueQty,
          remainingQty: 0,
        })),
      },
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await screen.findByText('입고할 자재가 없습니다')).toBeTruthy();
    expect(screen.queryByText('이미 입고된 출고 전표입니다')).toBeNull();
    expect(screen.queryByRole('button', { name: '입고 확정' })).toBeNull();
  });

  it('남은 수량을 알려 주는 서버에서 처음 받는 출고는 지금처럼 출고 수량으로 받는다', async () => {
    mount({
      linesById: {
        500: [{ ...partlyReceived[0], receivedQty: 0, remainingQty: 500 }],
      },
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(ISSUE_NO);

    expect(await receivedField()).toHaveValue('500');
    expect(screen.getByRole('heading', { name: /출고 품목/ })).toBeTruthy();
    expect((await receivedField()).closest('tr')).toHaveTextContent('/500 EA');
  });

  it('LOT 라벨을 읽으면 덜 받은 출고도 열린다', async () => {
    mount({
      lots: [{ lotId: 1000, lotNo: 'FLOT-2026-01000' }],
      byLot: [],
      linesById: { 500: partlyReceived },
      extra: [partialByLot([receivedIssue])],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan('FLOT-2026-01000');

    expect(await screen.findByRole('region', { name: ISSUE_NO })).toBeTruthy();
    expect(await screen.findByText('품목 1/1')).toBeTruthy();
  });

  it('덜 받은 출고 조회를 모르는 서버가 이미 받은 출고를 돌려주면 받을 출고로 세지 않는다', async () => {
    mount({
      lots: [{ lotId: 1000, lotNo: 'FLOT-2026-01000' }],
      byLot: [],
      extra: [partialByLot([receivedIssue])],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan('FLOT-2026-01000');

    expect(await screen.findByText('받을 자재 목록에 없는 LOT입니다')).toBeTruthy();
  });
});

describe('자재 입고 — 확인한 LOT만 먼저 입고', () => {
  const lot = (no: number, receivedQty = 0) => ({
    goodsIssueLineId: no,
    goodsIssueId: 500,
    lineNo: no,
    itemId: 100,
    lotId: 1000 + no,
    issueQty: 5,
    receivedQty,
    remainingQty: 5 - receivedQty,
    uomId: 9,
  });
  const lotNo = (no: number) => `FLOT-2026-0${String(1000 + no)}`;
  const inTransitIssue: StubRoute = {
    match: (req) =>
      new URL(req.url).pathname === '/logistics/goods-issues' &&
      new URL(req.url).searchParams.has('q'),
    respond: () =>
      jsonResponse({
        items: [
          {
            goodsIssueId: 500,
            goodsIssueNo: ISSUE_NO,
            issueTypeCode: 'PRODUCTION',
            sourceDocumentTypeCode: 'PICKING_ORDER',
            sourceDocumentId: 300,
            sourceWarehouseId: 5,
            issuedAt: '2026-09-07T09:00:00+09:00',
            statusCode: 'POSTED',
            inTransit: true,
          },
        ],
        page,
      }),
  };
  const openIssue = async () => {
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);
    scan(ISSUE_NO);
    await screen.findByRole('region', { name: ISSUE_NO });
  };
  const confirmLot = async (no: number, tally: string) => {
    await showLot(lotNo(no));
    closeLots();
    scan(lotNo(no));
    await screen.findAllByText(tally);
  };
  const sentLineIds = async (request: Request | undefined) =>
    ((await request?.json()) as { lines: { goodsIssueLineId: number }[] }).lines.map(
      (line) => line.goodsIssueLineId,
    );

  it('일부만 입고하는 확인 창은 목록과 같은 포장 단위로 보인다', async () => {
    const user = userEvent.setup();
    const packedLot: StubRoute = {
      match: (req) => /^\/trace\/lots\/\d+$/.test(new URL(req.url).pathname),
      respond: (req) => {
        const id = Number(new URL(req.url).pathname.split('/').pop());

        return jsonResponse({
          lot: {
            lotId: id,
            lotNo: lotNo(id - 1000),
            package: { uomId: 2, uomCode: 'BAG', uomName: 'BAG', count: 1, qtyPerPackage: 5 },
          },
        });
      },
    };
    mount({
      linesById: { 500: [lot(1), lot(2), lot(3)] },
      extra: [inTransitIssue, packedLot],
    });
    await openIssue();
    expect(await screen.findByRole('cell', { name: '0/3 BAG' })).toBeTruthy();

    await confirmLot(1, '1/3');
    await user.click(screen.getByRole('button', { name: '입고 확정 LOT 1/3' }));

    const dialog = await screen.findByRole('dialog', { name: '스캔한 자재만 입고합니다' });
    expect(within(dialog).getByRole('cell', { name: '1 BAG' })).toBeTruthy();
    expect(within(dialog).getByRole('cell', { name: '2 BAG' })).toBeTruthy();
  });

  it('한 포장에 하나씩 든 자재는 피킹 화면처럼 기본 단위로 보인다', async () => {
    const singleLot: StubRoute = {
      match: (req) => /^\/trace\/lots\/\d+$/.test(new URL(req.url).pathname),
      respond: (req) => {
        const id = Number(new URL(req.url).pathname.split('/').pop());

        return jsonResponse({
          lot: {
            lotId: id,
            lotNo: lotNo(id - 1000),
            package: { uomId: 2, uomCode: 'BAG', uomName: 'BAG', count: 5, qtyPerPackage: 1 },
          },
        });
      },
    };
    mount({
      linesById: { 500: [lot(1), lot(2), lot(3)] },
      extra: [inTransitIssue, singleLot],
    });
    await openIssue();

    expect(await screen.findByRole('cell', { name: '0/15 EA' })).toBeTruthy();
    expect(screen.queryByText(/BAG/)).toBeNull();
  });

  it('일부만 확인하면 남는 LOT을 알리고, 확인한 LOT만 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen, linesById: { 500: [lot(1, 5), lot(2), lot(3)] }, extra: [inTransitIssue] });
    await openIssue();

    expect((await screen.findAllByText('5/15')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();

    await confirmLot(2, '10/15');
    await user.click(screen.getByRole('button', { name: '입고 확정 LOT 1/2' }));

    const dialog = await screen.findByRole('dialog', { name: '스캔한 자재만 입고합니다' });
    const receiving = within(dialog).getByRole('region', { name: '스캔한 입고 1종' });
    const staying = within(dialog).getByRole('region', { name: '목록에 남음 1종' });
    expect(within(receiving).getByRole('cell', { name: '5 EA' })).toBeTruthy();
    expect(within(staying).getByRole('cell', { name: '5 EA' })).toBeTruthy();
    expect(seen).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: '입고 확정 LOT 1/2' }));

    expect(await screen.findByText('누적 LOT 2/3개, 나머지는 목록에 있습니다')).toBeTruthy();
    expect(await sentLineIds(seen[0])).toEqual([2]);
  });

  it('남은 LOT을 모두 확인하면 확인 창 없이 확정한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen, linesById: { 500: [lot(1, 5), lot(2)] }, extra: [inTransitIssue] });
    await openIssue();
    await confirmLot(2, '10/10');

    await user.click(screen.getByRole('button', { name: '입고 확정' }));

    expect(await screen.findByText(/입고 완료$/)).toBeTruthy();
    expect(screen.queryByText(/누적 LOT/)).toBeNull();
    expect(await sentLineIds(seen[0])).toEqual([2]);
  });

  it('확인한 LOT이 모두 0이면 일부만 확정하지 못한다', async () => {
    const user = userEvent.setup();
    mount({ linesById: { 500: [lot(1), lot(2)] }, extra: [inTransitIssue] });
    await openIssue();
    const field = await receivedField(lotNo(1));
    await user.clear(field);
    await user.type(field, '0');
    await user.click(screen.getByRole('combobox', { name: /차이 사유/ }));
    await user.click(screen.getByRole('option', { name: '운반 중 파손' }));

    expect(
      screen.getByText('입고 수량이 모두 0입니다. 받은 품목의 수량을 입력해 주세요.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDisabled();
  });

  it('이미 입고한 LOT을 스캔하면 그 사실을 알린다', async () => {
    mount({
      linesById: { 500: [lot(1, 5), lot(2)] },
      lots: [{ lotId: 1001, lotNo: lotNo(1) }],
      byLot: [{ goodsIssueId: 500, goodsIssueNo: ISSUE_NO, issuedAt: '2026-09-07T09:00:00Z' }],
      extra: [inTransitIssue],
    });
    await screen.findByLabelText(/자재 라벨 또는 출고번호/);

    scan(lotNo(1));
    expect(await screen.findByText('이미 입고한 LOT입니다')).toBeTruthy();
    expect(signals()).toContain('reject');
    expect(signals()).not.toContain('confirm');

    await confirmLot(2, '10/10');
    scan(lotNo(1));
    expect(await screen.findByText('이미 입고한 LOT입니다')).toBeTruthy();
  });

  const takenByOther = (state: { taken: boolean; connected: boolean }, seen: Request[]) => [
    inTransitIssue,
    {
      match: (req: Request) => new URL(req.url).pathname === '/logistics/goods-issues/500/lines',
      respond: () => jsonResponse({ items: [lot(1, state.taken ? 5 : 0), lot(2), lot(3)], page }),
    },
    {
      match: (req: Request) =>
        req.method === 'POST' && new URL(req.url).pathname === '/logistics/shopfloor-receipts',
      respond: (req: Request) => {
        if (!state.connected) throw new TypeError('Failed to fetch');
        seen.push(req.clone());
        if (seen.length > 1)
          return jsonResponse({ shopfloorReceipt: { shopfloorReceiptId: 900 } }, { status: 201 });

        state.taken = true;
        return jsonResponse(
          { code: 'VALIDATION_FAILED', message: '더 받을 수량이 없습니다.', errors: [] },
          { status: 400 },
        );
      },
    },
  ];

  it('다른 PDA가 먼저 받은 LOT이 있으면 그 LOT만 빼고 나머지 확인은 남겨 다시 확정하게 한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ extra: takenByOther({ taken: false, connected: true }, seen) });
    await openIssue();
    await confirmLot(1, '5/15');
    await confirmLot(2, '10/15');
    await user.click(screen.getByRole('button', { name: '입고 확정 LOT 2/3' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: '입고 확정 LOT 2/3',
      }),
    );

    expect(await screen.findByText('다른 PDA가 먼저 받은 LOT 1개를 뺐습니다')).toBeTruthy();
    expect(screen.queryByText('입고를 전송하지 못했습니다')).toBeNull();

    await user.click(screen.getByRole('button', { name: '입고 확정 LOT 1/2' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: '입고 확정 LOT 1/2',
      }),
    );

    await screen.findByText('누적 LOT 2/3개, 나머지는 목록에 있습니다');
    expect(await sentLineIds(seen[1])).toEqual([2]);
  });

  it('끊긴 동안 확정한 입고가 나중에 겹쳐 거절돼도 확인한 내용은 남는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const state = { taken: false, connected: false };
    mount({ extra: takenByOther(state, seen) });
    await openIssue();
    await confirmLot(1, '5/15');
    await confirmLot(2, '10/15');
    await user.click(screen.getByRole('button', { name: '입고 확정 LOT 2/3' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: '입고 확정 LOT 2/3',
      }),
    );
    await screen.findByText(resultTitle('RM-1001 10 EA 전송 대기'));

    state.connected = true;
    globalThis.dispatchEvent(new Event('online'));
    await waitFor(() => {
      expect(store.get(PROGRESS_KEY)).not.toContain('queuedKey');
    });
    await openIssue();

    expect(await screen.findByText('다른 PDA가 먼저 받은 LOT 1개를 뺐습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 확정 LOT 1/2' })).toBeEnabled();
  });

  it('끊긴 동안 확정한 입고가 전송되면 저장해 둔 확인을 지운다', async () => {
    const user = userEvent.setup();
    const state = { taken: false, connected: false };
    const sent = [new Request('http://localhost/')];
    mount({ extra: takenByOther(state, sent) });
    await openIssue();
    await confirmLot(1, '5/15');
    await user.click(screen.getByRole('button', { name: '입고 확정 LOT 1/3' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: '입고 확정 LOT 1/3',
      }),
    );
    await screen.findByText(resultTitle('RM-1001 5 EA 전송 대기'));
    expect(store.get(PROGRESS_KEY)).toContain('queuedKey');

    state.connected = true;
    globalThis.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(store.has(PROGRESS_KEY)).toBe(false);
    });
  });
});
