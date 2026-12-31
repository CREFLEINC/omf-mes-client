import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { resultTitle } from '../../test/result-title';
import { runBackStep } from '../../patterns/back-step';
import { signal } from '../../patterns/scan-feedback';
import { itemRoutes } from '../../test/master-routes';
import { useWorkerSession } from '../../patterns/worker-session';
import { PhysicalCountScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
const held = vi.hoisted(() => ({ failWrite: null as string | null }));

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

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

const page = { page: 1, size: 200, total: 1, totalElements: 1, totalPages: 1 };

const COUNT_NO = 'IC-2026-000031';
const LOC_CODE = 'A-01-03';
const OTHER_LOC = 'A-01-04';
const LOC_NAME = 'A1.3';
const OTHER_NAME = 'A1.4';

interface Options {
  blind?: boolean;
  firstCounted?: boolean;
  firstReason?: string;
  emptyLocation?: boolean;
  mastersDown?: boolean;
  manyLocations?: boolean;
  emptyPlan?: boolean;
  otherDevice?: { counted: boolean };
  seen?: Request[];
  asked?: string[];
  zones?: Record<string, unknown>[];
  manyLines?: number;
  serverSystemQty?: { value: number };
  serverCurrentQty?: { value: number };
  /** 목록에 없는 LOT(ZZZ-999)의 재고 — 기본은 이 창고(1001)의 다른 위치에 50. */
  lotStocks?: { warehouseId: number; onHandQty: number }[];
  lotStocksDown?: boolean;
  lotStocksCut?: boolean;
  stockAsked?: URL[];
  lotLifecycle?: string;
  elsewhereItemType?: string;
  /** 저장(PUT)을 서버가 400 으로 거절할 때의 오류 코드 — 목록에 없는 LOT(8900) 줄을 가리킨다. */
  refuseLot?: { code: string; message: string };
}

const pc = messages.physicalCount;
const LOT_ELSEWHERE = 'ZZZ-999|50|260801|SUP-001|0001';
const WHOLE = {
  locationId: 3900,
  warehouseId: 1001,
  locationCode: 'QX11-SYS-WHOLE',
  locationName: '창고 전체',
  locationLevelCode: 'ZONE',
  systemRoleCode: 'WAREHOUSE_WHOLE',
  isLeaf: true,
  isActive: true,
};
const ZONE_A = {
  ...WHOLE,
  locationId: 3100,
  locationCode: 'A',
  locationName: 'A',
  systemRoleCode: null,
};

const LOT_NO = 'ABC-123|500|260731|SUP-001|0007';
const escaped = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const QTY_LABEL = new RegExp(`ABC-123 · ${escaped(LOT_NO)} 실물 수량`);
const QTY_REASON = new RegExp(`ABC-123 · ${escaped(LOT_NO)} 차이 사유`);

const line = (overrides: Record<string, unknown> = {}) => ({
  inventoryCountLineId: 5101,
  inventoryCountId: 5001,
  lineNo: 1,
  locationId: 3001,
  itemId: 2002,
  lotId: 8001,
  systemQty: 120,
  countedQty: 0,
  varianceQty: 0,
  uomId: 1001,
  counted: false,
  countedAt: '2026-09-07T09:00:00+09:00',
  itemCode: 'ABC-123',
  itemName: '하우징',
  lotNo: LOT_NO,
  locationCode: LOC_CODE,
  ...overrides,
});

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/inventory/counts',
    respond: (req) => {
      options.asked?.push(req.url);

      return jsonResponse({
        items: [
          {
            inventoryCountId: 5001,
            inventoryCountNo: COUNT_NO,
            countTypeCode: 'PERIODIC',
            warehouseId: 1001,
            plannedDate: '2026-09-07',
            blindCount: options.blind === true,
            statusCode: 'IN_PROGRESS',
          },
        ],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: (req) => {
      const query = new URL(req.url).searchParams;

      if (query.get('locationLevelCode') === 'ZONE') {
        return jsonResponse({ items: options.zones ?? [ZONE_A], page });
      }

      const locationId = { [LOC_CODE]: 3001, [OTHER_LOC]: 3002 }[query.get('locationCode') ?? ''];

      return jsonResponse({
        items:
          locationId === undefined
            ? []
            : [
                {
                  locationId,
                  warehouseId: 1001,
                  locationCode: query.get('locationCode'),
                  locationName: query.get('locationCode'),
                  aliasName: locationId === 3001 ? LOC_NAME : OTHER_NAME,
                  systemRoleCode: null,
                  isActive: true,
                },
              ],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations/3001',
    respond: () =>
      jsonResponse({
        location: {
          locationId: 3001,
          warehouseId: 1001,
          locationCode: LOC_CODE,
          locationName: LOC_CODE,
          aliasName: LOC_NAME,
          systemRoleCode: null,
          isActive: true,
        },
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) =>
      jsonResponse({
        items:
          new URL(req.url).searchParams.get('lotNo') === LOT_ELSEWHERE
            ? [
                {
                  lotId: 8900,
                  lotNo: LOT_ELSEWHERE,
                  itemId: 2003,
                  uomId: 1001,
                  lifecycleStatusCode: options.lotLifecycle ?? 'ACTIVE',
                },
              ]
            : [],
        page,
      }),
  },
  {
    match: (req) => /\/inventory\/counts\/\d+$/.test(new URL(req.url).pathname),
    respond: () =>
      jsonResponse({
        inventoryCount: {
          inventoryCountId: 5001,
          inventoryCountNo: COUNT_NO,
          countTypeCode: 'PERIODIC',
          warehouseId: 1001,
          plannedDate: '2026-09-07',
          blindCount: false,
          statusCode: 'IN_PROGRESS',
        },
        summary: {
          plannedCount: options.emptyPlan === true ? 0 : 120,
          countedCount: options.emptyPlan === true ? 0 : 38,
          uncountedCount: 82,
          varianceCount: 3,
          closable: false,
          closeBlockedReasonCode: 'COUNT_REMAINING',
        },
      }),
  },
  {
    match: (req) => /\/inventory\/counts\/\d+\/lines/.test(new URL(req.url).pathname),
    respond: (req) => {
      options.asked?.push(req.url);

      if (req.method === 'PUT') {
        options.seen?.push(req.clone());
        const refuse = options.refuseLot;

        if (refuse !== undefined) {
          return req.json().then((sent: { lines: { lotId: number }[] }) =>
            jsonResponse(
              {
                errors: [
                  {
                    scope: 'field',
                    field: `lines.${String(sent.lines.findIndex((each) => each.lotId === 8900))}.lotId`,
                    code: refuse.code,
                    message: refuse.message,
                  },
                ],
              },
              { status: 400 },
            ),
          );
        }

        return jsonResponse({ items: [] });
      }

      if (options.emptyLocation === true) {
        return jsonResponse({ items: [], page });
      }

      const query = new URL(req.url).searchParams;

      if (options.manyLines !== undefined) {
        const at = Number(query.get('page') ?? '1');
        const locationId = Number(query.get('locationId') ?? '3001');
        const all = Array.from({ length: options.manyLines }, (_, index) =>
          line({
            inventoryCountLineId: 7001 + index,
            lineNo: index + 1,
            locationId,
            lotId: 9001 + index,
            lotNo: `ABC-123|10|260731|SUP-001|${String(index + 1).padStart(4, '0')}`,
            systemQty: 10,
            counted: index === 210,
            countedQty: index === 210 ? 10 : 0,
          }),
        );

        return jsonResponse({
          items: all.slice((at - 1) * 200, at * 200),
          page: { ...page, page: at, total: all.length },
        });
      }

      if (query.get('uncountedOnly') === 'true') {
        if (options.manyLocations === true) {
          const codes = [
            'A-01-05',
            'A-01-09',
            'A-01-01',
            'A-01-07',
            'A-01-03',
            'A-01-02',
            'A-01-08',
            'A-01-06',
            'A-01-04',
          ];

          return jsonResponse({
            items: codes.map((locationCode, at) =>
              line({
                inventoryCountLineId: 6000 + at,
                locationId: 4000 + at,
                counted: false,
                locationCode,
              }),
            ),
            page,
          });
        }

        return jsonResponse({ items: [line({ counted: false })], page });
      }

      const hideSystemQty = options.blind === true ? { systemQty: undefined } : {};

      return jsonResponse({
        items: [
          line({
            ...hideSystemQty,
            ...(options.serverSystemQty === undefined
              ? {}
              : { systemQty: options.serverSystemQty.value }),
            ...(options.serverCurrentQty === undefined
              ? {}
              : { currentQty: options.serverCurrentQty.value }),
            counted: options.firstCounted === true,
            countedQty: options.firstCounted === true ? 118 : 0,
            ...(options.firstReason === undefined
              ? {}
              : { varianceReasonCode: options.firstReason }),
          }),
          line({
            ...hideSystemQty,
            inventoryCountLineId: 5102,
            lineNo: 2,
            itemId: 2001,
            itemCode: 'RM-1001',
            itemName: '수지A',
            lotId: null,
            lotNo: null,
            systemQty: options.blind === true ? undefined : 40,
            counted: options.otherDevice?.counted === true,
            countedQty: options.otherDevice?.counted === true ? 37 : 0,
          }),
        ],
        page,
      });
    },
  },
  ...(options.mastersDown === true
    ? [
        {
          match: (req: Request) =>
            /\/trace\/lots\/\d+$/.test(new URL(req.url).pathname) ||
            new URL(req.url).pathname.startsWith('/mdm/item'),
          respond: () => Promise.reject(new TypeError('Failed to fetch')),
        },
      ]
    : []),
  {
    match: (req) => /\/trace\/lots\/\d+$/.test(new URL(req.url).pathname),
    respond: (req) => {
      const lotId = Number(new URL(req.url).pathname.split('/').pop());

      return jsonResponse({ lot: { lotId, lotNo: LOT_NO } });
    },
  },
  ...itemRoutes([
    {
      itemId: 2002,
      itemCode: 'ABC-123',
      itemName: '하우징',
      fifoPolicyCode: 'FIFO',
      baseUomId: 1001,
    },
    {
      itemId: 2001,
      itemCode: 'RM-1001',
      itemName: '수지A',
      fifoPolicyCode: 'FEFO',
      baseUomId: 1001,
    },
    {
      itemId: 2003,
      itemCode: 'ZZZ-999',
      itemName: '미등록 자재',
      fifoPolicyCode: 'FIFO',
      baseUomId: 1001,
      itemTypeCode: options.elsewhereItemType ?? 'RAW_MATERIAL',
    },
  ]),
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [
          {
            warehouseId: 1001,
            warehouseCode: 'WH-1',
            warehouseName: '1공장 자재창고',
            warehouseTypeCode: 'MATERIAL',
            handledItemTypeCodes: [],
          },
          {
            warehouseId: 1002,
            warehouseCode: 'WH-2',
            warehouseName: '1공장 생산창고',
            warehouseTypeCode: 'PRODUCTION',
            handledItemTypeCodes: [],
          },
        ],
        page: { ...page, total: 2, totalElements: 2 },
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses/1001',
    respond: () =>
      jsonResponse({
        warehouse: {
          warehouseId: 1001,
          warehouseCode: 'WH-1',
          warehouseName: '1공장 자재창고',
          warehouseTypeCode: 'MATERIAL',
          handledItemTypeCodes: [],
        },
      }),
  },
  {
    match: (req) =>
      new URL(req.url).pathname === '/inventory/balances' &&
      new URL(req.url).searchParams.get('lotId') === '8900',
    respond: (req) => {
      options.stockAsked?.push(new URL(req.url));
      if (options.lotStocksDown === true) return jsonResponse({ message: 'down' }, { status: 500 });
      const stocks = options.lotStocks ?? [{ warehouseId: 1001, onHandQty: 50 }];
      if (options.lotStocksCut === true) {
        return jsonResponse({
          items: [
            {
              groupBy: 'LOCATION',
              itemId: 2003,
              lotId: 8900,
              warehouseId: 1001,
              locationId: 3100,
              ownershipTypeCode: 'OWN',
              onHandQty: 50,
              availableQty: 50,
              uomId: 1001,
            },
          ],
          page: { ...page, total: 2, totalElements: 2 },
        });
      }

      return jsonResponse({
        items: stocks.map((each, index) => ({
          groupBy: 'LOCATION',
          itemId: 2003,
          lotId: 8900,
          warehouseId: each.warehouseId,
          locationId: 3100 + index,
          ownershipTypeCode: 'OWN',
          onHandQty: each.onHandQty,
          availableQty: each.onHandQty,
          uomId: 1001,
        })),
        page: { ...page, total: stocks.length, totalElements: stocks.length },
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 1001, uomCode: 'EA' }], page }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/code-values',
    respond: (req) => {
      options.asked?.push(req.url);
      return jsonResponse({
        items:
          new URL(req.url).searchParams.get('codeGroupCode') === 'VARIANCE_REASON'
            ? [
                {
                  code: 'COUNT_ERROR',
                  codeName: 'Count error',
                  nameKo: '계수 오류',
                  isActive: true,
                  displayOrder: 1,
                },
              ]
            : new URL(req.url).searchParams.get('codeGroupCode') === 'INVENTORY_COUNT_TYPE'
              ? [
                  {
                    code: 'PERIODIC',
                    codeName: 'Periodic',
                    nameKo: '정기',
                    isActive: true,
                    displayOrder: 1,
                  },
                ]
              : [],
        page,
      });
    },
  },
];

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '100028', workerName: '김영수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (options: Options = {}, queryClient?: ReturnType<typeof createTestQueryClient>) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <PhysicalCountScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch(routes(options)), queryClient },
  );

const scanLocation = (code: string) => {
  const field = screen.getByLabelText(/스캔$/) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const pickCount = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: new RegExp(COUNT_NO) }));
};

const backUntilAsked = async (title: string) => {
  await waitFor(() => {
    if (screen.queryByRole('dialog', { name: title }) === null) {
      runBackStep();
    }

    expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
  });
};

const atLocation = (name: string) => screen.findByText(name, { selector: 'dd' });

const rowOf = (field: HTMLElement): HTMLElement => field.closest('tr') as HTMLElement;

const openLocation = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickCount(user);
  scanLocation(LOC_CODE);
  await atLocation(LOC_NAME);
};

