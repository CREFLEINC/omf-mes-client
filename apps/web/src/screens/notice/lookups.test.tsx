import { waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useWorkOrderSource } from './lookups';

it('고른 작업지시 번호를 상세에서 읽고 진행 중인 작업지시를 서버에서 찾는다', async () => {
  const listUrls: URL[] = [];
  const { result } = renderHookWithProviders(() => useWorkOrderSource('900'), {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/production/work-orders/900',
        respond: () => jsonResponse({ workOrderId: 900, workOrderNo: 'SAMPLE-WO-900' }),
      },
      {
        match: (request) => new URL(request.url).pathname === '/production/work-orders',
        respond: (request) => {
          listUrls.push(new URL(request.url));
          return jsonResponse({
            items: [{ workOrderId: 77, workOrderNo: 'SAMPLE-WO-77' }],
            page: { page: 2, size: 50, total: 51 },
          });
        },
      },
    ]),
  });

  await waitFor(() =>
    expect(result.current.selectedOption).toEqual({ value: '900', label: 'SAMPLE-WO-900' }),
  );
  await expect(result.current.fetchPage('77', 2)).resolves.toEqual({
    options: [{ value: '77', label: 'SAMPLE-WO-77' }],
    total: 51,
  });
  expect(Object.fromEntries(listUrls[0]?.searchParams ?? [])).toEqual({
    open: 'true',
    q: '77',
    page: '2',
    size: '50',
  });
});
