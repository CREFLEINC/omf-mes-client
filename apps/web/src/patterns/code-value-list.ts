import type { ApiClient, paths } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

export const CODE_VALUE_LIST_KEY = ['mdm-code-values'] as const;

export type CodeValueListFilter = Omit<
  NonNullable<paths['/mdm/code-values']['get']['parameters']['query']>,
  'q' | 'page' | 'size'
>;

export const fetchCodeValueList = (
  reader: SharedMasterReader,
  client: ApiClient['client'],
  { includeInactive, ...rest }: CodeValueListFilter,
) => {
  const filter = includeInactive === true ? { ...rest, includeInactive: true } : rest;

  return fetchSharedMasterList(reader, [...CODE_VALUE_LIST_KEY, filter], (page, size) =>
    runRequest(() =>
      client.GET('/mdm/code-values', { params: { query: { ...filter, page, size } } }),
    ),
  );
};
