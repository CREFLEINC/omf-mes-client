import { jsonResponse, type StubRoute } from './api-harness';

export interface StubItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  fifoPolicyCode: string;
  storageConditionCode?: string | null;
  baseUomId?: number;
  itemTypeCode?: string;
}

const ITEM_PATH = /^\/mdm\/items\/(\d+)$/;

export const itemRoutes = (items: readonly StubItem[]): StubRoute[] => [
  {
    match: (request) => ITEM_PATH.test(new URL(request.url).pathname),
    respond: (request) => {
      const itemId = Number(ITEM_PATH.exec(new URL(request.url).pathname)?.[1]);
      const found = items.find((item) => item.itemId === itemId);

      return found === undefined
        ? jsonResponse({ error: { code: 'NOT_FOUND' } }, { status: 404 })
        : jsonResponse({ item: found });
    },
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/items',
    respond: (request) => {
      const url = new URL(request.url);
      const q = url.searchParams.get('q');
      const at = Number(url.searchParams.get('page') ?? '1');
      const size = Number(url.searchParams.get('size') ?? '200');
      const matched =
        q === null
          ? items
          : items.filter((item) => item.itemCode.includes(q) || item.itemName.includes(q));
      const from = (at - 1) * size;

      return jsonResponse({
        items: matched.slice(from, from + size),
        page: { page: at, size, total: matched.length },
      });
    },
  },
];
