import type { ApiClient } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

const UOM_LIST_KEY = ['mdm-uoms', 'with-inactive'] as const;

export const fetchUomList = (reader: SharedMasterReader, client: ApiClient['client']) =>
  fetchSharedMasterList(reader, UOM_LIST_KEY, (page, size) =>
    runRequest(() =>
      client.GET('/mdm/uoms', { params: { query: { includeInactive: true, page, size } } }),
    ),
  );
