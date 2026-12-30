import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it } from 'vitest';

import { useScannedBags } from './scanned-bags';

it('화면을 떠났다 와도 요청과 작업자별로 기억한다', async () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const open = (orderId: number, workerNo: string) =>
    renderHook(() => useScannedBags(orderId, workerNo), { wrapper });

  const first = open(7, 'W1');
  act(() => {
    first.result.current[1]((prev) => new Set([...prev, '41:101']));
  });
  await waitFor(() => expect([...first.result.current[0]]).toEqual(['41:101']));
  first.unmount();

  expect([...open(7, 'W1').result.current[0]]).toEqual(['41:101']);
  expect(open(8, 'W1').result.current[0].size).toBe(0);
  expect(open(7, 'W2').result.current[0].size).toBe(0);
});
