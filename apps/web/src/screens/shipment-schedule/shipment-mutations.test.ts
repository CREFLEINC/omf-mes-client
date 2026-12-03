import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { useCancelRequestMutation } from './shipment-mutations';
import { shipmentDetailPath } from './shipment-queries';

describe('useCancelRequestMutation', () => {
  /* [취소 요청]이 결재를 올리면 결재함 · 사이드바 결재 숫자가 같은 뿌리 키를 다시 센다(omf-all-around#388). */
  it('취소 요청이 성공하면 결재함 숫자 캐시를 무효화한다', async () => {
    const { result, queryClient, apiClient } = renderHookWithProviders(
      () => useCancelRequestMutation({ shipmentId: 5101, onSuccess: () => undefined }),
      {
        fetch: createStubFetch([
          {
            match: (request) =>
              request.method === 'POST' &&
              new URL(request.url).pathname === '/logistics/shipments/5101:request-cancel',
            respond: () => jsonResponse({ approvalRequestId: 7101 }, { status: 202 }),
          },
        ]),
      },
    );
    const inboxCountKey = ['approval-requests', 'pending-count'];
    queryClient.setQueryData(inboxCountKey, { items: [], page: { total: 0 } });
    apiClient.etags.capture(shipmentDetailPath(5101), 'W/"sh-5101-1"');

    act(() => result.current.write({ reason: '합성 취소 사유' }));

    await waitFor(() => {
      expect(queryClient.getQueryState(inboxCountKey)?.isInvalidated).toBe(true);
    });
  });
});
