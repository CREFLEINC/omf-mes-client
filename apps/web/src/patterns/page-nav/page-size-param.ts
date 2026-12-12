import { useCallback } from 'react';
import { createSearchParams, useSearchParams, type SetURLSearchParams } from 'react-router';

import { PAGE_SIZES } from './page-nav';

export const PAGE_SIZE_KEY = 'size';

export const pageSizesWith = (fallback: number): readonly number[] =>
  [...new Set<number>([...PAGE_SIZES, fallback])].sort((a, b) => a - b);

export const readPageSizeParam = (params: URLSearchParams, fallback: number): number => {
  const raw = Number(params.get(PAGE_SIZE_KEY));
  return pageSizesWith(fallback).includes(raw) ? raw : fallback;
};

export const toPageSizeSearchParams = (
  params: URLSearchParams,
  size: number,
  fallback: number,
  pageKey = 'page',
): URLSearchParams => {
  const next = new URLSearchParams(params);
  next.delete(pageKey);
  if (size === fallback) next.delete(PAGE_SIZE_KEY);
  else next.set(PAGE_SIZE_KEY, String(size));
  return next;
};

export const withPageSizeParam = (
  params: URLSearchParams,
  size: number,
  fallback: number,
): URLSearchParams => {
  const next = new URLSearchParams(params);
  if (size === fallback) next.delete(PAGE_SIZE_KEY);
  else next.set(PAGE_SIZE_KEY, String(size));
  return next;
};

export const usePageSizeSearchParams = (fallback: number) => {
  const [searchParams, setRaw] = useSearchParams();
  const pageSize = readPageSizeParam(searchParams, fallback);

  const setSearchParams = useCallback<SetURLSearchParams>(
    (next, options) => {
      setRaw(
        (prev) =>
          withPageSizeParam(
            createSearchParams(typeof next === 'function' ? next(prev) : next),
            pageSize,
            fallback,
          ),
        options,
      );
    },
    [setRaw, pageSize, fallback],
  );

  const changePageSize = useCallback(
    (size: number, pageKey = 'page'): void => {
      setRaw((prev) => toPageSizeSearchParams(prev, size, fallback, pageKey));
    },
    [setRaw, fallback],
  );

  return {
    searchParams,
    setSearchParams,
    pageSize,
    changePageSize,
    pageSizes: pageSizesWith(fallback),
  };
};
