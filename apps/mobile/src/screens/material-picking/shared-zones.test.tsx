import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const put = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
const client = vi.hoisted(() => ({ PUT: put }));
vi.mock('../../patterns/api-context', () => ({ useApiClient: () => ({ client }) }));
vi.mock('../../patterns/online-status', () => ({ useServerReachable: () => true }));
vi.mock('../../patterns/device-token', () => ({
  currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: 7 }))}.x`,
}));

import { useShareZones, zonesOfOthers, ZONES_RESEND_MS } from './shared-zones';

const mine = { terminalId: 7, workerNo: '1', zones: ['A-01'] };
const other = { terminalId: 8, workerNo: '2', zones: ['K-45', 'K-46'] };
const share = (over: Partial<Parameters<typeof useShareZones>[0]> = {}) => ({
  pickingOrderId: 3,
  workerNo: '1',
  zones: new Set(['K-45']) as ReadonlySet<string>,
  ready: true,
  selections: [],
  ...over,
});
const sent = () =>
  (put.mock.calls as unknown as [string, { body: { zones: string[] } }][]).map(
    ([, { body }]) => body.zones,
  );

beforeEach(() => {
  vi.useFakeTimers();
  put.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('구역 선택 나누기', () => {
  it('내 단말의 선택은 다른 기기의 구역에서 뺀다', () => {
    expect(zonesOfOthers([mine, other])).toEqual(new Set(['K-45', 'K-46']));
  });

  it('고른 구역을 보내고 화면이 열려 있는 동안 되풀이한다', () => {
    const { rerender, unmount } = renderHook(useShareZones, { initialProps: share() });
    rerender(share());
    expect(sent()).toEqual([['K-45']]);

    vi.advanceTimersByTime(ZONES_RESEND_MS);
    expect(sent()).toHaveLength(2);

    unmount();
    vi.advanceTimersByTime(ZONES_RESEND_MS);
    expect(sent()).toHaveLength(2);
  });

  it('구역을 고르지 않았으면 서버에 내 선택이 남아 있을 때만 한 번 지운다', () => {
    const none = new Set<string>();
    const { rerender } = renderHook(useShareZones, {
      initialProps: share({ zones: none, selections: [other] }),
    });
    expect(sent()).toEqual([]);

    rerender(share({ zones: none, selections: [other, mine] }));
    vi.advanceTimersByTime(ZONES_RESEND_MS);
    expect(sent()).toEqual([[]]);
  });

  it('저장해 둔 선택을 읽기 전에는 보내지 않는다', () => {
    renderHook(useShareZones, {
      initialProps: share({ ready: false, zones: new Set(), selections: [mine] }),
    });
    expect(sent()).toEqual([]);
  });
});
