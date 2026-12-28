import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { CreateInternalOrderDialog } from './internal-order-dialog';

const mount = (plantIds: number[] = []) => {
  const requestedPlant = vi.fn();
  renderWithProviders(
    <CreateInternalOrderDialog
      plants={plantIds.map((id) => ({ value: String(id), label: `검증 공장 ${id}` }))}
      plantUnavailableMessage="담당 공장이 지정되지 않았습니다."
      onClose={vi.fn()}
      onCreated={vi.fn()}
    />,
    {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname.endsWith('/mdm/items')) {
          requestedPlant(url.searchParams.get('productionPlantId'));
        }
        return jsonResponse({ items: [], page: { total: 0 } });
      },
    },
  );
  return requestedPlant;
};

it('품목 선택 버튼을 누르면 담당 공장에 한해 생산 품목을 조회한다', async () => {
  const requestedPlant = mount([31]);
  expect(screen.queryByText('담당 공장')).toBeNull();
  expect(screen.queryByText('검증 공장 31')).toBeNull();
  expect(screen.queryByRole('combobox', { name: '담당 공장' })).toBeNull();
  await userEvent.setup().click(screen.getByRole('button', { name: '품목 선택' }));
  expect(await screen.findByRole('dialog', { name: '품목 검색' })).toBeVisible();
  expect(requestedPlant).toHaveBeenCalledWith('31');
});

it('여러 공장 계정에서는 담당 공장을 고른 뒤 품목 검색을 연다', async () => {
  const requestedPlant = mount([31, 32]);
  const user = userEvent.setup();
  const pick = screen.getByRole('button', { name: '품목 선택' });
  expect(pick).toBeDisabled();
  await user.click(screen.getByRole('combobox', { name: '담당 공장' }));
  await user.click(screen.getByRole('option', { name: '검증 공장 32' }));
  await user.click(pick);
  expect(await screen.findByRole('dialog', { name: '품목 검색' })).toBeVisible();
  expect(requestedPlant).toHaveBeenCalledWith('32');
});

const warehouse = (
  warehouseCode: string,
  warehouseName: string,
  warehouseTypeCode = 'PRODUCT',
) => ({
  warehouseId: warehouseCode.length + warehouseName.length,
  warehouseCode,
  warehouseName,
  warehouseTypeCode,
  isActive: true,
  isDefect: false,
  isExternal: false,
});

const registerWith = async (
  warehouses: ReturnType<typeof warehouse>[],
  onCreated = vi.fn(),
  posted = vi.fn(),
  itemTypeCode = 'FINISHED',
) => {
  const { queryClient } = renderWithProviders(
    <CreateInternalOrderDialog
      plants={[{ value: '31', label: '검증 공장 31' }]}
      plantUnavailableMessage="담당 공장이 지정되지 않았습니다."
      onClose={vi.fn()}
      onCreated={onCreated}
    />,
    {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (request.method === 'POST' && url.pathname === '/planning/production-orders/internal') {
          posted(await request.json());
          return jsonResponse({ productionOrderId: 9101, productionOrderNo: 'SYN-PO-9101' });
        }
        if (url.pathname.endsWith('/mdm/warehouses')) {
          return jsonResponse({
            items: warehouses,
            page: { page: 1, size: 200, total: warehouses.length },
          });
        }
        if (url.pathname.endsWith('/mdm/items')) {
          return jsonResponse({
            items: [
              {
                itemId: 8301,
                itemCode: 'SYN-ITEM-01',
                itemName: '합성 품목 가',
                itemTypeCode,
                baseUomId: 8401,
                isActive: true,
              },
            ],
            page: { page: 1, size: 20, total: 1 },
          });
        }
        return jsonResponse({ items: [], page: { total: 0 } });
      },
    },
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '품목 선택' }));
  const picker = await screen.findByRole('dialog', { name: '품목 검색' });
  await user.click(await within(picker).findByRole('checkbox', { name: 'SYN-ITEM-01' }));
  await user.click(within(picker).getByRole('button', { name: '선택' }));
  await user.type(await screen.findByRole('textbox', { name: /수량/ }), '10');
  return { user, queryClient };
};

const submit = () => screen.getByRole('button', { name: '등록 후 계획 열기' });

it('생산 오더를 등록하면 작업 목록 캐시를 무효화한다', async () => {
  const onCreated = vi.fn();
  const { user, queryClient } = await registerWith(
    [warehouse('WH20', '합성 생산 창고')],
    onCreated,
  );
  const worklistKey = ['production-orders', 'worklist', {}];
  queryClient.setQueryData(worklistKey, { items: [], page: { total: 0 } });
  await user.click(submit());

  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('SYN-PO-9101'));
  expect(queryClient.getQueryState(worklistKey)?.isInvalidated).toBe(true);
});

it('입고 창고는 공장의 생산 완제품 창고로 채워 보내고, 다른 창고로 바꿀 수 있지만 비울 수는 없다', async () => {
  const posted = vi.fn();
  const { user } = await registerWith(
    [warehouse('WH10', '합성 영업 창고'), warehouse('WH20', '합성 생산 창고')],
    vi.fn(),
    posted,
  );
  const select = screen.getByRole('combobox', { name: '생산품 입고 창고' });
  expect(select).toHaveTextContent('합성 생산 창고 (WH20)');
  await user.click(select);
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(screen.getByRole('option', { name: '합성 영업 창고 (WH10)' })).toBeVisible();
  await user.click(screen.getByRole('option', { name: '합성 생산 창고 (WH20)' }));
  await user.click(submit());
  await waitFor(() =>
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ storageLocationCode: 'WH20' })),
  );
});

it('기본 입고 창고가 없는 공장은 창고를 골라야 등록할 수 있다', async () => {
  const { user } = await registerWith([warehouse('WH10', '합성 영업 창고')]);
  expect(submit()).toBeDisabled();
  await user.click(screen.getByRole('combobox', { name: '생산품 입고 창고' }));
  await user.click(screen.getByRole('option', { name: '합성 영업 창고 (WH10)' }));
  expect(submit()).toBeEnabled();
});

it('반제품은 재공창고로 들어간다고 보이고 입고 창고를 보내지 않는다', async () => {
  const posted = vi.fn();
  const { user } = await registerWith(
    [warehouse('WH20', '합성 생산 창고'), warehouse('WIP-SYN1', '합성 재공창고', 'IN_PROCESS')],
    vi.fn(),
    posted,
    'SEMI_FINISHED',
  );
  const select = screen.getByRole('combobox', { name: '생산품 입고 창고' });
  expect(select).toHaveTextContent('합성 재공창고 (WIP-SYN1)');
  expect(select).toBeDisabled();
  await user.click(submit());
  await waitFor(() => expect(posted).toHaveBeenCalledTimes(1));
  expect(posted.mock.calls[0]?.[0]).not.toHaveProperty('storageLocationCode');
});
