import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { OrderPlanUnconfirm } from './order-plan-unconfirm';

it('편성 수정은 사유 입력 없이 「수정하시겠습니까?」 확인만 받고 오더 전체 확정 취소를 요청한다(사용자 지시 2026-12-03)', async () => {
  const onDone = vi.fn(async () => {});
  const save = vi.fn();
  renderWithProviders(<OrderPlanUnconfirm orderId={42} onDone={onDone} />, {
    fetch: async (request) => {
      save(
        new URL(request.url).pathname,
        request.headers.has('Idempotency-Key'),
        await request.json(),
      );
      return jsonResponse({ planCount: 2, workOrderCount: 4 });
    },
  });

  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '편성 수정' }));
  const dialog = within(screen.getByRole('dialog', { name: '편성 수정' }));
  expect(dialog.getByText(/수정하시겠습니까\?/)).toBeVisible();
  expect(dialog.queryByRole('textbox')).toBeNull();
  await user.click(dialog.getByRole('button', { name: '수정' }));
  expect(save).toHaveBeenCalledWith('/planning/production-orders/42:unconfirm-plans', true, {
    reason: '편성 수정',
  });
  expect(onDone).toHaveBeenCalledOnce();
});

it('서버가 편성 수정을 막으면 서버 문구를 그대로 보이고 창을 닫지 않는다', async () => {
  const onDone = vi.fn(async () => {});
  renderWithProviders(<OrderPlanUnconfirm orderId={42} onDone={onDone} />, {
    fetch: async () =>
      jsonResponse(
        {
          errors: [
            {
              scope: 'screen',
              code: 'INVALID',
              message: '투입한 자재가 있어 편성을 수정할 수 없습니다. 투입을 먼저 취소하세요.',
            },
          ],
        },
        { status: 400 },
      ),
  });

  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '편성 수정' }));
  const dialog = within(screen.getByRole('dialog', { name: '편성 수정' }));
  await user.click(dialog.getByRole('button', { name: '수정' }));
  expect(
    await dialog.findByText(
      '투입한 자재가 있어 편성을 수정할 수 없습니다. 투입을 먼저 취소하세요.',
    ),
  ).toBeVisible();
  expect(onDone).not.toHaveBeenCalled();
});