beforeEach(() => {
  held.failWrite = null;
  store.clear();
  localStorage.clear();
  vi.mocked(signal).mockClear();
});

describe('재고실사 화면', () => {
  it('위치를 스캔해 셀 줄이 뜨면 받아들였다고 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    expect(signals()).toEqual(['confirm']);
  });

  it('셀 줄이 없는 위치는 확인할 것이 있다고 알린다', async () => {
    const user = userEvent.setup();
    mount({ emptyLocation: true });
    await openLocation(user);
    await screen.findByText(/이 위치에는 실사 항목이 없습니다/);

    await waitFor(() => {
      expect(signals()).toEqual(['warn']);
    });
  });

  it('위치 기록이 전송되면 받아들였다고 알린다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    await waitFor(() => {
      expect(signals()).toEqual(['confirm', 'confirm']);
    });
  });

  it('이 위치를 모두 세면 완료 화면 없이 다음 위치를 스캔한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    const [first, second] = screen.getAllByLabelText(/실물 수량 입력/);
    await user.type(first as HTMLElement, '120');
    await user.type(second as HTMLElement, '40');
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    expect(await screen.findByText(resultTitle(`${LOC_NAME} 실사 완료`))).toBeTruthy();
    expect(screen.getByLabelText('위치 스캔')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '다음 위치' })).toBeNull();
  });

  it('세던 위치를 다시 스캔해도 적어 둔 수량이 남는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');
    scanLocation(LOC_CODE);

    await waitFor(() => {
      expect(signals()).toEqual(['confirm', 'confirm']);
    });
    expect((screen.getByLabelText(QTY_LABEL) as HTMLInputElement).value).toBe('120');
  });

  it('진행 중인 실사를 선택하면 위치를 스캔할 수 있다', async () => {
    const user = userEvent.setup();
    mount();

    await pickCount(user);

    expect(await screen.findByLabelText('위치 스캔')).toBeTruthy();
  });

  it('진행 중인 실사만 물어본다', async () => {
    const asked: string[] = [];
    mount({ asked });

    await screen.findByRole('button', { name: new RegExp(COUNT_NO) });

    expect(asked.some((url) => url.includes('inProgressOnly=true'))).toBe(true);
  });

  it('그 위치의 라인만 물어본다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked });
    await openLocation(user);

    expect(asked.some((url) => url.includes('/lines') && url.includes('locationId=3001'))).toBe(
      true,
    );
  });

  it('위치를 스캔하면 그 위치의 라인이 뜬다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const row = rowOf(await screen.findByLabelText(QTY_LABEL));

    expect(within(row).getByText('ABC-123')).toBeTruthy();
    expect(within(row).getByText('120')).toBeTruthy();
  });

  it('실사 위치를 말한다', async () => {
    const user = userEvent.setup();
    mount();

    await pickCount(user);

    expect(await screen.findByText(`실사 위치 ${LOC_NAME}`)).toBeTruthy();
  });

  it('위치가 많으면 앞의 몇 곳과 남은 수를 말한다', async () => {
    const user = userEvent.setup();
    mount({ manyLocations: true });

    await pickCount(user);

    const shown = await screen.findByText(/실사 위치/);

    expect(shown.textContent).toContain('외 5곳');
    expect(shown.textContent).toContain('A-01-01');
    expect(shown.textContent).not.toContain('A-01-09');
  });

  it('한 위치를 끝내면 남은 위치를 다시 받는다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked });
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));
    await user.click(await screen.findByRole('button', { name: '다음 위치' }));

    await waitFor(() => {
      expect(asked.filter((url) => url.includes('uncountedOnly=true')).length).toBeGreaterThan(1);
    });
  });

  it('이 위치에서 몇 줄을 셌는지 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    expect(await screen.findByText('0/2')).toBeTruthy();

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    expect(await screen.findByText('1/2')).toBeTruthy();
  });

  it('앞서 선택한 사유를 그대로 보인다', async () => {
    const user = userEvent.setup();
    mount({ firstCounted: true, firstReason: 'COUNT_ERROR' });
    await openLocation(user);

    const combo = await screen.findByRole('combobox', { name: QTY_REASON });

    expect(combo.textContent).toContain('계수 오류');
  });

  it('숫자판에 앞뒤 항목 화살표를 두지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);
    await screen.findByRole('button', { name: '7' });

    expect(screen.queryByRole('button', { name: '이전 항목' })).toBeNull();
    expect(screen.queryByRole('button', { name: '다음 항목' })).toBeNull();
  });

  it('다른 줄의 칸을 누르면 숫자판이 그 줄로 옮긴다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);
    const pad = () => screen.getByRole('button', { name: '7' }).closest('.docked-pad');

    expect(pad()?.textContent).toContain('ABC-123');

    await user.click(fields[1] as HTMLInputElement);

    await waitFor(() => {
      expect(pad()?.textContent).toContain('RM-1001');
    });
  });

  it('숫자판은 줄 목록 밖에 선다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await user.click(await screen.findByLabelText(QTY_LABEL));

    const key = await screen.findByRole('button', { name: '7' });

    expect(key.closest('table')).toBeNull();
  });

  it('숫자판이 지금 적는 줄을 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await user.click(await screen.findByLabelText(QTY_LABEL));

    const pad = (await screen.findByRole('button', { name: '7' })).closest('.docked-pad');

    expect(pad?.textContent).toContain(LOT_NO);
  });

  it('실사를 목록에서 정보를 보고 고른다', async () => {
    const user = userEvent.setup();
    mount();

    const card = await screen.findByRole('button', { name: new RegExp(COUNT_NO) });

    const row = rowOf(card);

    expect(row.textContent).toContain('1공장 자재창고');
    expect(row.textContent).toContain('정기');

    await user.click(card);

    expect(await screen.findByLabelText('위치 스캔')).toBeTruthy();
  });

  it('위치를 옮기면 앞 위치에서 더한 줄은 따라오지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await user.click(await screen.findByRole('button', { name: '목록에 없는 재고' }));
    await user.click(await screen.findByRole('button', { name: /ZZZ-999/ }));
    await screen.findByLabelText(/ZZZ-999 실물 수량 입력/);

    scanLocation(OTHER_LOC);
    await user.click(
      await screen.findByRole('button', { name: messages.taskFlow.discard.proceed }),
    );
    await atLocation(OTHER_NAME);

    await waitFor(() => {
      expect(screen.queryByLabelText(/ZZZ-999 실물 수량 입력/)).toBeNull();
    });
  });

  const sendAdded = async (options: Options) => {
    const user = userEvent.setup();
    mount(options);
    await openLocation(user);

    await screen.findByLabelText(QTY_LABEL);
    scanLocation(LOT_ELSEWHERE);
    await user.type(await screen.findByLabelText(/ZZZ-999 .*실물 수량 입력/), '7');
    await user.click(await screen.findByRole('combobox', { name: /ZZZ-999 .*차이 사유/ }));
    await user.click(await screen.findByRole('option', { name: '계수 오류' }));
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));
  };

  it('서버가 더한 LOT 을 거절하면 그 LOT 과 이유를 보여 준다', async () => {
    await sendAdded({ refuseLot: { code: 'LOT_NO_STOCK', message: '재고가 없는 LOT입니다.' } });

    expect(await screen.findByText(pc.rejected.title)).toBeTruthy();
    expect(await screen.findByText(pc.scan.refused.noStock(LOT_ELSEWHERE))).toBeTruthy();
  });

  it('거절된 줄이 두 번째로 보낸 줄이어도 그 줄의 LOT 을 보여 준다', async () => {
    const user = userEvent.setup();
    mount({ refuseLot: { code: 'LOT_NO_STOCK', message: '재고가 없는 LOT입니다.' } });
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');
    scanLocation(LOT_ELSEWHERE);
    await user.type(await screen.findByLabelText(/ZZZ-999 .*실물 수량 입력/), '7');
    await user.click(await screen.findByRole('combobox', { name: /ZZZ-999 .*차이 사유/ }));
    await user.click(await screen.findByRole('option', { name: '계수 오류' }));
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    expect(await screen.findByText(pc.scan.refused.noStock(LOT_ELSEWHERE))).toBeTruthy();
  });

  it('다른 창고(다른 공장 포함)에 재고가 있어 서버가 거절하면 그렇게 알려 준다', async () => {
    await sendAdded({
      refuseLot: { code: 'LOT_IN_OTHER_WAREHOUSE', message: '다른 창고에 재고가 있는 LOT입니다.' },
    });

    expect(await screen.findByText(pc.scan.refused.otherWarehouseAny(LOT_ELSEWHERE))).toBeTruthy();
  });

  it('서버의 품목 유형 거절도 그 LOT 과 함께 보여 준다', async () => {
    await sendAdded({
      refuseLot: { code: 'ITEM_TYPE_NOT_ALLOWED', message: '품목 유형이 맞지 않습니다.' },
    });

    expect(await screen.findByText(pc.scan.refused.itemTypeAny(LOT_ELSEWHERE))).toBeTruthy();
  });

  it('LOT 거절이 아닌 서버 거절은 서버 문구를 그대로 보여 준다', async () => {
    await sendAdded({ refuseLot: { code: 'SOMETHING_ELSE', message: '실사가 이미 닫혔습니다.' } });

    expect(await screen.findByText('실사가 이미 닫혔습니다.')).toBeTruthy();
  });

  it('목록에 없는 재고를 더해 함께 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openLocation(user);

    const add = await screen.findByRole('button', { name: '목록에 없는 재고' });
    expect(add.textContent).toContain('add');

    await user.click(add);
    await user.click(await screen.findByRole('button', { name: /ZZZ-999/ }));
    await user.type(await screen.findByLabelText(/ZZZ-999 실물 수량 입력/), '7');

    await user.click(await screen.findByRole('combobox', { name: /ZZZ-999 차이 사유/ }));
    await user.click(await screen.findByRole('option', { name: '계수 오류' }));
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as {
      lines: { inventoryCountLineId?: number; itemId: number; countedQty: number; uomId: number }[];
    };
    const added = body.lines.find((each) => each.itemId === 2003);

    expect(added).toBeDefined();
    expect(added).not.toHaveProperty('inventoryCountLineId');
    expect(added?.countedQty).toBe(7);
    expect(added?.uomId).toBe(1001);
  });

  it('세어 적은 것이 있으면 뒤로가기가 위치를 바로 놓지 않고 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const discard = messages.taskFlow.discard;
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);
    await user.click(await screen.findByRole('button', { name: '7' }));

    expect(runBackStep()).toBe(true);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '7' })).toBeNull();
    });

    await backUntilAsked(discard.title);
    expect(screen.getAllByLabelText(/실물 수량 입력/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: discard.proceed }));

    await waitFor(() => {
      expect(screen.queryAllByLabelText(/실물 수량 입력/)).toHaveLength(0);
    });
  });

  it('숫자판이 열려 있으면 뒤로가기가 그것부터 닫는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);
    await screen.findByRole('button', { name: '7' });

    expect(runBackStep()).toBe(true);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '7' })).toBeNull();
    });
    expect(screen.getAllByLabelText(/실물 수량 입력/).length).toBeGreaterThan(0);
  });

  it('뒤로가기로 닫은 칸을 다시 누르면 숫자판이 열린다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);
    await screen.findByRole('button', { name: '7' });

    runBackStep();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '7' })).toBeNull();
    });

    await user.click(fields[0] as HTMLInputElement);

    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
  });

  it('뒤로가기는 화면 안 단계를 하나씩 되돌린다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    expect(runBackStep()).toBe(true);
    expect(await screen.findByLabelText('위치 스캔')).toBeTruthy();

    expect(runBackStep()).toBe(true);
    expect(await screen.findByRole('button', { name: new RegExp(COUNT_NO) })).toBeTruthy();

    expect(runBackStep()).toBe(false);
  });

  it('계획 라인이 없으면 진행을 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount({ emptyPlan: true });

    await pickCount(user);
    await screen.findByLabelText('위치 스캔');

    expect(screen.queryByText(/완료$/)).toBeNull();
  });

  it('선택한 실사의 진행을 말한다', async () => {
    const user = userEvent.setup();
    mount();

    await pickCount(user);

    expect(await screen.findByText('38/120 완료')).toBeTruthy();
  });

  it('수량 옆에 단위를 세운다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const field = await screen.findByLabelText(QTY_LABEL);

    expect(field.closest('label')?.textContent).toContain('EA');
  });

  it('전산 재고를 보이는 실사는 전산 칸을 둔다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    expect(screen.getByRole('columnheader', { name: '전산' })).toBeTruthy();
  });

  it('LOT 은 줄마다 한 번, 줄인 번호로 보이고 전체 번호를 함께 지닌다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    const shown = [...document.querySelectorAll('[data-full-lot]')];

    expect(shown).toHaveLength(1);
    expect(shown[0]?.getAttribute('data-full-lot')).toBe(LOT_NO);
    expect(shown[0]?.textContent).not.toBe('');
  });

  it('마스터가 닿지 않아도 라인이 실어 온 이름을 보인다', async () => {
    const user = userEvent.setup();
    mount({ mastersDown: true });
    await openLocation(user);

    expect(await screen.findByLabelText(QTY_LABEL)).toBeTruthy();
  });

  it('LOT 자리에 대리키를 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    expect(screen.queryByLabelText(/ABC-123 · 8001 실물 수량/)).toBeNull();
  });

  it('안 센 줄은 보내지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as {
      locationId: number;
      lines: { inventoryCountLineId: number }[];
    };

    expect(body.lines).toHaveLength(1);
    expect(body.lines[0]?.inventoryCountLineId).toBe(5101);
    expect(body.locationId).toBe(3001);
  });

  it('앞서 센 줄을 손대지 않아도 그 값이 본문에 함께 든다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen, firstCounted: true, firstReason: 'COUNT_ERROR' });
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량/);
    await user.type(fields[1] as HTMLInputElement, '40');
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as {
      lines: { inventoryCountLineId: number; countedQty: number }[];
    };

    expect(body.lines).toHaveLength(2);
    expect(body.lines.find((each) => each.inventoryCountLineId === 5101)?.countedQty).toBe(118);
    expect(body.lines.find((each) => each.inventoryCountLineId === 5102)?.countedQty).toBe(40);
  });

  it('0 을 적으면 센 것으로 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '0');
    await user.click(await screen.findByRole('combobox', { name: /차이 사유/ }));
    await user.click(screen.getByRole('option', { name: '계수 오류' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '이 위치 완료' })).not.toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as { lines: { countedQty: number }[] };

    expect(body.lines[0]?.countedQty).toBe(0);
  });

  it('비블라인드 실물 차이는 공통코드 사유 선택 후 그 값을 PUT 본문에 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const asked: string[] = [];
    mount({ seen, asked });
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '118');
    expect(screen.getByRole('button', { name: '이 위치 완료' })).toBeDisabled();
    await user.click(await screen.findByRole('combobox', { name: /차이 사유/ }));
    await user.click(screen.getByRole('option', { name: '계수 오류' }));
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    const body = (await seen[0]?.json()) as {
      lines: { countedQty: number; varianceReasonCode: string }[];
    };
    expect(body.lines[0]).toMatchObject({ countedQty: 118, varianceReasonCode: 'COUNT_ERROR' });
    expect(asked.some((url) => url.includes('codeGroupCode=VARIANCE_REASON'))).toBe(true);
  });

  it('블라인드 첫 계수는 사유 없이 원래 흐름으로 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ blind: true, seen });
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '118');
    expect(screen.queryByRole('combobox', { name: /차이 사유/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    const body = (await seen[0]?.json()) as { lines: Record<string, unknown>[] };
    expect(body.lines[0]).not.toHaveProperty('varianceReasonCode');
  });

  it('블라인드 기존 계수를 그대로 동봉하면 서버에서 받은 계수 시각과 미입력 사유를 보존한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ blind: true, firstCounted: true, seen });
    await openLocation(user);
    expect((await screen.findByLabelText(QTY_LABEL)).getAttribute('value')).toBe('118');
    expect(screen.queryByRole('combobox', { name: /차이 사유/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    const body = (await seen[0]?.json()) as {
      lines: { countedAt: string; varianceReasonCode?: string }[];
    };
    expect(body.lines[0]?.countedAt).toBe('2026-09-07T09:00:00+09:00');
    expect(body.lines[0]).not.toHaveProperty('varianceReasonCode');
  });

  it('블라인드 기존 계수를 고쳐도 사유를 묻지 않고 앞서 저장된 사유도 보내지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ blind: true, firstCounted: true, firstReason: 'COUNT_ERROR', seen });
    await openLocation(user);
    const field = await screen.findByLabelText(QTY_LABEL);
    expect(screen.queryByRole('combobox', { name: QTY_REASON })).toBeNull();

    await user.clear(field);
    await user.type(field, '120');
    expect(screen.queryByRole('combobox', { name: QTY_REASON })).toBeNull();
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));
    await waitFor(() => expect(seen).toHaveLength(1));

    const body = (await seen[0]?.json()) as { lines: Record<string, unknown>[] };
    expect(body.lines[0]).toMatchObject({ countedQty: 120 });
    expect(body.lines[0]).not.toHaveProperty('varianceReasonCode');
  });

  it('적은 값을 지우면 센 줄 수가 다시 줄어든다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const field = await screen.findByLabelText(QTY_LABEL);
    await user.type(field, '118');

    expect(await screen.findByText('1/2')).toBeTruthy();

    await user.clear(field);

    expect(await screen.findByText('0/2')).toBeTruthy();
  });

  it('아직 세지 않은 줄은 이전 칸을 비워 둔다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const row = rowOf(await screen.findByLabelText(QTY_LABEL));

    expect(within(row).getByText('–')).toBeTruthy();
  });

  it('이미 센 줄은 이전 실사값을 보인다', async () => {
    const user = userEvent.setup();
    mount({ firstCounted: true });
    await openLocation(user);

    const row = rowOf(await screen.findByLabelText(QTY_LABEL));

    expect(within(row).getByText('118')).toBeTruthy();
  });

  it('전산과 다르게 세면 차이를 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '100');

    expect(await screen.findByText('차이 20 EA 부족')).toBeTruthy();
  });

  it('많이 세면 많다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '135');

    expect(await screen.findByText('차이 15 EA 초과')).toBeTruthy();
  });

  it('수량 칸을 누르면 화면 숫자판이 선다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const field = await screen.findByLabelText(QTY_LABEL);

    expect(field).toHaveAttribute('inputmode', 'none');

    await user.click(field);

    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
  });

  it('전산 잔량을 감춘 실사에서는 그 값을 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount({ blind: true });
    await openLocation(user);

    expect(await screen.findByText(/전산 재고를 숨긴 실사입니다/)).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: '전산' })).toBeNull();
  });

  it('한 줄도 적지 않으면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await screen.findByLabelText(QTY_LABEL);

    expect(screen.getByRole('button', { name: '이 위치 완료' })).toBeDisabled();
  });

  it('다시 읽어와도 적어 둔 수량이 남는다', async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    const otherDevice = { counted: false };
    mount({ otherDevice }, queryClient);
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '118');

    otherDevice.counted = true;
    await queryClient.invalidateQueries({ queryKey: ['physical-count-lines'] });

    expect(await screen.findByText('37')).toBeTruthy();
    expect((screen.getByLabelText(QTY_LABEL) as HTMLInputElement).value).toBe('118');
  });

  it('라인이 없는 위치는 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    mount({ emptyLocation: true });
    await openLocation(user);

    expect(await screen.findByText(/이 위치에는 실사 항목이 없습니다/)).toBeTruthy();
  });

  it('연타해도 한 건만 담는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    const button = screen.getByRole('button', { name: '이 위치 완료' });
    button.click();
    button.click();
    button.click();

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });

    const keys = new Set(seen.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });

  it('단말 보관소가 거절하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '이 위치 완료' }));

    expect(await screen.findByText('실물 수량을 저장하지 못했습니다')).toBeTruthy();
  });
});

