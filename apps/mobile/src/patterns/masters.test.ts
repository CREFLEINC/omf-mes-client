import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../test/api-harness';
import {
  uomLabelOf,
  useCustomerNames,
  useItem,
  useItemCodes,
  useItemLabels,
  useItemSearch,
  useSuppliers,
} from './masters';
import { referenceLabel } from './reference';

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

const item = (itemId: number) => ({
  itemId,
  itemCode: `RM-${String(itemId)}`,
  itemName: `자재${String(itemId)}`,
  fifoPolicyCode: 'FEFO',
});

const masterRoutes = (size: number, seen: URL[]): StubRoute[] => {
  const all = Array.from({ length: size }, (_, index) => item(index + 1));

  return [
    {
      match: (request) => /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
      respond: (request) => {
        const url = new URL(request.url);
        seen.push(url);
        const itemId = Number(url.pathname.split('/').pop());
        const found = all.find((each) => each.itemId === itemId);

        return found === undefined
          ? jsonResponse({ message: '없음' }, { status: 404 })
          : jsonResponse({ item: found });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/items',
      respond: (request) => {
        const url = new URL(request.url);
        seen.push(url);
        const q = url.searchParams.get('q');
        const asked = Number(url.searchParams.get('size') ?? '20');
        const at = Number(url.searchParams.get('page') ?? '1');
        const matched = q === null ? all : all.filter((each) => each.itemCode.includes(q));
        const from = (at - 1) * asked;

        return jsonResponse({
          items: matched.slice(from, from + asked),
          page: { page: at, size: asked, total: matched.length },
        });
      },
    },
  ];
};

describe('품목 표시명', () => {
  it('앞 쪽 밖의 품목도 이름을 얻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(9000, seen));

    const { result } = renderHookWithProviders(() => useItemLabels([8999]), { fetch });

    await waitFor(() => {
      expect(result.current.get(8999)?.itemCode).toBe('RM-8999');
    });
  });

  it('같은 품목이 겹쳐 나와도 한 번만 묻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(9000, seen));

    const { result } = renderHookWithProviders(() => useItemLabels([31, 31, 77, 31]), { fetch });

    await waitFor(() => {
      expect(result.current.size).toBe(2);
    });
    expect(seen.map((url) => url.pathname).sort()).toEqual(['/mdm/items/31', '/mdm/items/77']);
  });

  it('단건 조회와 받아 둔 것을 나눠 쓴다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(9000, seen));
    const queryClient = createTestQueryClient();

    const labels = renderHookWithProviders(() => useItemLabels([31]), { fetch, queryClient });

    await waitFor(() => {
      expect(labels.result.current.size).toBe(1);
    });

    const single = renderHookWithProviders(() => useItem(31), { fetch, queryClient });

    await waitFor(() => {
      expect(single.result.current.data?.itemCode).toBe('RM-31');
    });
    expect(seen).toHaveLength(1);
  });
});

describe('품목 찾기', () => {
  it('찾는 말이 없어도 한 쪽만 청한다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(9000, seen));

    const { result } = renderHookWithProviders(() => useItemSearch('   '), { fetch });

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(50);
    });
    expect(seen[0]?.searchParams.get('size')).toBe('50');
    expect(seen[0]?.searchParams.get('q')).toBeNull();
    expect(result.current.data?.total).toBe(9000);
  });

  it('더 부르면 앞 쪽 뒤에 이어 붙는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(120, seen));

    const { result } = renderHookWithProviders(() => useItemSearch(''), { fetch });

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(50);
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(100);
    });
    expect(result.current.data?.items[0]?.itemCode).toBe('RM-1');
    expect(result.current.data?.items[50]?.itemCode).toBe('RM-51');
    expect(seen[1]?.searchParams.get('page')).toBe('2');
  });

  it('다 받으면 더 부를 것이 없다고 말한다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(60, seen));

    const { result } = renderHookWithProviders(() => useItemSearch(''), { fetch });

    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(60);
    });
    expect(result.current.hasNextPage).toBe(false);
  });

  it('찾는 말을 지우면 쪽을 처음부터 다시 센다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(120, seen));

    let term = '';
    const { result, rerender } = renderHookWithProviders(() => useItemSearch(term), { fetch });

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(50);
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(100);
    });

    term = 'RM-11';
    rerender();

    await waitFor(() => {
      expect(result.current.data?.items.every((each) => each.itemCode.includes('RM-11'))).toBe(
        true,
      );
    });

    term = '';
    rerender();

    await waitFor(() => {
      expect(result.current.data?.items.length).toBe(50);
    });
    expect(result.current.hasNextPage).toBe(true);
  });

  it('앞 쪽 밖의 품목도 찾아서 고를 수 있다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(masterRoutes(9000, seen));

    const { result } = renderHookWithProviders(() => useItemSearch('RM-8999'), { fetch });

    await waitFor(() => {
      expect(result.current.data?.items[0]?.itemId).toBe(8999);
    });
    expect(seen[0]?.searchParams.get('q')).toBe('RM-8999');
  });
});

