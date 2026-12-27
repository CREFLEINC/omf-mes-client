import type { ApiClient } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

const BUSINESS_UNIT_LIST_KEY = ['mdm-business-units'] as const;

export const fetchBusinessUnitList = (
  reader: SharedMasterReader,
  client: ApiClient['client'],
  { includeInactive }: { includeInactive: boolean },
) =>
  fetchSharedMasterList(
    reader,
    [...BUSINESS_UNIT_LIST_KEY, includeInactive ? 'with-inactive' : 'valid-only'],
    (page, size) =>
      runRequest(() =>
        client.GET('/mdm/business-units', {
          params: {
            query: includeInactive ? { includeInactive: true, page, size } : { page, size },
          },
        }),
      ),
  );