interface SentLine {
  inventoryCountLineId?: number;
  itemId: number;
  lotId: number | null;
  countedQty: number;
}

const sentLines = async (request: Request | undefined): Promise<SentLine[]> =>
  ((await request?.json()) as { lines: SentLine[] }).lines;

const complete = { name: '이 위치 완료' };

describe('재고실사 LOT 스캔', () => {
  it('목록에 있는 LOT 을 스캔하면 그 항목의 숫자판이 열린다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    scanLocation(LOT_NO);

    const pad = (await screen.findByRole('button', { name: '7' })).closest('.docked-pad');
    expect(pad?.textContent).toContain(LOT_NO);
    expect(signals()).toEqual(['confirm', 'confirm']);
  });

  it('목록에 없는 LOT 은 LOT 과 함께 추가해 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    scanLocation(LOT_ELSEWHERE);
    await user.type(await screen.findByLabelText(/ZZZ-999 .*실물 수량 입력/), '7');
    expect(screen.getByText(/목록에 없는 LOT을 추가했습니다/)).toBeTruthy();
    await user.click(await screen.findByRole('combobox', { name: /ZZZ-999 .*차이 사유/ }));
    await user.click(await screen.findByRole('option', { name: '계수 오류' }));
    await user.click(screen.getByRole('button', complete));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(await sentLines(seen[0])).toEqual([
      expect.objectContaining({ itemId: 2003, lotId: 8900, countedQty: 7 }),
    ]);
  });

  describe('추가할 수 없는 LOT 은 이유를 말하고 추가하지 않는다', () => {
    const refused = messages.physicalCount.scan.refused;
    const scanElsewhere = async (options: Options) => {
      const user = userEvent.setup();
      mount(options);
      await openLocation(user);
      await screen.findByLabelText(QTY_LABEL);
      scanLocation(LOT_ELSEWHERE);
    };
    const notAdded = () => {
      expect(screen.queryByLabelText(/ZZZ-999 .*실물 수량 입력/)).toBeNull();
      expect(screen.queryByText(/목록에 없는 LOT을 추가했습니다/)).toBeNull();
    };

    it('다른 창고에 재고가 있는 LOT', async () => {
      await scanElsewhere({ lotStocks: [{ warehouseId: 1002, onHandQty: 30 }] });
      expect(
        await screen.findByText(refused.otherWarehouse('1공장 생산창고', LOT_ELSEWHERE)),
      ).toBeTruthy();
      notAdded();
    });

    it('재고가 남아 있지 않은 LOT(생산 투입 완료)', async () => {
      await scanElsewhere({ lotStocks: [] });
      expect(await screen.findByText(refused.noStock(LOT_ELSEWHERE))).toBeTruthy();
      notAdded();
    });

    it('이 창고에 두는 품목 유형이 아닌 LOT', async () => {
      await scanElsewhere({ elsewhereItemType: 'FINISHED' });
      expect(await screen.findByText(refused.itemType('완제품', LOT_ELSEWHERE))).toBeTruthy();
      notAdded();
    });

    it('입고 검사 대기 LOT', async () => {
      await scanElsewhere({ lotLifecycle: 'WAITING' });
      expect(await screen.findByText(refused.waiting(LOT_ELSEWHERE))).toBeTruthy();
      notAdded();
    });

    it('재고 목록이 잘려 오면 확인하지 못한 것으로 보고 추가하지 않는다', async () => {
      await scanElsewhere({ lotStocksCut: true });
      expect(await screen.findByText(refused.stockFailed)).toBeTruthy();
      notAdded();
    });

    it('재고는 창고를 거르지 않고 위치별로 묻는다 — 다른 창고 재고를 보기 위해', async () => {
      const stockAsked: URL[] = [];
      await scanElsewhere({ stockAsked });
      await screen.findByLabelText(/ZZZ-999 .*실물 수량 입력/);
      expect(stockAsked.at(-1)?.searchParams.get('groupBy')).toBe('LOCATION');
      expect(stockAsked.at(-1)?.searchParams.has('warehouseId')).toBe(false);
    });

    it('LOT 재고를 확인하지 못하면 추가하지 않는다', async () => {
      await scanElsewhere({ lotStocksDown: true });
      expect(await screen.findByText(refused.stockFailed)).toBeTruthy();
      notAdded();
    });
  });

  it('위치보다 LOT 을 먼저 스캔하면 위치부터 스캔하라고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await pickCount(user);
    await screen.findByLabelText('위치 스캔');

    scanLocation(LOT_ELSEWHERE);

    expect(await screen.findByText(messages.physicalCount.scan.placeFirst)).toBeTruthy();
  });

  it('위치도 LOT 도 아닌 코드는 찾지 못했다고 말하고 세던 위치를 유지한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    scanLocation('NOPE');

    expect(await screen.findByText(messages.physicalCount.scan.notFound('NOPE'))).toBeTruthy();
    expect((screen.getByLabelText(QTY_LABEL) as HTMLInputElement).value).toBe('120');
  });

  it('입력한 수량이 있으면 다른 위치를 스캔해도 먼저 묻는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    scanLocation(OTHER_LOC);
    await user.click(await screen.findByRole('button', { name: messages.taskFlow.discard.cancel }));

    expect(await atLocation(LOC_NAME)).toBeTruthy();
    expect((screen.getByLabelText(QTY_LABEL) as HTMLInputElement).value).toBe('120');
  });
});

