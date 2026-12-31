import type { WarehouseInOut } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { plantToday } from '../../patterns/plant-time';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { InOutHistoryScreen } from './screen';

const t = messages.inoutHistory;

vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: '55' }))}.y` };
});

const row = (over: Partial<WarehouseInOut>): WarehouseInOut => ({
  inventoryTransactionLineId: 1,
  occurredAt: `${plantToday()}T05:00:00Z`,
  transactionTypeCode: 'GOODS_RECEIPT',
  documentNo: 'GR-1',
  documentCount: 1,
  itemId: 1,
  itemCode: 'ABC-0722',
  itemName: '고무 패킹',
  itemSpec: null,
  qty: 600,
  uomCode: 'EA',
  lotCount: 2,
  counterpartTypeCode: 'SUPPLIER',
  counterpartWarehouseId: null,
  counterpartWarehouseCode: null,
  cancelled: false,
  ...over,
});

const ROWS = {
  IN: [
    row({ documentCount: 100 }),
    row({
      inventoryTransactionLineId: 2,
      itemCode: 'ABC-4012',
      counterpartTypeCode: 'WAREHOUSE',
      counterpartWarehouseId: 9,
      counterpartWarehouseCode: 'S540',
      cancelled: true,
    }),
  ],
  OUT: [
    row({
      inventoryTransactionLineId: 3,
      itemCode: 'ABC-9061',
      counterpartTypeCode: 'DISPOSAL',
      occurredAt: '2026-12-30T05:00:00Z',
    }),
    row({
      inventoryTransactionLineId: 4,
      itemCode: 'ABC-1010',
      counterpartTypeCode: 'NEW_KIND' as WarehouseInOut['counterpartTypeCode'],
      occurredAt: '2026-12-29T05:00:00Z',
    }),
  ],
};

const show = (warehouseId: number | null = 21) => {
  const asked: URL[] = [];
  const pathIs =
    (path: string): StubRoute['match'] =>
    (req) =>
      new URL(req.url).pathname === path;
  const routes: StubRoute[] = [
    {
      match: pathIs('/mdm/terminals/55'),
      respond: () => jsonResponse({ terminalId: 55, warehouseId, warehouseName: '자재창고' }),
    },
    {
      match: pathIs('/inventory/warehouse-in-outs'),
      respond: (req) => {
        const url = new URL(req.url);
        asked.push(url);
        const query = url.searchParams.get('itemQuery') ?? '';
        const direction = url.searchParams.get('directionCode') === 'OUT' ? 'OUT' : 'IN';
        const items = ROWS[direction].filter((each) => each.itemCode.includes(query));

        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      },
    },
    {
      match: pathIs('/inventory/warehouse-in-outs/1/lots'),
      respond: (req) => {
        asked.push(new URL(req.url));

        return jsonResponse({
          items: [
            {
              inventoryTransactionLineId: 1,
              documentNo: 'GR-1',
              lotId: 7,
              lotNo: 'LOT-7',
              qty: 600,
              uomCode: 'EA',
              locationId: 5,
              locationCode: 'WH21-A-01',
              locationName: 'WH21-A-01',
              locationAliasName: 'A1.1',
            },
          ],
        });
      },
    },
  ];

  renderWithProviders(
    <MemoryRouter>
      <InOutHistoryScreen />
    </MemoryRouter>,
    { fetch: createStubFetch(routes) },
  );

  return asked;
};

describe('입출고 내역', () => {
  it('이 창고의 오늘 입고를 먼저 보여 주고, 취소한 줄과 보낸 곳을 표시한다', async () => {
    const asked = show();

    const cancelled = (await screen.findByText('ABC-4012')).closest('tr') as HTMLElement;

    expect(within(cancelled).getByText(t.cancelled)).toBeInTheDocument();
    expect(within(cancelled).getByText('S540')).toBeInTheDocument();
    expect(screen.getByText(t.counterpart.SUPPLIER)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.count.IN(2) })).toBeInTheDocument();
    expect(Object.fromEntries(asked[0]?.searchParams ?? [])).toMatchObject({
      warehouseId: '21',
      directionCode: 'IN',
      dateFrom: plantToday(),
      dateTo: plantToday(),
    });
  });

  it('출고 탭에서 여러 날을 조회하면 날짜로 나누고, 모르는 상대는 기타로 표시한다', async () => {
    const user = userEvent.setup();
    show();

    await user.click(await screen.findByRole('tab', { name: t.tabs.OUT }));
    expect(await screen.findByText(t.counterpart.DISPOSAL)).toBeInTheDocument();
    expect(screen.getByText(t.counterpart.OTHER)).toBeInTheDocument();
    expect(screen.queryByText('12-30')).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: new RegExp(messages.common.period.title) }),
    );
    await user.click(screen.getByRole('radio', { name: messages.common.period.presets.week }));
    await user.click(screen.getByRole('button', { name: messages.common.period.submit }));

    expect(await screen.findByText('12-30')).toBeInTheDocument();
    expect(screen.getByText('12-29')).toBeInTheDocument();
  });

  it('품목 검색어를 서버에 보내고, 맞는 내역이 없으면 알린다', async () => {
    const user = userEvent.setup();
    const asked = show();
    await screen.findByText('ABC-0722');
    const search = screen.getByRole('searchbox', { name: messages.common.itemFilter.label });

    await user.type(search, '4012');
    await waitFor(() => {
      expect(screen.queryByText('ABC-0722')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('ABC-4012')).toBeInTheDocument();
    expect(asked.at(-1)?.searchParams.get('itemQuery')).toBe('4012');

    await user.type(search, 'X');
    expect(await screen.findByText(messages.common.itemFilter.noMatch)).toBeInTheDocument();
  });

  it('줄을 누르면 전표와 LOT별 위치를 보여 주고, 뒤로 가면 목록과 검색어가 남는다', async () => {
    const user = userEvent.setup();
    const asked = show();
    await screen.findByText('ABC-0722');
    await user.type(screen.getByRole('searchbox'), '0722');

    await user.click(screen.getByText('ABC-0722'));

    expect(await screen.findByText('A1.1')).toBeInTheDocument();
    expect(screen.getByText('LOT-7')).toBeInTheDocument();
    expect(screen.getByText(t.documents('GR-1', 99))).toBeInTheDocument();
    expect(Object.fromEntries(asked.at(-1)?.searchParams ?? [])).toEqual({
      warehouseId: '21',
      directionCode: 'IN',
    });

    runBackStep();
    expect(await screen.findByRole('searchbox')).toHaveValue('0722');
  });

  it('창고가 지정되지 않은 기기는 조회하지 않고 알린다', async () => {
    const asked = show(null);

    expect(await screen.findByText(t.noWarehouse)).toBeInTheDocument();
    expect(asked).toEqual([]);
  });
});
