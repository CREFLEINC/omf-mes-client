import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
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
}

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
    respond: (req) =>
      jsonResponse({
        items: [
          {
            locationId:
              new URL(req.url).searchParams.get('locationCode') === OTHER_LOC ? 3002 : 3001,
            warehouseId: 1001,
            locationCode:
              new URL(req.url).searchParams.get('locationCode') === OTHER_LOC
                ? OTHER_LOC
                : LOC_CODE,
            locationName: 'A구역 01열 03단',
            isActive: true,
          },
        ],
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
        return jsonResponse({ items: [] });
      }

      if (options.emptyLocation === true) {
        return jsonResponse({ items: [], page });
      }

      if (new URL(req.url).searchParams.get('uncountedOnly') === 'true') {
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
              line({ inventoryCountLineId: 6000 + at, counted: false, locationCode }),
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
            new URL(req.url).pathname.startsWith('/mdm/items'),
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
    },
  ]),
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [{ warehouseId: 1001, warehouseCode: 'WH-1', warehouseName: '1공장 자재창고' }],
        page,
      }),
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
  const field = screen.getByLabelText('위치 스캔') as HTMLInputElement;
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

const openLocation = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickCount(user);
  scanLocation(LOC_CODE);
  await screen.findByText(`위치 ${LOC_CODE}`);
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

    expect(await screen.findByLabelText(QTY_LABEL)).toBeTruthy();
    expect(screen.getByText('전산 재고 120 EA')).toBeTruthy();
  });

  it('실사 위치를 말한다', async () => {
    const user = userEvent.setup();
    mount();

    await pickCount(user);

    expect(await screen.findByText(new RegExp(`실사 위치.*${LOC_CODE}`))).toBeTruthy();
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

    expect(await screen.findByText('진행 0 / 2')).toBeTruthy();

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    expect(await screen.findByText('진행 1 / 2')).toBeTruthy();
  });

  it('이 위치 진행을 막대로도 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const bar = await screen.findByRole('progressbar', { name: '진행' });

    expect(bar.getAttribute('aria-valuenow')).toBe('0');

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    await waitFor(() => {
      expect(screen.getByRole('progressbar', { name: '진행' }).getAttribute('aria-valuenow')).toBe(
        '1',
      );
    });
  });

  it('앞뒤 라인으로 옮기면 그 칸에 커서가 간다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);

    await user.click(screen.getByRole('button', { name: '다음 항목' }));

    await waitFor(() => {
      expect(document.activeElement).toBe(fields[1]);
    });
  });

  it('앞뒤 라인으로 옮기면 그 라인이 보이게 스크롤한다', async () => {
    const user = userEvent.setup();
    const seen: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      seen.push(this);
    };

    try {
      mount();
      await openLocation(user);

      const fields = await screen.findAllByLabelText(/실물 수량 입력/);
      await user.click(fields[0] as HTMLInputElement);
      seen.length = 0;

      await user.click(screen.getByRole('button', { name: '다음 항목' }));

      await waitFor(() => {
        expect(seen).not.toHaveLength(0);
      });
      const target = seen[seen.length - 1];

      expect(target?.tagName).toBe('INPUT');
      expect(target?.getAttribute('aria-label')).toContain('RM-1001');
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('앞서 선택한 사유를 그대로 보인다', async () => {
    const user = userEvent.setup();
    mount({ firstCounted: true, firstReason: 'COUNT_ERROR' });
    await openLocation(user);

    const combo = await screen.findByRole('combobox', { name: QTY_REASON });

    expect(combo.textContent).toContain('계수 오류');
  });

  it('숫자판에서 앞뒤 줄로 옮긴다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const fields = await screen.findAllByLabelText(/실물 수량 입력/);
    await user.click(fields[0] as HTMLInputElement);

    const pad = () => screen.getByRole('button', { name: '7' }).closest('.docked-pad');

    expect(pad()?.textContent).toContain('ABC-123');
    expect(screen.getByRole('button', { name: '이전 항목' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '다음 항목' }));

    expect(pad()?.textContent).toContain('RM-1001');
    expect(screen.getByRole('button', { name: '다음 항목' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '이전 항목' }));

    expect(pad()?.textContent).toContain('ABC-123');
  });

  it('숫자판은 줄 목록 밖에 선다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await user.click(await screen.findByLabelText(QTY_LABEL));

    const key = await screen.findByRole('button', { name: '7' });

    expect(key.closest('.physical-count__line')).toBeNull();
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

    expect(card.textContent).toContain('1공장 자재창고');
    expect(card.textContent).toContain('정기');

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
    await screen.findByText(`위치 ${OTHER_LOC}`);

    await waitFor(() => {
      expect(screen.queryByLabelText(/ZZZ-999 실물 수량 입력/)).toBeNull();
    });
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

    expect(screen.queryByRole('progressbar', { name: '실사 진행' })).toBeNull();
  });

  it('선택한 실사의 진행을 말한다', async () => {
    const user = userEvent.setup();
    mount();

    await pickCount(user);

    expect(await screen.findByText('진행 38 / 120')).toBeTruthy();
  });

  it('수량 옆에 단위를 세운다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    expect(await screen.findByText('전산 재고 120 EA')).toBeTruthy();
  });

  it('블라인드는 장부 자리를 가린 채로 남긴다', async () => {
    const user = userEvent.setup();
    mount({ blind: true });
    await openLocation(user);

    await screen.findAllByText(/전산 재고 ▪▪▪/);

    expect(screen.getAllByText(/전산 재고 ▪▪▪/)).toHaveLength(2);
  });

  it('줄 이름을 눈에 보이는 자리에 한 번만 세운다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);
    await screen.findByLabelText(QTY_LABEL);

    const shown = LOT_NO;
    const seen = screen.getAllByText((_, node) => node?.textContent?.includes(shown) === true);
    const leaves = seen.filter((node) => node.children.length === 0);

    expect(leaves).toHaveLength(1);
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

  it('아직 세지 않은 줄임을 화면이 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    expect(await screen.findAllByText('아직 실사하지 않은 항목입니다')).toHaveLength(2);
  });

  it('값을 적은 줄에는 아직 세지 않았다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    await user.type(await screen.findByLabelText(QTY_LABEL), '120');

    await waitFor(() => {
      expect(screen.getAllByText('아직 실사하지 않은 항목입니다')).toHaveLength(1);
    });
  });

  it('적은 값을 지우면 아직 세지 않았다고 다시 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openLocation(user);

    const field = await screen.findByLabelText(QTY_LABEL);
    await user.type(field, '118');
    await user.clear(field);

    await waitFor(() => {
      expect(screen.getAllByText('아직 실사하지 않은 항목입니다')).toHaveLength(2);
    });
  });

  it('이미 센 줄은 이전 실사값을 보인다', async () => {
    const user = userEvent.setup();
    mount({ firstCounted: true });
    await openLocation(user);

    expect(await screen.findByText('이전 실사 수량 118 EA')).toBeTruthy();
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
    expect(screen.queryByText(/^전산 재고 \d/)).toBeNull();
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

    expect(await screen.findByText('이전 실사 수량 37 EA')).toBeTruthy();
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