describe('품목 코드의 상태', () => {
  it('못 받았으면 연결되면 표시된다고 말한다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);

    const { result } = renderHookWithProviders(() => useItemCodes([31]), { fetch });

    await waitFor(() => {
      expect(result.current(31).kind).toBe('failed');
    });
    expect(referenceLabel(result.current(31))).toBe('연결되면 표시됩니다');
  });

  it('아직 받는 중이면 받는 중이라고 말한다', () => {
    const fetch = createStubFetch(masterRoutes(9000, []));

    const { result } = renderHookWithProviders(() => useItemCodes([31]), { fetch });

    expect(result.current(31).kind).toBe('loading');
    expect(referenceLabel(result.current(31))).toBe('이름 불러오는 중');
  });

  it('받으면 품목 코드를 말한다', async () => {
    const fetch = createStubFetch(masterRoutes(9000, []));

    const { result } = renderHookWithProviders(() => useItemCodes([31]), { fetch });

    await waitFor(() => {
      expect(referenceLabel(result.current(31))).toBe('RM-31');
    });
  });

  it('번호가 없으면 빈 값으로 둔다', () => {
    const fetch = createStubFetch(masterRoutes(9000, []));

    const { result } = renderHookWithProviders(() => useItemCodes([]), { fetch });

    expect(result.current(null).kind).toBe('empty');
    expect(referenceLabel(result.current(null))).toBe('—');
  });
});

describe('단위 표기', () => {
  const uoms = new Map([[1, 'KG']]);

  it('받은 단위는 그대로 보인다', () => {
    expect(uomLabelOf(uoms, 1)).toBe('KG');
  });

  it('못 받은 단위는 없다고 말한다', () => {
    expect(uomLabelOf(uoms, 77)).toBe('단위 없음');
    expect(uomLabelOf(undefined, 1)).toBe('단위 없음');
  });

  it('단위 번호가 없는 자리는 비운다', () => {
    expect(uomLabelOf(uoms, null)).toBe('');
    expect(uomLabelOf(uoms, undefined)).toBe('');
  });
});

const partnerRoutes = (counts: Record<string, number>, seen: URL[]): StubRoute[] => [
  {
    match: (request) => new URL(request.url).pathname === '/mdm/partners',
    respond: (request) => {
      const url = new URL(request.url);
      seen.push(url);
      const role = url.searchParams.get('roleTypeCode') ?? '';
      const total = counts[role] ?? 0;
      const asked = Math.min(Number(url.searchParams.get('size') ?? '20'), 200);
      const at = Math.max(Number(url.searchParams.get('page') ?? '1'), 1);
      const from = (at - 1) * asked;
      const items = Array.from(
        { length: Math.max(Math.min(asked, total - from), 0) },
        (_, index) => ({
          partnerId: from + index + 1,
          partnerName: `${role} ${String(from + index + 1)}`,
        }),
      );

      return jsonResponse({ items, page: { page: at, size: asked, total } });
    },
  },
];

describe('거래처 이름', () => {
  it('공급사를 쪽을 넘겨 끝까지 받는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(partnerRoutes({ SUPPLIER: 374 }, seen));

    const { result } = renderHookWithProviders(() => useSuppliers(true), { fetch });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(374);
    });
    expect(result.current.data?.at(-1)?.partnerName).toBe('SUPPLIER 374');
    expect(seen.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
  });

  it('고객사도 쪽을 넘겨 끝까지 받는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch(partnerRoutes({ CUSTOMER: 639 }, seen));

    const { result } = renderHookWithProviders(() => useCustomerNames(true), { fetch });

    await waitFor(() => {
      expect(result.current.data?.get(639)).toBe('CUSTOMER 639');
    });
    expect(seen.map((url) => url.searchParams.get('page'))).toEqual(['1', '2', '3', '4']);
  });
});
