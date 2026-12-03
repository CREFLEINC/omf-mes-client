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

it('담당 공장을 확정할 수 없으면 품목 선택 대신 사유를 보여준다', () => {
  mount();
  expect(screen.getByText('담당 공장이 지정되지 않았습니다.')).toBeVisible();
  expect(screen.queryByRole('button', { name: '품목 선택' })).toBeNull();
});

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

/* 등록하면 작업 목록 · 상태별 건수가 새 오더를 바로 보이게 다시 읽힌다(omf-all-around#388). */
it('생산 오더를 등록하면 작업 목록 캐시를 무효화한다', async () => {
  const onCreated = vi.fn();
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
          return jsonResponse({ productionOrderId: 9101, productionOrderNo: 'SYN-PO-9101' });
        }
        if (url.pathname.endsWith('/mdm/items')) {
          return jsonResponse({
            items: [
              {
                itemId: 8301,
                itemCode: 'SYN-ITEM-01',
                itemName: '합성 품목 가',
                itemTypeCode: 'FINISHED',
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
  const worklistKey = ['production-orders', 'worklist', {}];
  queryClient.setQueryData(worklistKey, { items: [], page: { total: 0 } });
  const user = userEvent.setup();

  await user.click(screen.getByRole('button', { name: '품목 선택' }));
  const picker = await screen.findByRole('dialog', { name: '품목 검색' });
  await user.click(await within(picker).findByRole('checkbox', { name: 'SYN-ITEM-01' }));
  await user.click(within(picker).getByRole('button', { name: '선택' }));
  await user.type(await screen.findByRole('textbox', { name: /수량/ }), '10');
  await user.click(screen.getByRole('button', { name: '등록 후 계획 열기' }));

  await waitFor(() => expect(onCreated).toHaveBeenCalledWith('SYN-PO-9101'));
  expect(queryClient.getQueryState(worklistKey)?.isInvalidated).toBe(true);
});
