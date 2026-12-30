export const EVERY_PAGE_LIMIT = 50;

interface PageOf<Row> {
  items: readonly Row[];
  /** `totalCapped` — 서버가 세기를 멈췄다. 실제 건수는 `total` 보다 많다. */
  page: { total: number; totalCapped?: boolean };
}

export const isTotalCapped = (page: PageOf<unknown>['page']): boolean => page.totalCapped === true;

export interface EveryPage<Row> {
  rows: Row[];
  total: number;
  complete: boolean;
}

export const readEveryPage = async <Row>(
  read: (page: number) => Promise<PageOf<Row>>,
  limit: number = EVERY_PAGE_LIMIT,
): Promise<EveryPage<Row>> => {
  const rows: Row[] = [];
  let total = 0;
  let isCapped = false;

  for (let page = 1; page <= limit; page += 1) {
    const data = await read(page);

    rows.push(...data.items);
    total = data.page.total;
    isCapped = isTotalCapped(data.page);

    if (data.items.length === 0 || rows.length >= total) break;
  }

  return { rows, total, complete: !isCapped && rows.length >= total };
};

export const PAGES_TOGETHER = 4;
export const TOGETHER_PAGE_LIMIT = 250;

export const readPagesTogether = async <Row>(
  read: (page: number) => Promise<PageOf<Row>>,
  limit: number = TOGETHER_PAGE_LIMIT,
): Promise<EveryPage<Row>> => {
  const first = await read(1);
  const { total } = first.page;
  const pageCount =
    first.items.length === 0 ? 1 : Math.min(limit, Math.ceil(total / first.items.length));
  const pages: (readonly Row[])[] = [first.items];
  let next = 2;

  const readOn = async (): Promise<void> => {
    while (next <= pageCount) {
      const page = next;
      next += 1;
      pages[page - 1] = (await read(page)).items;
    }
  };

  await Promise.all(Array.from({ length: PAGES_TOGETHER }, readOn));
  const rows = pages.flat();

  return { rows, total, complete: !isTotalCapped(first.page) && rows.length >= total };
};
