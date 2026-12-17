import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import type { OrderWorkOrder } from './queries';
import {
  cancelBlockedReason,
  WorkOrderCancelBlocked,
  WorkOrderCancelButton,
} from './work-order-cancel';

const workOrder = (statusCode: string): OrderWorkOrder => ({
  workOrderId: 39,
  workOrderNo: 'WO-20261216-0005',
  productionPlanId: 36,
  operationName: '사출',
  orderQty: 420,
  uomId: 1,
  itemId: 7,
  statusCode,
  priorityNo: 1,
});

it('시작 전 작업지시만 취소할 수 있고, 시작했거나 끝난 작업지시는 까닭을 보인다', () => {
  expect(cancelBlockedReason('RELEASED')).toBeNull();
  expect(cancelBlockedReason('CONFIRMED')).toBeNull();
  expect(cancelBlockedReason('IN_PROGRESS')).toMatch(/작업을 시작한/);
  expect(cancelBlockedReason('SUSPENDED')).toMatch(/작업을 시작한/);
  expect(cancelBlockedReason('CLOSED')).toMatch(/마감된/);

  renderWithProviders(
    <>
      <WorkOrderCancelButton
        workOrder={workOrder('IN_PROGRESS')}
        siblingCount={0}
        onDone={vi.fn()}
      />
      <WorkOrderCancelBlocked workOrder={workOrder('IN_PROGRESS')} />
    </>,
  );
  expect(screen.getByRole('button', { name: '작업지시 취소' })).toBeDisabled();
  expect(screen.getByRole('note')).toHaveTextContent('작업을 시작한 작업지시는');
});

it('상세의 ETag 와 고른 사유로 그 작업지시 하나만 취소하고 폐번될 LOT 수를 미리 알린다', async () => {
  const writes: { path: string; ifMatch: string | null; idem: boolean; body: unknown }[] = [];
  const onDone = vi.fn(async () => {});
  renderWithProviders(
    <WorkOrderCancelButton workOrder={workOrder('RELEASED')} siblingCount={0} onDone={onDone} />,
    {
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname.endsWith('/mdm/code-values')) {
          return jsonResponse({
            items: [
              {
                codeValueId: 1,
                code: 'EQUIPMENT_FAILURE',
                codeName: '설비 고장',
                nameKo: '설비 고장',
                isActive: true,
                sortOrder: 1,
              },
              {
                codeValueId: 2,
                code: 'OTHER',
                codeName: '기타',
                nameKo: '기타',
                isActive: true,
                sortOrder: 2,
              },
            ],
            page: { page: 1, size: 100, total: 2 },
          });
        }
        if (request.method === 'GET') {
          expect(url.searchParams.get('withPreIssuedLots')).toBe('true');
          return jsonResponse(
            {
              workOrderId: 39,
              statusCode: 'RELEASED',
              preIssuedLots: { slotCount: 3, withResultCount: 0, withoutResultCount: 3 },
            },
            { headers: { ETag: '"7"' } },
          );
        }
        writes.push({
          path: url.pathname,
          ifMatch: request.headers.get('If-Match'),
          idem: request.headers.has('Idempotency-Key'),
          body: await request.json(),
        });
        return jsonResponse({ workOrderId: 39, statusCode: 'CANCELLED' });
      },
    },
  );

  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '작업지시 취소' }));
  const dialog = within(screen.getByRole('dialog', { name: '작업지시 취소' }));
  expect(await dialog.findByText('미리 발행한 생산 LOT 3장이 폐번됩니다.')).toBeVisible();
  expect(dialog.getByText(/계획 수량이 남은 수량으로 돌아갑니다/)).toBeVisible();

  const confirm = dialog.getAllByRole('button', { name: '작업지시 취소' }).at(-1);
  expect(confirm).toBeDisabled();
  await user.click(dialog.getByRole('combobox', { name: '취소 사유' }));
  await user.click(await screen.findByRole('option', { name: /설비 고장/ }));
  await user.click(confirm as HTMLElement);

  expect(writes).toEqual([
    {
      path: expect.stringMatching(/\/production\/work-orders\/39:cancel$/) as unknown as string,
      ifMatch: '"7"',
      idem: true,
      body: { reasonCode: 'EQUIPMENT_FAILURE' },
    },
  ]);
  expect(onDone).toHaveBeenCalledWith('WO-20261216-0005');
});
