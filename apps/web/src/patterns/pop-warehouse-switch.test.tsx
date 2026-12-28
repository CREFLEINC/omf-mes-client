import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from './pop-identity';
import { PuToastHost } from './pop-uniform';
import { useHoldWarehouse, type WarehouseHold } from './pop-warehouse-hold';
import { usePopWarehouseReturn } from './pop-warehouse-return';
import { PopWarehouseSwitch } from './pop-warehouse-switch';
import { popWorkWarehouse, usePopWorkWarehouseId } from './pop-work-warehouse';
import { setWorkerSession } from './worker-session';

const t = messages.popChrome.header.warehouseSwitch;

const WAREHOUSES = [
  {
    warehouseId: 31,
    warehouseCode: 'WH31',
    warehouseName: '원자재',
    warehouseTypeCode: 'MATERIAL',
  },
  {
    warehouseId: 32,
    warehouseCode: 'WH32',
    warehouseName: '부자재',
    warehouseTypeCode: 'MATERIAL',
  },
];
const DEFAULT_ID = 32;
const COUNTS: Record<string, number> = { '31': 4, '32': 7 };

const refresh = vi.fn(() => Promise.resolve());

const Host = ({ hold, isStale }: { hold: WarehouseHold | null; isStale: boolean }) => {
  const chosenId = usePopWorkWarehouseId();
  useHoldWarehouse(hold ?? 'unsaved', hold !== null);
  usePopWarehouseReturn({
    defaultId: DEFAULT_ID,
    isStale: isStale && chosenId !== null,
    refresh,
  });

  return (
    <PopIdentityProvider
      value={{
        ...UNKNOWN_POP_IDENTITY,
        workerNo: '2048',
        warehouseId: chosenId ?? DEFAULT_ID,
        defaultWarehouseId: DEFAULT_ID,
        warehouses: WAREHOUSES,
      }}
    >
      <PopWarehouseSwitch warehouses={WAREHOUSES} title="창고">
        {String(chosenId ?? DEFAULT_ID)}
      </PopWarehouseSwitch>
      <PuToastHost />
    </PopIdentityProvider>
  );
};

const seen: Request[] = [];

const Page = ({ hold }: { hold: WarehouseHold | null }) => {
  const [isStale, setStale] = useState(false);

  return (
    <>
      <Host hold={hold} isStale={isStale} />
      <button type="button" onClick={() => setStale(true)}>
        지정 해제
      </button>
    </>
  );
};

const setup = (hold: WarehouseHold | null = null) =>
  renderWithProviders(<Page hold={hold} />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/logistics/picking-orders',
        respond: (request) => {
          seen.push(request);
          const id = new URL(request.url).searchParams.get('warehouseId') ?? '';
          return jsonResponse({ items: [], page: { page: 1, size: 1, total: COUNTS[id] ?? 0 } });
        },
      },
    ]),
  });

const openList = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByTitle('창고'));
  return screen.findByRole('listbox', { name: t.title });
};

afterEach(() => {
  seen.length = 0;
  refresh.mockClear();
  act(() => {
    popWorkWarehouse.rememberDefault(null);
    popWorkWarehouse.clear();
    popWorkWarehouse.takeRevoked();
    setWorkerSession(null);
  });
});

describe('POP 창고 전환', () => {
  it('창고마다 출고 요청 건수를 보이고, 선택하면 그 창고로 바뀐다', async () => {
    const user = userEvent.setup();
    setup();
    const list = await openList(user);

    await waitFor(() => {
      expect(within(list).getByRole('option', { name: /WH31/ })).toHaveTextContent('4');
    });
    expect(within(list).getByRole('option', { name: /WH32/ })).toHaveTextContent('7');
    expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('WH32');
    expect(seen.map((request) => request.headers.get('X-Warehouse-Id')).sort()).toEqual([
      '31',
      '32',
    ]);

    await user.click(within(list).getByRole('option', { name: /WH31/ }));
    expect(popWorkWarehouse.current()).toBe(31);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('기본 창고를 선택하면 선택 기록을 지워 기본 창고를 따른다', async () => {
    const user = userEvent.setup();
    popWorkWarehouse.choose(31, '2048');
    setup();

    await user.click(within(await openList(user)).getByRole('option', { name: /WH32/ }));
    expect(popWorkWarehouse.current()).toBeNull();
  });

  it('입력한 내용이 있으면 먼저 묻고, 취소하면 그대로 둔다', async () => {
    const user = userEvent.setup();
    setup('unsaved');

    await user.click(within(await openList(user)).getByRole('option', { name: /WH31/ }));
    expect(await screen.findByRole('dialog', { name: t.ask('WH31') })).toHaveTextContent(t.loss);
    await user.click(screen.getByRole('button', { name: t.cancel }));
    expect(popWorkWarehouse.current()).toBeNull();

    await user.click(within(await openList(user)).getByRole('option', { name: /WH31/ }));
    await user.click(await screen.findByRole('button', { name: t.proceed }));
    expect(popWorkWarehouse.current()).toBe(31);
  });

  it('인쇄나 저장이 진행 중이면 창고를 바꿀 수 없다', () => {
    setup('running');
    expect(screen.getByTitle('창고')).toBeDisabled();
  });

  it('지정에서 빠진 창고를 쓰고 있었으면 기본 창고로 돌아와 알린다', async () => {
    const user = userEvent.setup();
    popWorkWarehouse.choose(31, '2048');
    setup();

    await user.click(screen.getByRole('button', { name: '지정 해제' }));

    expect(await screen.findByText(t.returned)).toBeInTheDocument();
    expect(popWorkWarehouse.current()).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('다른 사번으로 바뀌면 알림 없이 기본 창고에서 시작한다', () => {
    const sessionOf = (workerNo: string) => ({
      worker: { workerNo } as never,
      assignedAt: '2026-12-25T00:00:00Z',
      isOtherPlant: false,
    });
    popWorkWarehouse.choose(31, '2048');
    setup();

    act(() => {
      setWorkerSession(sessionOf('2048'));
    });
    expect(popWorkWarehouse.current()).toBe(31);
    act(() => {
      setWorkerSession(sessionOf('2049'));
    });
    expect(popWorkWarehouse.current()).toBeNull();
    expect(screen.queryByText(t.returned)).toBeNull();
  });
});
