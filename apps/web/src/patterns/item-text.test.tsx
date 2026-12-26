import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiClientProvider } from './api-context';
import { useItemText, type ItemRef } from './item-text';

const itemOf = (itemId: number) => ({
  itemId,
  itemCode: `C-${String(itemId)}`,
  itemName: `품목 ${String(itemId)}`,
  itemSpec: `규격 ${String(itemId)}`,
});

const Spec = ({ of }: { of: ItemRef }) => {
  const text = useItemText(of);
  return <li>{text === undefined ? '' : (text.spec ?? '—')}</li>;
};

const setup = (refs: readonly ItemRef[]) => {
  const requests: URL[] = [];
  const client = createApiClient({
    baseUrl: 'http://api.test',
    fetch: (request) => {
      const url = new URL(request.url);
      requests.push(url);
      const split = (name: string) => url.searchParams.get(name)?.split(',') ?? [];
      const ids = [...split('itemIds'), ...split('itemCodes').map((code) => code.slice(2))];
      const items = [...new Set(ids.map(Number))].filter((id) => id < 900).map(itemOf);
      return Promise.resolve(Response.json({ items }));
    },
  });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (shown: readonly ItemRef[]) => (
    <QueryClientProvider client={queries}>
      <ApiClientProvider client={client}>
        {shown.map((ref, index) => (
          <Spec key={index} of={ref} />
        ))}
      </ApiClientProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(view(refs));

  return {
    requests,
    show: (next: readonly ItemRef[]) => {
      rerender(view(next));
    },
  };
};

const specs = () => screen.getAllByRole('listitem').map((cell) => cell.textContent);

describe('useItemText', () => {
  it('함께 그린 품목들을 요청 하나로 받고, 받은 품목은 다시 묻지 않는다', async () => {
    const first = [{ itemId: 1 }, { itemCode: 'C-2' }, { itemId: 1 }, { itemId: 999 }];
    const { requests, show } = setup(first);

    await screen.findByText('규격 2');
    expect(specs()).toEqual(['규격 1', '규격 2', '규격 1', '—']);
    expect(requests.map((url) => [url.pathname, ...url.searchParams.values()])).toEqual([
      ['/mdm/item-texts', '1,999', 'C-2'],
    ]);

    show([...first, { itemId: 3 }]);
    await screen.findByText('규격 3');
    expect(requests).toHaveLength(2);
    expect(requests[1]?.searchParams.get('itemIds')).toBe('3');
  });

  it('품목이 100가지를 넘으면 100가지씩 나눠 묻는다', async () => {
    const { requests } = setup(Array.from({ length: 101 }, (_, index) => ({ itemId: index + 1 })));

    await screen.findByText('규격 101');
    expect(specs()).toHaveLength(101);
    expect(specs()).not.toContain('');
    expect(requests.map((url) => url.searchParams.get('itemIds')?.split(',').length)).toEqual([
      100, 1,
    ]);
  });
});
