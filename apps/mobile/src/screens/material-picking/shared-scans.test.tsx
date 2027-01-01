import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook as renderPlainHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const put = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
const client = vi.hoisted(() => ({ PUT: put }));
vi.mock('../../patterns/api-context', () => ({ useApiClient: () => ({ client }) }));
vi.mock('../../patterns/online-status', () => ({ useServerReachable: () => true }));
vi.mock('../../patterns/device-token', () => ({
  currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: 7 }))}.x`,
}));

import { pickingKeys } from './queries';
import {
  SCANS_RESEND_MS,
  SCANS_SEND_DELAY_MS,
  scansOfOthers,
  scansToRestore,
  useKeepScansShared,
  useShareScans,
} from './shared-scans';

const queryClient = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
const renderHook = <Result, Props>(
  hook: (props: Props) => Result,
  options?: { initialProps: Props },
) => renderPlainHook(hook, { wrapper, ...options });
const lot = (lotId: number) => ({ pickingLineId: 41, lotId });
const mine = { terminalId: 7, workerNo: '1', lots: [lot(1)], pickingCartIds: [5] };
const other = { terminalId: 8, workerNo: '1', lots: [lot(2)], pickingCartIds: [6] };
const share = (over: Partial<Parameters<typeof useShareScans>[0]> = {}) => ({
  pickingOrderId: 3 as number | null,
  workerNo: '1',
  body: { lots: [lot(1)], pickingCartIds: [] as number[] },
  ready: true,
  scans: [],
  ...over,
});
const sent = () =>
  (put.mock.calls as unknown as [string, { body: unknown; params: unknown }][]).map(
    ([, { body }]) => body,
  );

beforeEach(() => {
  vi.useFakeTimers();
  put.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('출고 스캔 나누기', () => {
  it('같은 사번이어도 다른 단말의 스캔만 남의 것으로 본다', () => {
    expect(scansOfOthers([mine, other])).toEqual(new Set(['41:2', 'cart:6']));
  });

  it('이 단말에서 같은 작업자가 스캔한 것만 되살린다', () => {
    expect(scansToRestore([mine, other], '1')).toEqual(new Set(['41:1', 'cart:5']));
    expect(scansToRestore([mine, other], '2').size).toBe(0);
  });

  it('연달아 스캔하면 마지막 것만 보내고, 열려 있는 동안 되풀이한다', () => {
    const { rerender, unmount } = renderHook(useShareScans, { initialProps: share() });
    const both = { lots: [lot(1), lot(2)], pickingCartIds: [] };
    vi.advanceTimersByTime(SCANS_SEND_DELAY_MS / 2);
    rerender(share({ body: both }));
    vi.advanceTimersByTime(SCANS_SEND_DELAY_MS);
    expect(sent()).toEqual([both]);

    vi.advanceTimersByTime(SCANS_RESEND_MS);
    expect(sent()).toHaveLength(2);

    unmount();
    vi.advanceTimersByTime(SCANS_RESEND_MS);
    expect(sent()).toHaveLength(2);
  });

  it('요청을 닫을 때 아직 보내지 않은 것을 그 요청으로 바로 보낸다', () => {
    const { rerender } = renderHook(useShareScans, { initialProps: share() });
    rerender(share({ pickingOrderId: null, body: { lots: [], pickingCartIds: [] } }));

    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        params: { path: { pickingOrderId: 3 }, header: { 'X-Worker-No': '1' } },
        body: { lots: [lot(1)], pickingCartIds: [] },
      }),
    );
  });

  it('스캔한 것이 없으면 서버에 내 것이 남아 있을 때만 한 번 지운다', () => {
    const none = { lots: [], pickingCartIds: [] };
    const { rerender } = renderHook(useShareScans, {
      initialProps: share({ body: none, scans: [other] }),
    });
    vi.advanceTimersByTime(SCANS_RESEND_MS);
    expect(sent()).toEqual([]);

    rerender(share({ body: none, scans: [mine] }));
    vi.advanceTimersByTime(SCANS_RESEND_MS);
    expect(sent()).toEqual([none]);
  });

  it('목록에 있는 동안에도 스캔해 둔 요청을 다시 보내고, 열어 둔 요청은 빼 둔다', () => {
    queryClient.setQueryData(
      pickingKeys.scannedBags('1'),
      new Map([
        [3, new Set(['41:1', 'cart:5'])],
        [4, new Set(['42:9'])],
        [5, new Set<string>()],
      ]),
    );
    const { unmount } = renderHook(() => {
      useKeepScansShared(4, '1');
    });
    const kept = { lots: [lot(1)], pickingCartIds: [5] };
    expect(sent()).toEqual([kept]);

    vi.advanceTimersByTime(SCANS_RESEND_MS);
    expect(sent()).toEqual([kept, kept]);
    unmount();
    queryClient.clear();
  });

  it('되살리기 전에는 보내지 않는다', () => {
    renderHook(useShareScans, { initialProps: share({ ready: false }) });
    vi.advanceTimersByTime(SCANS_RESEND_MS);
    expect(sent()).toEqual([]);
  });
});
