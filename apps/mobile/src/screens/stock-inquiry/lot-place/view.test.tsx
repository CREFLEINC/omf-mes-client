import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
  itemTextsRoute,
} from '../../../test/api-harness';
import { signal } from '../../../patterns/scan-feedback';
import { ScreenTitleProvider, useCurrentScreenTitle } from '../../../patterns/screen-title';
import { StockInquiryScreen } from '../screen';

vi.mock('../../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

const TitleProbe = () => {
  const title = useCurrentScreenTitle();
  return title === null ? null : <h1>{title}</h1>;
};

const SCANNED = 'RM-1001|12.5|260731|SUP-001|0001';

const page = { page: 0, size: 20, totalElements: 1, totalPages: 1 };

const lotRow = {
  lotId: 4,
  lotNo: SCANNED,
  itemId: 31,
  lotTypeCode: 'MATERIAL',
  plantId: 1,
  initialQty: 120,
  uomId: 41,
  sourceTypeCode: 'RECEIPT',
  sourceId: 1,
  statusCode: 'ACTIVE',
};

const balanceRow = (overrides: Record<string, unknown> = {}) => ({
  groupBy: 'LOCATION',
  warehouseId: 11,
  warehouseName: '1공장 자재창고',
  locationId: 21,
  locationCode: 'A-01-03',
  locationName: '3단 선반',
  itemId: 31,
  itemCode: 'ABC-123',
  lotId: 4,
  ownershipTypeCode: 'OWNED',
  onHandQty: 120,
  reservedQty: 20,
  pickedQty: 0,
  blockedQty: 0,
  availableQty: 100,
  uomId: 41,
  ...overrides,
});

const route = (pathname: string, body: unknown): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: () => jsonResponse(body),
});

const noLocation = route('/mdm/locations', { items: [], page });

interface StubOptions {
  balances?: unknown[];
  holds?: unknown[];
  lots?: unknown[];
}

const stub = (options: StubOptions = {}) =>
  createStubFetch([
    noLocation,
    route('/trace/lots', { items: options.lots ?? [lotRow], page }),
    route('/inventory/balances', { items: options.balances ?? [balanceRow()], page }),
    route('/trace/lots/4/holds', { items: options.holds ?? [] }),
    route('/mdm/code-values', { items: [], page }),
    route('/mdm/warehouses/11', { warehouse: { warehouseName: '1공장 자재창고' } }),
    route('/mdm/locations/21', {
      location: { locationCode: 'A-01-03', locationName: '3단 선반' },
    }),
    route('/mdm/locations/22', { location: { locationCode: 'B-02-01', locationName: '평치장' } }),
    itemTextsRoute(() => ({ itemCode: 'ABC-123' })),
    route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page }),
  ]);

const scan = async (value = SCANNED) => {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('LOT 또는 위치 라벨 스캔'), `${value}{Enter}`);
  return user;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(signal).mockClear();
});

const placeRows = (): string[][] =>
  within(screen.getByRole('region', { name: '위치' }))
    .getAllByRole('row')
    .filter((row) => within(row).queryAllByRole('cell').length > 0)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent ?? ''),
    );

