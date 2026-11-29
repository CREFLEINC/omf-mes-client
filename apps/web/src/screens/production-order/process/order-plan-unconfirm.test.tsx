import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { OrderPlanUnconfirm } from './order-plan-unconfirm';

it('사유를 입력한 뒤 오더 전체 확정 취소를 요청한다', async () => {
  const onDone = vi.fn(async () => {});
  const save = vi.fn();
  renderWithProviders(<OrderPlanUnconfirm orderId={42} onDone={onDone} />, {
    fetch: async (request) => {
      save(new URL(request.url).pathname, request.headers.has('Idempotency-Key'), await request.json());
      return jsonResponse({ planCount: 2, workOrderCount: 4 });
    },
  });

  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '확정 취소' }));
  const dialog = within(screen.getByRole('dialog', { name: '생산계획 확정 취소' }));
  const confirm = dialog.getByRole('button', { name: '확정 취소' });
  expect(confirm).toBeDisabled();
  await user.type(dialog.getByRole('textbox', { name: '취소 사유' }), ' 일정 조정 ');
  await user.click(confirm);
  expect(save).toHaveBeenCalledWith('/planning/production-orders/42:unconfirm-plans', true, { reason: '일정 조정' });
  expect(onDone).toHaveBeenCalledOnce();
});
