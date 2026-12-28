import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { ApiClientProvider } from '../../../patterns/api-context';
import { jsonResponse } from '../../../test/api-harness';
import { useWorkOrderReadiness, type OrderWorkOrder } from './queries';

const Readiness = ({ workOrderIds }: { workOrderIds: number[] }) => {
  const rows = useWorkOrderReadiness(
    workOrderIds.map((workOrderId) => ({ workOrderId })) as unknown as OrderWorkOrder[],
  );

  return (
    <p>
      {rows === undefined
        ? '읽는 중'
        : rows.map((row) => `${String(row.workOrderId)} ${row.ready ? '배포' : '막힘'}`).join(', ')}
    </p>
  );
};

it('W/O 여럿의 배정과 4M 점검을 요청 하나로 읽고, 점검이 실리지 않았거나 통과하지 못한 W/O 는 막는다', async () => {
  const asked: string[] = [];
  const workOrder = (workOrderId: number, validation: unknown) => ({
    workOrderId,
    plannedEquipmentId: 1,
    plannedMoldId: 1,
    plannedShiftId: 1,
    plannedStartAt: '2026-12-26T00:00:00Z',
    plannedEndAt: '2026-12-26T08:00:00Z',
    productionLineId: 1,
    responsibleWorkerId: 1,
    defaultFgLocationId: 1,
    defaultScrapLocationId: 1,
    defaultWipLocationId: 1,
    validation,
  });
  const apiClient = createApiClient({
    baseUrl: 'http://api.test',
    fetch: async (request) => {
      const url = new URL(request.url);
      asked.push(decodeURIComponent(url.pathname + url.search));

      return jsonResponse({
        items: [
          workOrder(1, { passed: true, findings: [] }),
          workOrder(2, { passed: false, findings: [] }),
          workOrder(3, null),
        ],
        page: { page: 1, size: 3, total: 3 },
      });
    },
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ApiClientProvider client={apiClient}>
        <Readiness workOrderIds={[1, 2, 3]} />
      </ApiClientProvider>
    </QueryClientProvider>,
  );

  expect(await screen.findByText('1 배포, 2 막힘, 3 막힘')).toBeInTheDocument();
  expect(asked).toEqual([
    '/production/work-orders?workOrderIds=1,2,3&withValidation=true&withProgress=false&size=3',
  ]);
});
