import type { ApiClient, DocumentProgressLine } from '@omf-mes/api-client';

import { runRequest } from '../../patterns/request';
import type { DocumentProgressListQuery } from './filters';

export const LINE_PAGE_SIZE = 200;
export const LINE_PAGE_LIMIT = 100;
export const LINE_LIMIT = LINE_PAGE_SIZE * LINE_PAGE_LIMIT;

export class TooManyLinesError extends Error {}

type LineQuery = Omit<DocumentProgressListQuery, 'documentTypeCode' | 'page' | 'size'> & {
  documentTypeCode: 'GOODS_RECEIPT' | 'GOODS_ISSUE';
  warehouseId: number;
};

export const toLineQuery = (query: DocumentProgressListQuery | null): LineQuery | null => {
  if (query === null) return null;

  const { documentTypeCode, warehouseId, page: _page, size: _size, ...rest } = query;
  if (documentTypeCode !== 'GOODS_RECEIPT' && documentTypeCode !== 'GOODS_ISSUE') return null;

  return warehouseId === undefined ? null : { ...rest, documentTypeCode, warehouseId };
};

export const fetchDocumentLines = async (
  client: ApiClient['client'],
  query: LineQuery,
): Promise<DocumentProgressLine[]> => {
  const lines = new Map<string, DocumentProgressLine>();

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/logistics/document-progress/lines', {
        params: { query: { ...query, page, size: LINE_PAGE_SIZE } },
      }),
    );
    if (data.page.total > LINE_LIMIT) throw new TooManyLinesError();

    for (const line of data.items) {
      lines.set(`${String(line.documentId)}:${String(line.lineNo)}`, line);
    }

    if (page * data.page.size >= data.page.total) return [...lines.values()];
    if (page >= LINE_PAGE_LIMIT) throw new TooManyLinesError();
  }
};
