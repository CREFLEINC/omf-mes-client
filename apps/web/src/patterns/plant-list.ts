import type { ApiClient } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

const PLANT_LIST_KEY = ['mdm-plants'] as const;

export const fetchPlantList = (
  reader: SharedMasterReader,
  client: ApiClient['client'],
  { includeInactive }: { includeInactive: boolean },
) =>
  fetchSharedMasterList(
    reader,
    [...PLANT_LIST_KEY, includeInactive ? 'with-inactive' : 'valid-only'],
    (page, size) =>
      runRequest(() =>
        client.GET('/mdm/plants', {
          params: {
            query: includeInactive ? { includeInactive: true, page, size } : { page, size },
          },
        }),
      ),
  );
