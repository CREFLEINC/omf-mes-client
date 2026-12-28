import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { itemFixtures } from './fixtures';
import { ItemExtendedAttrsScreen } from './screen';
import type { Item } from './types';

const PLANT_ID = 11;
const ASSIGN_PATH = '/mdm/item-production-warehouses:assign';

const material = (itemId: number, warehouseId: number | null): Item => ({
  ...itemFixtures[0]!,
  itemId,
  itemCode: `SYN-MAT-${String(itemId)}`,
  itemTypeCode: 'RAW_MATERIAL',
  productionWarehouses:
    warehouseId === null
      ? []
      : [{ plantId: PLANT_ID, warehouseId, warehouseCode: 'SYN-P1', warehouseName: 'A' }],
});

const ITEMS: Item[] = [
  material(2001, 61),
  material(2002, null),
  { ...material(2003, null), itemCode: 'SYN-FIN-2003', itemTypeCode: 'FINISHED' },
];

const WAREHOUSES = [
  { warehouseId: 61, warehouseCode: 'SYN-P1', warehouseTypeCode: 'PRODUCTION' },
  { warehouseId: 62, warehouseCode: 'SYN-P2', warehouseTypeCode: 'PRODUCTION' },
].map((entry) => ({
  ...entry,
  warehouseName: entry.warehouseCode,
  replenishSourceWarehouseId: null,
  isActive: true,
}));

const page = (total: number) => ({ page: 1, size: 100, total });

const setup = ({ route = '', assignStatus = 200 } = {}) => {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const fetch = async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    if (request.method !== 'GET') {
      const body: unknown = await request.clone().json();
      writes.push({ method: request.method, path: pathname, body });
      if (pathname !== ASSIGN_PATH) return jsonResponse(ITEMS[0], { headers: { ETag: 'W/"8"' } });
      return assignStatus === 200
        ? jsonResponse({ plantId: PLANT_ID, warehouseId: 62, changedCount: 1 })
        : jsonResponse({ message: '저장하지 못했습니다' }, { status: assignStatus });
    }
    if (pathname === '/mdm/plants') {
      const plant = {
        plantId: PLANT_ID,
        plantCode: 'PL-SYN',
        plantName: 'PL-SYN',
        businessUnitId: 1,
        isActive: true,
      };
      return jsonResponse({ items: [plant], page: page(1) });
    }
    if (pathname === '/mdm/warehouses') return jsonResponse({ items: WAREHOUSES, page: page(2) });
    if (pathname === '/mdm/items') return jsonResponse({ items: ITEMS, page: page(ITEMS.length) });
    const detail = ITEMS.find((item) => pathname === `/mdm/items/${String(item.itemId)}`);
    if (detail !== undefined) {
      return jsonResponse(
        { item: detail, editability: { codeEditable: false, reason: 'EDITABLE' } },
        { headers: { ETag: 'W/"7"' } },
      );
    }
    return jsonResponse({ items: [], page: page(0) });
  };
  renderWithProviders(
    <SessionProvider>
      <ItemExtendedAttrsScreen />
    </SessionProvider>,
    {
      session: { ...SYNTHETIC_SESSION, scopes: [] },
      fetch,
      route: `/master-data/item-extended-attrs${route}`,
    },
  );
  return { writes, user: userEvent.setup() };
};

const rowCheck = (itemCode: string) =>
  screen.findByRole('checkbox', { name: `${itemCode} 생산 창고 지정 대상으로 선택` });

const pickDetailWarehouse = async (user: ReturnType<typeof userEvent.setup>) => {
  const attrs = await screen.findByRole('region', { name: '확장 속성' });
  await user.click(within(attrs).getByLabelText('생산 창고'));
  await user.click(await screen.findByRole('option', { name: 'SYN-P2' }));
  return attrs;
};

describe('품목별 생산 창고 지정', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('모두 선택은 지정할 수 있는 품목만 담아 고른 창고로 한 번에 보낸다', async () => {
    const { writes, user } = setup();

    expect(await rowCheck('SYN-FIN-2003')).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: '이 쪽 품목 모두 선택' }));
    await user.click(screen.getByRole('button', { name: '생산 창고 지정' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
    await user.click(await within(dialog).findByRole('radio', { name: /SYN-P2/ }));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(writes).toEqual([
        {
          method: 'POST',
          path: ASSIGN_PATH,
          body: { plantId: PLANT_ID, warehouseId: 62, itemIds: [2001, 2002] },
        },
      ]);
    });
  });

  it('미지정을 고르면 창고를 비워 보낸다', async () => {
    const { writes, user } = setup();

    await user.click(await rowCheck('SYN-MAT-2001'));
    await user.click(screen.getByRole('button', { name: '생산 창고 지정' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('radio', { name: /미지정/ }));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(writes[0]?.body).toEqual({
        plantId: PLANT_ID,
        warehouseId: null,
        itemIds: [2001],
      });
    });
  });

  it('상세에서 생산 창고만 바꾸면 확장 속성은 보내지 않는다', async () => {
    const { writes, user } = setup({ route: '?item=2001' });

    const attrs = await pickDetailWarehouse(user);
    await user.click(within(attrs).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(writes.map(({ path }) => path)).toEqual([ASSIGN_PATH]);
    });
    expect(writes[0]?.body).toEqual({ plantId: PLANT_ID, warehouseId: 62, itemIds: [2001] });
  });

  it('생산 창고 저장이 막히면 확장 속성도 보내지 않는다', async () => {
    const { writes, user } = setup({ route: '?item=2001', assignStatus: 403 });

    const attrs = await pickDetailWarehouse(user);
    await user.click(within(attrs).getByLabelText('마이너스 재고 허용'));
    await user.click(within(attrs).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(writes.map(({ path }) => path)).toEqual([ASSIGN_PATH]);
    });
    expect(within(attrs).getByRole('button', { name: '저장' })).toBeEnabled();
  });

  it('둘 다 바꾸면 생산 창고 다음에 확장 속성을 보낸다', async () => {
    const { writes, user } = setup({ route: '?item=2001' });

    const attrs = await pickDetailWarehouse(user);
    await user.click(within(attrs).getByLabelText('마이너스 재고 허용'));
    await user.click(within(attrs).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(writes.map(({ path }) => path)).toEqual([ASSIGN_PATH, '/mdm/items/2001']);
    });
  });
});