describe('재고실사 저장', () => {
  it('200건이 넘는 위치는 모두 불러와, 앞서 센 뒤쪽 항목도 함께 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen, manyLines: 230 });
    await openLocation(user);

    expect(await screen.findByText('1/230')).toBeTruthy();
    expect(screen.getAllByLabelText(/실물 수량 입력/)).toHaveLength(100);

    scanLocation('ABC-123|10|260731|SUP-001|0205');
    await user.click(await screen.findByRole('button', { name: '1' }));
    await user.click(screen.getByRole('button', { name: '0' }));
    expect(screen.getAllByText('3 / 3').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: messages.common.close }));
    await user.click(await screen.findByRole('button', complete));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect((await sentLines(seen[0])).map((each) => each.inventoryCountLineId)).toEqual([
      7205, 7211,
    ]);
    expect(await screen.findByText(messages.physicalCount.sent.left('228'))).toBeTruthy();
  });

  it('쪽을 넘기면 다음 항목을 보인다', async () => {
    const user = userEvent.setup();
    mount({ manyLines: 150 });
    await openLocation(user);

    await user.click((await screen.findAllByRole('button', { name: '다음 쪽' }))[0] as HTMLElement);

    expect(screen.getAllByLabelText(/실물 수량 입력/)).toHaveLength(50);
    expect(screen.getByLabelText(/\|0101 실물 수량 입력/)).toBeTruthy();
  });

  it('불러온 뒤 다른 기기에서 센 항목을 지우지 않고 함께 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const otherDevice = { counted: false };
    mount({ seen, otherDevice, blind: true });
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    otherDevice.counted = true;
    await user.click(screen.getByRole('button', complete));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(await sentLines(seen[0])).toEqual([
      expect.objectContaining({ inventoryCountLineId: 5101, countedQty: 120 }),
      expect.objectContaining({ inventoryCountLineId: 5102, countedQty: 37 }),
    ]);
  });

  it('그사이 전산 재고가 바뀌어 차이가 생기면 보내지 않고 사유를 확인하게 한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const serverSystemQty = { value: 120 };
    mount({ seen, serverSystemQty });
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    serverSystemQty.value = 110;
    await user.click(screen.getByRole('button', complete));

    expect(await screen.findByText(messages.physicalCount.lines.recheck)).toBeTruthy();
    expect(await screen.findByRole('combobox', { name: QTY_REASON })).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  it('입력한 뒤 재고가 움직여도 입력한 순간의 재고와 비교하고 입력한 시각을 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const serverSystemQty = { value: 120 };
    mount({ seen, serverSystemQty });
    await openLocation(user);
    const field = await screen.findByLabelText(QTY_LABEL);

    serverSystemQty.value = 117;
    const before = Date.now();
    await user.type(field, '117');
    const after = Date.now();
    expect(screen.getByRole('combobox', { name: QTY_REASON })).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: QTY_REASON })).toBeNull();
    });

    serverSystemQty.value = 110;
    await user.click(screen.getByRole('button', complete));
    await waitFor(() => expect(seen).toHaveLength(1));

    const body = (await seen[0]?.json()) as {
      occurredAt: string;
      lines: { countedAt: string; countedQty: number; varianceReasonCode?: string }[];
    };
    const countedAt = Date.parse(body.lines[0]?.countedAt ?? '');

    expect(body.lines[0]).toMatchObject({ countedQty: 117 });
    expect(body.lines[0]).not.toHaveProperty('varianceReasonCode');
    expect(countedAt).toBeGreaterThanOrEqual(before);
    expect(countedAt).toBeLessThanOrEqual(after);
    expect(Date.parse(body.occurredAt)).toBeGreaterThan(after);
  });

  it('다시 세어 같은 숫자를 넣으면 지금 재고와 비교하고 새 시각을 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({
      seen,
      firstCounted: true,
      firstReason: 'COUNT_ERROR',
      serverCurrentQty: { value: 118 },
    });
    await openLocation(user);
    const field = await screen.findByLabelText(QTY_LABEL);

    const before = Date.now();
    await user.type(field, '{Backspace}8');
    expect(field).toHaveValue('118');
    await user.click(screen.getByRole('button', complete));
    await waitFor(() => expect(seen).toHaveLength(1));

    const body = (await seen[0]?.json()) as {
      lines: { countedAt: string; countedQty: number; varianceReasonCode?: string }[];
    };

    expect(body.lines[0]).toMatchObject({ countedQty: 118 });
    expect(body.lines[0]).not.toHaveProperty('varianceReasonCode');
    expect(Date.parse(body.lines[0]?.countedAt ?? '')).toBeGreaterThanOrEqual(before);
  });

  it('사유만 바꾸면 앞서 센 시각을 그대로 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({
      seen,
      firstCounted: true,
      firstReason: 'MISPLACED',
      serverCurrentQty: { value: 118 },
    });
    await openLocation(user);
    await user.click(await screen.findByRole('combobox', { name: QTY_REASON }));
    await user.click(await screen.findByRole('option', { name: '계수 오류' }));
    await user.click(screen.getByRole('button', complete));
    await waitFor(() => expect(seen).toHaveLength(1));

    const body = (await seen[0]?.json()) as { lines: Record<string, unknown>[] };

    expect(body.lines[0]).toMatchObject({
      countedQty: 118,
      countedAt: '2026-09-07T09:00:00+09:00',
      varianceReasonCode: 'COUNT_ERROR',
    });
  });

  it('세지 않은 항목이 남으면 같은 위치를 이어서 셀 수 있다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await user.type(await screen.findByLabelText(QTY_LABEL), '120');
    await user.click(screen.getByRole('button', complete));

    expect(await screen.findByText(messages.physicalCount.sent.left('1'))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '이어서 세기' }));

    expect(await atLocation(LOC_NAME)).toBeTruthy();
    expect(await screen.findByLabelText(QTY_LABEL)).toBeTruthy();
  });
});

