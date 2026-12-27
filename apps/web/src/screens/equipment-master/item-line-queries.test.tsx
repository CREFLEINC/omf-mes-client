import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { useLineItems } from './item-line-queries';

const Probe = () => {
  const items = useLineItems(31, true);
  return <p>{items.data === undefined ? '받는 중' : `품목 ${String(items.data.items.length)}`}</p>;
};

describe('useLineItems', () => {
  it('한 라인의 품목이 한 쪽을 넘으면 다음 쪽까지 받는다', async () => {
    const asked: URL[] = [];
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url);
        const page = Number(url.searchParams.get('page'));
        const size = Number(url.searchParams.get('size'));
        const count = page === 1 ? size : 3;
        return jsonResponse({
          items: Array.from({ length: count }, (_, index) => ({
            itemProductionLineId: (page - 1) * size + index + 1,
          })),
          page: { page, size, total: size + 3 },
        });
      },
    });

    expect(await screen.findByText('품목 203')).toBeVisible();
    expect(asked.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
    expect(asked.every((url) => url.searchParams.get('productionLineId') === '31')).toBe(true);
  });
});
