export const EVERY_PAGE_LIMIT = 50;

interface PageOf<Row> {
  items: readonly Row[];
  page: { total: number };
}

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

  for (let page = 1; page <= limit; page += 1) {
    const data = await read(page);

    rows.push(...data.items);
    total = data.page.total;

    if (data.items.length === 0 || rows.length >= total) break;
  }

  return { rows, total, complete: rows.length >= total };
};
