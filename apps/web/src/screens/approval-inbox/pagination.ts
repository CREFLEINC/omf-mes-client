import type { PageMeta } from './types';

export interface PageView {
  page: number;
  size: number;
  total: number;
  totalPages: number;
  isBeyondLast: boolean;
}

export const toPageView = (meta: PageMeta): PageView => {
  const size = meta.size > 0 ? meta.size : 1;
  const page = meta.page > 0 ? meta.page : 1;
  const totalPages = Math.ceil(meta.total / size);

  return {
    page,
    size,
    total: meta.total,
    totalPages,
    isBeyondLast: meta.total > 0 && page > totalPages,
  };
};
