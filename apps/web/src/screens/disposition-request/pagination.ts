import type { PageMeta } from './types';

export interface PageView {
  page: number;
  size: number;
  total: number;
  isBeyondLast: boolean;
}

export const toPageView = (meta: PageMeta): PageView => {
  const size = meta.size > 0 ? meta.size : 1;
  const page = meta.page > 0 ? meta.page : 1;

  return {
    page,
    size,
    total: meta.total,
    isBeyondLast: meta.total > 0 && page > Math.ceil(meta.total / size),
  };
};
