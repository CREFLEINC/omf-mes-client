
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

export const fetchAllPages = async <Item>(
  fetchPage: (page: number, size: number) => Promise<PagedResponse<Item>>,
  options: { size?: number; maxPages?: number } = {},
): Promise<AllPagesResult<Item>> => {
  const size = options.size ?? PAGE_SIZE;
  const maxPages = options.maxPages ?? MAX_PAGES;

  const first = await fetchPage(1, size);
  const items = [...first.items];

  for (let page = 2; page <= maxPages && items.length < first.page.total; page += 1) {
    const next = await fetchPage(page, size);

    if (next.items.length === 0 || next.page.page !== page) break;

    items.push(...next.items);
  }

  return { items, page: first.page, truncated: items.length < first.page.total };
};
