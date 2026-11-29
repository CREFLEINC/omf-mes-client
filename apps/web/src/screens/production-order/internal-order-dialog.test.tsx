import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { CreateInternalOrderDialog } from './internal-order-dialog';

const mount = (plantId?: number) => {
  const requestedPlant = vi.fn();
  renderWithProviders(
    <CreateInternalOrderDialog
      plantId={plantId}
      plant="검증 공장"
      plantUnavailableMessage="담당 공장이 한 곳이어야 합니다."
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
  expect(screen.getByText('담당 공장이 한 곳이어야 합니다.')).toBeVisible();
  expect(screen.queryByRole('button', { name: '품목 선택' })).toBeNull();
});

it('품목 선택 버튼을 누르면 담당 공장에 한해 생산 품목을 조회한다', async () => {
  const requestedPlant = mount(31);
  await userEvent.setup().click(screen.getByRole('button', { name: '품목 선택' }));
  expect(await screen.findByRole('dialog', { name: '품목 검색' })).toBeVisible();
  expect(requestedPlant).toHaveBeenCalledWith('31');
});
