import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useCancellableTransfers } from './dispatch-cancel-queries';
import { useUnfinishedTransfers } from './queries';

const transfersOf = (url: URL) => {
  const page = Number(url.searchParams.get('page'));
  const size = Number(url.searchParams.get('size'));
  const count = page === 1 ? size : 4;

  return jsonResponse({
    items: Array.from({ length: count }, (_, index) => ({
      stockTransferId: (page - 1) * size + index + 1,
      lines: [],
    })),
    page: { page, size, total: size + 4 },
  });
};

const Arrivals = () => {
  const list = useUnfinishedTransfers(12);
  return <p>{list.data === undefined ? '받는 중' : `도착 대기 ${String(list.data.length)}`}</p>;
};

const Cancellable = () => {
  const list = useCancellableTransfers(11);
  return <p>{list.data === undefined ? '받는 중' : `취소할 이동 ${String(list.data.length)}`}</p>;
};

describe('재고 이동 목록 조회', () => {
  it('도착 대기 이동이 한 쪽을 넘으면 다음 쪽까지 받고 줄은 따로 묻지 않는다', async () => {
    const asked: URL[] = [];
    renderWithProviders(<Arrivals />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url);
        return transfersOf(url);
      },
    });

    expect(await screen.findByText('도착 대기 104')).toBeVisible();
    expect(asked.map((url) => url.pathname)).toEqual([
      '/logistics/stock-transfers',
      '/logistics/stock-transfers',
    ]);
    expect(asked.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
    expect(asked.every((url) => url.searchParams.get('inTransitOnly') === 'true')).toBe(true);
    expect(asked.every((url) => url.searchParams.get('toWarehouseId') === '12')).toBe(true);
  });

  it('취소할 이동이 한 쪽을 넘으면 다음 쪽까지 받는다', async () => {
    const asked: URL[] = [];
    renderWithProviders(<Cancellable />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url);
        return transfersOf(url);
      },
    });

    expect(await screen.findByText('취소할 이동 104')).toBeVisible();
    expect(asked.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
    expect(asked.every((url) => url.searchParams.get('dispatchCancelableOnly') === 'true')).toBe(
      true,
    );
    expect(asked.every((url) => url.searchParams.get('fromWarehouseId') === '11')).toBe(true);
  });
});