describe('재고 조회에서 스캔한 LOT 위치', () => {
  it('스캔하기 전에는 결과를 보이지 않는다', () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub() });

    expect(screen.getByLabelText('LOT 또는 위치 라벨 스캔')).toBeInTheDocument();
    expect(screen.queryByText('보유')).not.toBeInTheDocument();
  });

  it('스캔한 LOT 번호를 원문 그대로 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub() });
    await scan();

    expect(await screen.findByText(SCANNED)).toBeInTheDocument();
  });

  it('어느 화면인지 셸에 넘겨 알린다', () => {
    renderWithProviders(
      <ScreenTitleProvider>
        <TitleProbe />
        <StockInquiryScreen />
      </ScreenTitleProvider>,
      { fetch: stub() },
    );

    expect(screen.getByRole('heading', { name: '재고 조회' })).toBeInTheDocument();
  });

  it('품목 코드를 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub() });
    await scan();

    expect(await screen.findByText('ABC-123')).toBeInTheDocument();
  });

  it('LOT은 있는데 재고가 잡힌 자리가 없으면 그렇게 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub({ balances: [] }) });
    await scan();

    expect(await screen.findByText('재고가 있는 위치가 없습니다')).toBeInTheDocument();
  });

  it('G2 L16 대기 자재 관리 LOT 은 위치 없음 대신 「아직 입하되지 않은 LOT」로 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ lots: [{ ...lotRow, lifecycleStatusCode: 'WAITING' }], balances: [] }),
    });
    await scan();

    expect(await screen.findByText('아직 입하되지 않은 LOT')).toBeInTheDocument();
    expect(screen.queryByText('재고가 있는 위치가 없습니다')).not.toBeInTheDocument();
  });

  it('G2 L16 폐기 자재 관리 LOT 은 「폐기된 LOT」로 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ lots: [{ ...lotRow, lifecycleStatusCode: 'VOIDED' }], balances: [] }),
    });
    await scan();

    expect(await screen.findByText('폐기된 LOT')).toBeInTheDocument();
  });

  it('같은 자리라도 상태가 다른 잔액은 따로 보인다', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        balances: [
          balanceRow({ inventoryStatusCode: 'AVAILABLE', onHandQty: 90 }),
          balanceRow({ inventoryStatusCode: 'IN_TRANSIT', onHandQty: 30 }),
        ],
      }),
    });
    await scan();

    expect(await screen.findByRole('heading', { name: '위치 2곳' })).toBeInTheDocument();
    expect(screen.getAllByText('3단 선반')).toHaveLength(2);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('same key');
  });

  it('불량 LOT 은 가용이 없는 까닭을 위치 옆에 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        balances: [
          balanceRow({ qualityStatusCode: 'DEFECTIVE', blockedQty: 120, availableQty: 0 }),
        ],
      }),
    });
    await scan();
    await screen.findByText('1공장 자재창고');

    expect(placeRows()[0]?.[0]).toBe('3단 선반불량');
  });

  it('스캔하기 전에는 단위 목록도 부르지 않는다', () => {
    const seen: string[] = [];
    renderWithProviders(<StockInquiryScreen />, {
      fetch: (request) => {
        seen.push(new URL(request.url).pathname);
        return Promise.resolve(jsonResponse({ items: [], page }));
      },
    });

    expect(seen).toEqual([]);
  });

  it('창고와 위치를 이름으로 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub() });
    await scan();

    expect(await screen.findByText('1공장 자재창고')).toBeInTheDocument();
    expect(placeRows()[0]?.[0]).toBe('3단 선반');
  });

  it('별칭이 있으면 이름 대신 별칭만 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ locationAliasName: 'A1.1' })] }),
    });
    await scan();
    await screen.findByText('1공장 자재창고');

    expect(placeRows()[0]?.[0]).toBe('A1.1');
  });

  it('위치 이름이 코드와 같으면 코드를 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        balances: [balanceRow({ locationCode: 'RKW9-Z01-R001', locationName: 'RKW9-Z01-R001' })],
      }),
    });
    await scan();
    await screen.findByText('1공장 자재창고');

    expect(placeRows()[0]?.[0]).toBe('RKW9-Z01-R001');
  });

  it('위치 한 곳이 표 한 줄이다 - 예약이 있으면 예약 칸까지', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        balances: [balanceRow({ onHandQty: 45000, availableQty: 44000, reservedQty: 1000 })],
      }),
    });
    await scan();
    await screen.findByText('1공장 자재창고');

    expect(screen.getByRole('columnheader', { name: '예약' })).toBeInTheDocument();
    expect(placeRows()).toEqual([['3단 선반', '45,000EA', '44,000', '1,000']]);
  });

  it('예약된 수량이 없으면 예약 칸을 두지 않는다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ reservedQty: 0, availableQty: 120 })] }),
    });
    await scan();
    await screen.findByText('1공장 자재창고');

    expect(screen.queryByRole('columnheader', { name: '예약' })).toBeNull();
    expect(placeRows()).toEqual([['3단 선반', '120EA', '120']]);
  });

  it('품목명을 품목 코드 아래에 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ itemName: 'CONNECTOR TERMINAL' })] }),
    });
    await scan();

    expect(await screen.findByText('CONNECTOR TERMINAL')).toBeInTheDocument();
  });

  it('가용 수량은 서버가 준 값을 그대로 그린다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ availableQty: 77 })] }),
    });
    await scan();

    await screen.findByText('1공장 자재창고');
    expect(placeRows()[0]?.[2]).toBe('77');
  });

  it('보유 수량이 음수여도 값을 보이고 확인을 청한다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ onHandQty: -5 })] }),
    });
    await scan();

    await screen.findByText('1공장 자재창고');
    expect(placeRows()[0]?.[1]).toBe('-5EA');
    expect(screen.getByText('마이너스 재고입니다')).toBeInTheDocument();
  });

  it('수량이 0인 자리는 감추지 않고 소진으로 표시한다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ onHandQty: 0 })] }),
    });
    await scan();

    await screen.findByText('1공장 자재창고');
    expect(placeRows()[0]?.[1]).toBe('소진');
  });

  it('여러 자리에 나뉘면 수량이 많은 자리를 먼저 보인다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        balances: [
          balanceRow({
            locationId: 22,
            locationCode: 'B-02-01',
            locationName: '평치장',
            onHandQty: 30,
          }),
          balanceRow({ locationId: 21, onHandQty: 90 }),
        ],
      }),
    });
    await scan();

    expect(await screen.findByRole('heading', { name: '위치 2곳' })).toBeInTheDocument();
    expect(placeRows().map((cells) => cells[0])).toEqual(['3단 선반', '평치장']);
  });

  it('LOT 단위로 나뉘지 않는 잔액은 LOT 무관으로 표시한다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({ balances: [balanceRow({ lotId: null })] }),
    });
    await scan();

    await screen.findByText('1공장 자재창고');
    expect(placeRows()[0]?.[0]).toBe('3단 선반(LOT 없음)');
  });

  it('보류가 걸려 있으면 경고로 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        holds: [
          {
            lotHoldId: 1,
            lotId: 4,
            reasonCode: 'IQC_WAIT',
            statusCode: 'HELD',
            heldAt: '2026-08-27T00:00:00Z',
            holdQty: 20,
            uomId: 41,
            releaseCondition: '수입검사 합격',
          },
        ],
      }),
    });
    await scan();

    expect(await screen.findByRole('alert')).toHaveTextContent('보류 중');
    expect(screen.getByText(/20 EA 보류/)).toBeInTheDocument();
    expect(screen.getByText(/해제 조건: 수입검사 합격/)).toBeInTheDocument();
  });

  it('보류가 아직 오지 않았으면 확인 중임을 알린다', async () => {
    let releaseHolds = () => {};
    const held = new Promise<void>((resolve) => {
      releaseHolds = resolve;
    });
    renderWithProviders(<StockInquiryScreen />, {
      fetch: async (request) => {
        if (new URL(request.url).pathname === '/trace/lots/4/holds') {
          await held;
          return jsonResponse({ items: [] });
        }
        return stub()(request);
      },
    });
    await scan();

    expect(await screen.findByText('보류 여부를 확인하는 중입니다')).toBeInTheDocument();
    releaseHolds();
  });

  it('하나가 실패해도 남은 조회의 진행을 계속 알린다', async () => {
    let releaseBalances = () => {};
    const held = new Promise<void>((resolve) => {
      releaseBalances = resolve;
    });
    renderWithProviders(<StockInquiryScreen />, {
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        if (path === '/trace/lots/4/holds') {
          return jsonResponse({ code: 'INTERNAL' }, { status: 500 });
        }
        if (path === '/inventory/balances') {
          await held;
          return jsonResponse({ items: [balanceRow()], page });
        }
        return stub()(request);
      },
    });
    await scan();
    await screen.findByText('보류 여부를 확인하지 못했습니다');

    expect(screen.getByRole('status', { name: '조회 중입니다' })).toBeInTheDocument();
    releaseBalances();
  });

  it('같은 자리·같은 상태라도 품목이 다르면 따로 보인다', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        balances: [
          balanceRow({ lotId: null, itemId: 31, onHandQty: 90 }),
          balanceRow({ lotId: null, itemId: 32, onHandQty: 30 }),
        ],
      }),
    });
    await scan();

    expect(await screen.findByRole('heading', { name: '위치 2곳' })).toBeInTheDocument();
    expect(placeRows()).toHaveLength(2);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('same key');
  });

  it('다시 시도는 실패한 조회만 다시 부른다', async () => {
    const seen: string[] = [];
    let holdsFails = true;
    const user = userEvent.setup();
    renderWithProviders(<StockInquiryScreen />, {
      fetch: (request) => {
        const path = new URL(request.url).pathname;
        seen.push(path);
        if (path === '/trace/lots/4/holds' && holdsFails) {
          return Promise.resolve(jsonResponse({ code: 'INTERNAL' }, { status: 500 }));
        }
        return stub()(request);
      },
    });
    await user.type(screen.getByLabelText('LOT 또는 위치 라벨 스캔'), `${SCANNED}{Enter}`);
    await screen.findByText('보류 여부를 확인하지 못했습니다');

    holdsFails = false;
    seen.length = 0;
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    await screen.findByText('1공장 자재창고');

    expect(seen).toEqual(['/trace/lots/4/holds']);
  });

  it('보류를 확인하지 못하면 없는 것처럼 두지 않는다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: createStubFetch([
        noLocation,
        route('/trace/lots', { items: [lotRow], page }),
        route('/inventory/balances', { items: [balanceRow()], page }),
        {
          match: (request) => new URL(request.url).pathname === '/trace/lots/4/holds',
          respond: () => jsonResponse({ code: 'INTERNAL' }, { status: 500 }),
        },
        route('/mdm/warehouses/11', { warehouse: { warehouseName: '1공장 자재창고' } }),
        route('/mdm/locations/21', {
          location: { locationCode: 'A-01-03', locationName: '3단 선반' },
        }),
        itemTextsRoute(() => ({ itemCode: 'ABC-123' })),
        route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page }),
      ]),
    });
    await scan();

    expect(await screen.findByText('보류 여부를 확인하지 못했습니다')).toBeInTheDocument();
    expect(screen.getByText('1공장 자재창고')).toBeInTheDocument();
  });

  it('없는 번호를 스캔하면 앞 결과를 지운다', async () => {
    const lots = [lotRow];
    renderWithProviders(<StockInquiryScreen />, {
      fetch: createStubFetch([
        noLocation,
        {
          match: (request) => new URL(request.url).pathname === '/trace/lots',
          respond: (request) =>
            jsonResponse({
              items: lots.filter(
                (each) => each.lotNo === new URL(request.url).searchParams.get('lotNo'),
              ),
              page,
            }),
        },
        route('/inventory/balances', { items: [balanceRow()], page }),
        route('/trace/lots/4/holds', { items: [] }),
        route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page }),
      ]),
    });
    await scan();
    await screen.findByText('1공장 자재창고');

    await scan('RM-1001|12.5|260731|SUP-001');

    expect(
      await screen.findByText(
        '등록되지 않은 LOT이나 위치입니다. 스캔한 번호: RM-1001|12.5|260731|SUP-001',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('1공장 자재창고')).not.toBeInTheDocument();
  });

  it('보류 수량이 없으면 전량 보류로 읽는다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: stub({
        holds: [
          {
            lotHoldId: 1,
            lotId: 4,
            reasonCode: 'IQC_WAIT',
            statusCode: 'HELD',
            heldAt: '2026-08-27T00:00:00Z',
            holdQty: null,
          },
        ],
      }),
    });
    await scan();

    expect(await screen.findByText('전량 보류')).toBeInTheDocument();
  });

  it('없는 LOT이면 등록되지 않았다고 읽은 번호와 함께 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub({ lots: [] }) });
    await scan();

    expect(
      await screen.findByText(`등록되지 않은 LOT이나 위치입니다. 스캔한 번호: ${SCANNED}`),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(signals()).toEqual(['reject']);
    });
  });

  it('분할 LOT 번호도 그대로 조회한다', async () => {
    const SPLIT = 'RM-1001|12.5|260731|SUP-001|0001-S1';
    const asked: (string | null)[] = [];
    renderWithProviders(<StockInquiryScreen />, {
      fetch: createStubFetch([
        noLocation,
        {
          match: (request) => new URL(request.url).pathname === '/trace/lots',
          respond: (request) => {
            asked.push(new URL(request.url).searchParams.get('lotNo'));
            return jsonResponse({ items: [{ ...lotRow, lotNo: SPLIT }], page });
          },
        },
        route('/inventory/balances', { items: [balanceRow()], page }),
        route('/trace/lots/4/holds', { items: [] }),
        route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page }),
      ]),
    });
    await scan(SPLIT);

    expect(await screen.findByText('1공장 자재창고')).toBeInTheDocument();
    expect(asked).toEqual([SPLIT]);
    expect(screen.getByText(SPLIT)).toBeInTheDocument();
  });

  it('스캔한 뒤에도 스캔 칸은 비워지고 포커스가 남는다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub({ lots: [] }) });
    await scan('0001234500');

    const field = screen.getByLabelText('LOT 또는 위치 라벨 스캔');
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('없는 번호 뒤에 맞는 라벨을 스캔하면 오류가 사라진다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: createStubFetch([
        noLocation,
        {
          match: (request) => new URL(request.url).pathname === '/trace/lots',
          respond: (request) =>
            jsonResponse({
              items: [lotRow].filter(
                (each) => each.lotNo === new URL(request.url).searchParams.get('lotNo'),
              ),
              page,
            }),
        },
        route('/inventory/balances', { items: [balanceRow()], page }),
        route('/trace/lots/4/holds', { items: [] }),
        route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page }),
      ]),
    });
    await scan('0001234500');
    await screen.findByText(/등록되지 않은 LOT이나 위치입니다/);

    await scan();

    expect(await screen.findByText('1공장 자재창고')).toBeInTheDocument();
    expect(screen.queryByText(/등록되지 않은 LOT이나 위치입니다/)).not.toBeInTheDocument();
  });

  it('서버에 닿지 못하면 오프라인이라고 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    await scan();

    expect(await screen.findByText('오프라인이라 조회할 수 없습니다')).toBeInTheDocument();
  });

  it('서버가 오류를 주면 다시 시도를 낸다', async () => {
    renderWithProviders(<StockInquiryScreen />, {
      fetch: createStubFetch([
        noLocation,
        {
          match: (request) => new URL(request.url).pathname === '/trace/lots',
          respond: () => jsonResponse({ code: 'INTERNAL' }, { status: 500 }),
        },
      ]),
    });
    await scan();

    expect(await screen.findByText('조회하지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByText('오프라인이라 조회할 수 없습니다')).not.toBeInTheDocument();
  });

  it('결과를 보는 중에 다음 자재를 스캔하면 그 결과로 바뀐다 - [다음 스캔] 단추는 없다', async () => {
    const OTHER = 'RM-2002|5|260731|SUP-001|0002';
    renderWithProviders(<StockInquiryScreen />, {
      fetch: createStubFetch([
        noLocation,
        {
          match: (request) => new URL(request.url).pathname === '/trace/lots',
          respond: (request) => {
            const lotNo = new URL(request.url).searchParams.get('lotNo');

            return jsonResponse({
              items: lotNo === OTHER ? [{ ...lotRow, lotId: 5, lotNo: OTHER }] : [lotRow],
              page,
            });
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/inventory/balances',
          respond: (request) =>
            jsonResponse({
              items: [
                new URL(request.url).searchParams.get('lotId') === '5'
                  ? balanceRow({ lotId: 5, warehouseId: 12, warehouseName: '2공장 자재창고' })
                  : balanceRow(),
              ],
              page,
            }),
        },
        route('/trace/lots/4/holds', { items: [] }),
        route('/trace/lots/5/holds', { items: [] }),
        route('/mdm/uoms', { items: [{ uomId: 41, uomCode: 'EA' }], page }),
      ]),
    });
    await scan();
    await screen.findByText('1공장 자재창고');
    expect(screen.queryByRole('button', { name: '다음 스캔' })).toBeNull();

    await scan(OTHER);

    expect(await screen.findByText('2공장 자재창고')).toBeInTheDocument();
    expect(screen.queryByText('1공장 자재창고')).not.toBeInTheDocument();
    expect(screen.getByLabelText('LOT 또는 위치 라벨 스캔')).toHaveFocus();
  });

  it('재고가 있는 위치를 찾으면 받아들였다고 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub() });
    await scan();
    await screen.findByText('1공장 자재창고');

    await waitFor(() => {
      expect(signals()).toEqual(['confirm']);
    });
  });

  it('LOT 은 있는데 재고가 있는 위치가 없으면 확인하라고 알린다', async () => {
    renderWithProviders(<StockInquiryScreen />, { fetch: stub({ balances: [] }) });
    await scan();
    await screen.findByText('재고가 있는 위치가 없습니다');

    await waitFor(() => {
      expect(signals()).toEqual(['warn']);
    });
  });
});
