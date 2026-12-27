import type { ApiClient } from '@omf-mes/api-client';
import type { QueryClient } from '@tanstack/react-query';

import { runRequest } from './request';

export const UOM_LIST_KEY = ['mdm-uoms', 'with-inactive'] as const;

const UOM_LIST_SIZE = 200;
const UOM_LIST_FRESH_MS = 5 * 60_000;

export const fetchUomList = (queryClient: QueryClient, client: ApiClient['client']) =>
  queryClient.fetchQuery({
    queryKey: UOM_LIST_KEY,
    staleTime: UOM_LIST_FRESH_MS,
    retry: false,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/uoms', {
          params: { query: { includeInactive: true, size: UOM_LIST_SIZE } },
        }),
      ),
  });
