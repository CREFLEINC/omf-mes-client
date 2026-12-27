export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface PagedResponse<Item> {
  items: Item[];
  page: PageMeta;
}

export interface AllPagesResult<Item> {
  items: Item[];
  page: PageMeta;
  truncated: boolean;
}

export const PAGE_SIZE = 200;

export const MAX_PAGES = 25;

type FetchPage<Item> = (page: number, size: number) => Promise<PagedResponse<Item>>;

const readOnward = async <Item>(
  first: PagedResponse<Item>,
  fetchPage: FetchPage<Item>,
  size: number,
  maxPages: number,
): Promise<AllPagesResult<Item>> => {
  const items = [...first.items];

  for (let page = 2; page <= maxPages && items.length < first.page.total; page += 1) {
    const next = await fetchPage(page, size);

    if (next.items.length === 0 || next.page.page !== page) break;

    items.push(...next.items);
  }

  return { items, page: first.page, truncated: items.length < first.page.total };
};

export const fetchAllPages = async <Item>(
  fetchPage: FetchPage<Item>,
  options: { size?: number; maxPages?: number } = {},
): Promise<AllPagesResult<Item>> => {
  const size = options.size ?? PAGE_SIZE;
  const maxPages = options.maxPages ?? MAX_PAGES;

  return readOnward(await fetchPage(1, size), fetchPage, size, maxPages);
};

export const fetchNewestPages = async <Item>(
  fetchOldestFirstPage: FetchPage<Item>,
  keyOf: (item: Item) => string | number,
  options: { size?: number; maxPages?: number } = {},
): Promise<AllPagesResult<Item>> => {
  const size = options.size ?? PAGE_SIZE;
  const maxPages = options.maxPages ?? MAX_PAGES;
  const first = await fetchOldestFirstPage(1, size);
  const servedSize = first.page.size > 0 ? Math.min(first.page.size, size) : size;
  const limit = servedSize * maxPages;

  if (first.page.total <= limit) return readOnward(first, fetchOldestFirstPage, size, maxPages);

  const lastPage = Math.ceil(first.page.total / servedSize);
  const stopPage = Math.max(2, lastPage - maxPages);
  const pages: Item[][] = [];
  let count = 0;

  for (let page = lastPage; page >= stopPage && count < limit; page -= 1) {
    const next = await fetchOldestFirstPage(page, size);

    pages.unshift(next.items);
    count += next.items.length;
  }

  if (count < limit && stopPage === 2) pages.unshift(first.items);

  const unique = [...new Map(pages.flat().map((item) => [keyOf(item), item] as const)).values()];
  const items = unique.slice(-limit);

  return { items, page: first.page, truncated: items.length < first.page.total };
};