describe('재고실사 라벨 없는 위치', () => {
  it('위치를 나누지 않은 창고는 스캔 없이 창고 전체로 시작하고 뒤로가기는 실사 목록으로 간다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ zones: [WHOLE], asked });
    await pickCount(user);

    expect(await atLocation('창고 전체')).toBeTruthy();
    await screen.findByLabelText(QTY_LABEL);
    expect(asked.some((url) => url.includes('locationId=3900'))).toBe(true);

    expect(runBackStep()).toBe(true);
    expect(await screen.findByRole('button', { name: new RegExp(COUNT_NO) })).toBeTruthy();
  });

  it('나눈 창고에 위치가 정해지지 않은 재고가 남아 있으면 버튼으로 시작한다', async () => {
    const user = userEvent.setup();
    mount({ zones: [ZONE_A, { ...WHOLE, locationId: 3001 }] });
    await pickCount(user);

    await user.click(await screen.findByRole('button', { name: '위치 미지정 재고 세기' }));

    expect(await atLocation('위치 미지정')).toBeTruthy();
  });

  it('나눈 창고에 라벨 없는 위치의 재고가 없으면 버튼을 두지 않는다', async () => {
    const user = userEvent.setup();
    mount({ zones: [ZONE_A, WHOLE] });
    await pickCount(user);
    await screen.findByText(/실사 위치/);

    expect(screen.queryByRole('button', { name: /재고 세기/ })).toBeNull();
  });
});
