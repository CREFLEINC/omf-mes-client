import { createApiClient, type DocumentProgressLine } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { fetchDocumentLines, LINE_LIMIT, toLineQuery, TooManyLinesError } from './document-lines';

const query = {
  documentTypeCode: 'GOODS_ISSUE',
  warehouseId: 12,
  cancellableOnly: true,
} as const;

const line = (documentId: number, lineNo: number) =>
  ({ documentId, lineNo }) as DocumentProgressLine;

const clientOf = (pages: DocumentProgressLine[][], total: number) => {
  const asked: URL[] = [];
  const { client } = createApiClient({
    baseUrl: 'http://localhost',
    fetch: (request) => {
      const url = new URL(request.url);
      asked.push(url);
      const page = Number(url.searchParams.get('page'));
      return Promise.resolve(
        jsonResponse({ items: pages[page - 1] ?? [], page: { page, size: 200, total } }),
      );
    },
  });

  return { client, asked };
};

describe('toLineQuery', () => {
  it('입고나 출고이고 창고를 골랐을 때만 조건이 된다', () => {
    expect(toLineQuery({ ...query, page: 3, size: 100 })).toEqual(query);
    expect(toLineQuery({ documentTypeCode: 'GOODS_ISSUE', cancellableOnly: false })).toBeNull();
    expect(toLineQuery({ ...query, documentTypeCode: 'STOCK_TRANSFER' })).toBeNull();
    expect(toLineQuery(null)).toBeNull();
  });
});

describe('fetchDocumentLines', () => {
  it('가운데 쪽이 비어도 전체 건수만큼 끝까지 읽고 겹친 줄은 한 번만 담는다', async () => {
    const { client, asked } = clientOf(
      [[line(3, 1), line(2, 1)], [], [line(2, 1), line(2, 2)]],
      600,
    );

    const lines = await fetchDocumentLines(client, query);

    expect(lines.map((row) => [row.documentId, row.lineNo])).toEqual([
      [3, 1],
      [2, 1],
      [2, 2],
    ]);
    expect(asked).toHaveLength(3);
    expect(asked[0]?.searchParams.get('warehouseId')).toBe('12');
    expect(asked[0]?.searchParams.get('cancellableOnly')).toBe('true');
  });

  it('한도를 넘으면 일부만 담지 않고 멈춘다', async () => {
    const { client, asked } = clientOf([[line(1, 1)]], LINE_LIMIT + 1);

    await expect(fetchDocumentLines(client, query)).rejects.toBeInstanceOf(TooManyLinesError);
    expect(asked).toHaveLength(1);
  });
});
