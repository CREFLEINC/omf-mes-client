import { messages } from '@omf-mes/i18n';

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface PageView {
  page: number;
  size: number;
  total: number;
  canPrev: boolean;
  canNext: boolean;
  isBeyondLast: boolean;
  rangeLabel: string;
}

const t = messages.workOrderProgress.page;

export const toPageView = (meta: PageMeta, shown: number): PageView => {
  const size = meta.size > 0 ? meta.size : 1;
  const page = meta.page > 0 ? meta.page : 1;
  const totalPages = Math.ceil(meta.total / size);
  const start = (page - 1) * size + 1;

  return {
    page,
    size,
    total: meta.total,
    canPrev: page > 1,
    canNext: page < totalPages,
    isBeyondLast: meta.total > 0 && page > totalPages,
    rangeLabel: shown === 0 ? t.total(meta.total) : t.range(start, start + shown - 1, meta.total),
  };
};
