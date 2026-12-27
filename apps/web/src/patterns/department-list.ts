import type { ApiClient } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

export const DEPARTMENT_LIST_KEY = ['mdm-departments'] as const;

export const fetchDepartmentList = (
  reader: SharedMasterReader,
  client: ApiClient['client'],
  { includeInactive }: { includeInactive: boolean },
) =>
  fetchSharedMasterList(
    reader,
    [...DEPARTMENT_LIST_KEY, includeInactive ? 'with-inactive' : 'valid-only'],
    (page, size) =>
      runRequest(() =>
        client.GET('/mdm/departments', { params: { query: { includeInactive, page, size } } }),
      ),
  );
