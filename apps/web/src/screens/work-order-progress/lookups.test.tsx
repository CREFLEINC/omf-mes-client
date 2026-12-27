import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  itemTextsResponse,
} from '../../test/api-harness';
import { useItemNames, useProcessLookup, useProductionLineLookup } from './lookups';

const ITEM = {
  itemId: 5001,
  itemCode: 'SYN-ITEM-0001',
  itemName: '합성 품목',
  itemTypeCode: 'SYN_PRODUCT',
  baseUomId: 11,
  lotControlled: true,
  serialControlTypeCode: 'SYN_NONE',
  inspectionRequired: false,
  fifoPolicyCode: 'SYN_FIFO',
  negativeStockAllowed: false,
  isActive: true,
  erpSpec: 'TA5610 EU,BLACK',
};

const LINE = {
  productionLineId: 7,
  plantId: 1,
  lineCode: 'SYN-LINE-A',
  lineName: '합성 라인',
  lineTypeCode: 'SYN_ASSY',
  isActive: true,
};

const PROCESS = {
  processId: 41,
  processCode: 'SYN-PR-01',
  processName: '합성 공정',
  processTypeCode: 'SYN_INTERNAL',
  isActive: true,
};

const stub = (
  options: { fail?: boolean; total?: number } = {},
): { urls: string[]; fetch: StubFetch } => {
  const urls: string[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(`${url.pathname}${url.search}`);

    if (options.fail === true) return jsonResponse({ message: '실패' }, { status: 500 });

    if (url.pathname === '/mdm/item-texts') {
      return itemTextsResponse(request, (itemId) => (itemId === 5001 ? ITEM : undefined));
    }

    const items = url.pathname === '/mdm/processes' ? [PROCESS] : [LINE];
    const total = options.total ?? items.length;
    return jsonResponse({ items, page: { page: 1, size: 200, total } });
  };

  return { urls, fetch };
};

describe('useItemNames', () => {
  const ITEM_IDS = [5001, 5002];

  it('⭐ 번호를 모아 한 번에 묻고 목록은 부르지 않는다', async () => {
    const stubbed = stub();

    renderHookWithProviders(() => useItemNames(ITEM_IDS), { fetch: stubbed.fetch });

    await waitFor(() => {
      expect(stubbed.urls).toHaveLength(1);
    });
    expect(stubbed.urls[0]).toBe('/mdm/item-texts?itemIds=5001%2C5002');
    expect(stubbed.urls.some((url) => url.startsWith('/mdm/items?'))).toBe(false);
  });

  it('같은 품목을 가리키는 지시가 여럿이어도 한 번만 묻는다', async () => {
    const stubbed = stub();

    renderHookWithProviders(() => useItemNames([5001, 5001, 5001]), { fetch: stubbed.fetch });

    await waitFor(() => {
      expect(stubbed.urls).toHaveLength(1);
    });
  });

  it('부를 번호가 없으면 요청도 없다', () => {
    const stubbed = stub();

    const { result } = renderHookWithProviders(() => useItemNames([]), { fetch: stubbed.fetch });

    expect(stubbed.urls).toEqual([]);
    expect(result.current.isPending).toBe(false);
  });
});

const WITH_SESSION = { withSessionProvider: true, session: null } as const;

describe('useProcessLookup', () => {
  it('쓰지 않게 된 공정까지 받는다', async () => {
    const stubbed = stub();

    renderHookWithProviders(() => useProcessLookup(), { ...WITH_SESSION, fetch: stubbed.fetch });

    await waitFor(() => {
      expect(stubbed.urls).toHaveLength(1);
    });
    expect(stubbed.urls[0]).toContain('includeInactive=true');
  });

  it('공정이 한 쪽을 넘으면 다음 쪽까지 읽어 뒤쪽 공정의 이름도 찾는다', async () => {
    const processes = Array.from({ length: 230 }, (_, index) => ({
      ...PROCESS,
      processId: 100 + index,
      processCode: `SYN-PR-${String(index)}`,
      processName: `합성 공정 ${String(index)}`,
    }));
    const paged: StubFetch = async (request) => {
      const params = new URL(request.url).searchParams;
      const page = Number(params.get('page') ?? '1');
      const size = Number(params.get('size') ?? '50');
      const start = (page - 1) * size;

      return jsonResponse({
        items: processes.slice(start, start + size),
        page: { page, size, total: processes.length },
      });
    };

    const { result } = renderHookWithProviders(() => useProcessLookup(), {
      ...WITH_SESSION,
      fetch: paged,
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });

    expect(result.current.labelOf(329)).toBe('합성 공정 229');
    expect(result.current.isTruncated).toBe(false);
  });
});

describe('useProductionLineLookup', () => {
  it('셋이 서로 다른 자리에서 받는다 — 캐시가 섞이지 않는다', async () => {
    const stubbed = stub();

    renderHookWithProviders(
      () => ({
        items: useItemNames([5001]),
        lines: useProductionLineLookup(),
        processes: useProcessLookup(),
      }),
      { ...WITH_SESSION, fetch: stubbed.fetch },
    );

    await waitFor(() => {
      expect(stubbed.urls).toHaveLength(3);
    });
    for (const path of ['/mdm/item-texts', '/mdm/production-lines', '/mdm/processes']) {
      expect(stubbed.urls.some((url) => url.startsWith(path))).toBe(true);
    }
  });
});
