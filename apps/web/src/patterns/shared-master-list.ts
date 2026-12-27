import type { QueryClient, QueryKey } from '@tanstack/react-query';

import { fetchAllPages, type AllPagesResult, type PagedResponse } from './fetch-all-pages';

const SHARED_MASTER_FRESH_MS = 5 * 60_000;

export interface SharedMasterReader {
  client: QueryClient;
  queryKey: QueryKey;
}

export const fetchSharedMasterList = <Item>(
  reader: SharedMasterReader,
  sharedKey: QueryKey,
  fetchPage: (page: number, size: number) => Promise<PagedResponse<Item>>,
): Promise<AllPagesResult<Item>> => {
  const isReadingAgain = reader.client.getQueryState(reader.queryKey)?.data !== undefined;

  return reader.client.fetchQuery({
    queryKey: sharedKey,
    staleTime: isReadingAgain ? 0 : SHARED_MASTER_FRESH_MS,
    retry: false,
    queryFn: () => fetchAllPages(fetchPage),
  });
};
