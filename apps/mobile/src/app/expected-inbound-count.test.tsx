import { createApiClient } from '@omf-mes/api-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ApiClientProvider } from '../patterns/api-context';
import { forgetPlant, rememberPlant } from '../patterns/plant';
import { WorkerSessionProvider, useWorkerSession } from '../patterns/worker-session';
import { createTestQueryClient, jsonResponse } from '../test/api-harness';
import { useExpectedInboundCount } from './expected-inbound-count';

const orderOf = (purchaseOrderId: number, supplierId: number) => ({
  purchaseOrderId,
  purchaseOrderNo: `SYN-PO-${String(purchaseOrderId)}`,
  supplierId,
  supplierName: `합성 공급사 ${String(supplierId)}`,
  expectedReceiptDate: '2026-12-10',
  lineCount: 1,
});

const SignIn = ({ children }: { children: ReactNode }) => {
  const { signIn } = useWorkerSession();
  useEffect(() => {
    signIn({ workerNo: '100027', workerName: '합성 갑' });
  }, [signIn]);

  return children;
};

const mount = (shown: boolean, overdueFails = false) => {
  const sent: string[] = [];
  const client = createApiClient({
    baseUrl: 'http://api.test',
    fetch: (request: Request) => {
      const url = new URL(request.url);
      const overdue = url.searchParams.get('overdueOnly') === 'true';
      sent.push(url.pathname);
      if (overdue && overdueFails) {
        return Promise.resolve(jsonResponse({ message: '' }, { status: 503 }));
      }
      const items = overdue ? [orderOf(3, 11)] : [orderOf(1, 11), orderOf(2, 12), orderOf(4, 12)];

      return Promise.resolve(
        jsonResponse({ items, page: { page: 1, size: 100, total: items.length } }),
      );
    },
  });
  const queryClient = createTestQueryClient();
  const { result } = renderHook(() => useExpectedInboundCount(shown), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={client}>
          <WorkerSessionProvider>
            <SignIn>{children}</SignIn>
          </WorkerSessionProvider>
        </ApiClientProvider>
      </QueryClientProvider>
    ),
  });

  return { result, sent };
};

beforeEach(() => rememberPlant(8301));
afterEach(() => forgetPlant());

describe('홈의 입하 배지', () => {
  it('오늘 입하 예정 공급사 수와 납기가 지난 공급사 수를 더한다', async () => {
    const { result } = mount(true);

    await waitFor(() => expect(result.current).toBe(3));
  });

  it('한쪽 조회가 실패하면 일부만 센 수를 보이지 않는다', async () => {
    const { result, sent } = mount(true, true);

    await waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current).toBeUndefined();
  });

  it('입하 메뉴가 없는 단말은 발주를 조회하지 않는다', async () => {
    const { result, sent } = mount(false);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent).toEqual([]);
    expect(result.current).toBeUndefined();
  });
});
