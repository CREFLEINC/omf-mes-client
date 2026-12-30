import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import type { OrderWorkOrder } from './queries';
import type { ReleaseReviewPlan } from './release-review';
import { ReleasedTable } from './released-table';

const workOrder = (id: number): OrderWorkOrder => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionPlanId: id,
  operationName: '사출',
  orderQty: 420,
  uomId: 1,
  itemId: 7,
  statusCode: 'RELEASED',
  priorityNo: 1,
});

const plan = (id: number, bomId: number) =>
  ({
    productionPlanId: id,
    planDate: `2026-12-${String(20 - id)}`,
    bomId,
    routingId: 5,
    bomLabel: `BOM-${String(bomId)}`,
    routingLabel: 'RT-5',
  }) as ReleaseReviewPlan;

const renderTable = (plans: ReleaseReviewPlan[]) =>
  renderWithProviders(
    <ReleasedTable
      workOrders={[workOrder(1), workOrder(2)]}
      plans={plans}
      plantId={undefined}
      lineNameOf={(id) => `사출 ${String(id)}호기`}
      uomLabelOf={() => 'EA'}
      statusName={() => '배포'}
      onCancelled={async () => {}}
    />,
    {
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        return /\/work-orders\/\d+$/.test(path)
          ? jsonResponse({
              ...workOrder(Number(path.split('/').at(-1))),
              productionLineId: 1,
              fgWarehouseCode: 'S520',
              erpStorageLocationCode: 'S510',
              fgWarehouseDiffersFromErp: path.endsWith('/2'),
              plannedStartAt: '2026-12-18T06:00:00+07:00',
              plannedEndAt: '2026-12-18T18:00:00+07:00',
            })
          : jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
      },
    },
  );

const headers = () =>
  screen
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent?.replace(/drag_indicator$/, ''));

it('작업일순으로 한 줄씩 보이고, ERP 와 다른 입고 창고를 알린다', async () => {
  renderTable([plan(1, 3), plan(2, 3)]);
  expect(await screen.findByText('ERP 입고 창고와 다름: S510 → S520')).toBeVisible();
  const [first, second] = screen.getAllByRole('row').slice(1) as [HTMLElement, HTMLElement];
  expect(first).toHaveTextContent('SYN-WO-2');
  expect(within(first).getByText('06:00 ~ 18:00')).toBeVisible();
  expect(within(second).getByText('S520')).toBeVisible();
  expect(headers()).not.toContain('BOM');
});

it('계획마다 BOM 이나 Routing 이 다르면 열을 더한다', () => {
  renderTable([plan(1, 3), plan(2, 4)]);
  expect(headers()).toEqual(expect.arrayContaining(['BOM', 'Routing']));
  expect(screen.getByText('BOM-4')).toBeVisible();
});
