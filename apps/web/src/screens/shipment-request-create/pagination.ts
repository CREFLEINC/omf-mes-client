import { messages } from '@omf-mes/i18n';

import type { PageMeta } from './types';

const t = messages.shipmentRequestCreate;

export interface PageView {
  page: number;
  size: number;
  total: number;
  totalPages: number;
  rangeLabel: string;
  canPrev: boolean;
  canNext: boolean;
  isBeyondLast: boolean;
}

export const toPageView = (meta: PageMeta, shown: number): PageView => {
  const size = meta.size > 0 ? meta.size : 1;
  const page = meta.page > 0 ? meta.page : 1;
  const totalPages = Math.ceil(meta.total / size);

  const start = (page - 1) * size + 1;

  return {
    page,
    size,
    total: meta.total,
    totalPages,
    rangeLabel:
      shown > 0
        ? t.pageNav.range(start, start + shown - 1, meta.total)
        : t.pageNav.totalOnly(meta.total),
    canPrev: page > 1,
    canNext: page < totalPages,
    isBeyondLast: meta.total > 0 && page > totalPages,
  };
};
