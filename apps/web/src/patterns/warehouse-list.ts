import type { ApiClient, paths } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

export const WAREHOUSE_LIST_KEY = ['mdm-warehouses'] as const;

export type WarehouseListFilter = Omit<
  NonNullable<paths['/mdm/warehouses']['get']['parameters']['query']>,
  'q' | 'page' | 'size'
>;

export const fetchWarehouseList = (
  reader: SharedMasterReader,
  client: ApiClient['client'],
  { includeInactive, ...rest }: WarehouseListFilter,
) => {
  const filter = includeInactive === true ? { ...rest, includeInactive: true } : rest;

  return fetchSharedMasterList(reader, [...WAREHOUSE_LIST_KEY, filter], (page, size) =>
    runRequest(() =>
      client.GET('/mdm/warehouses', { params: { query: { ...filter, page, size } } }),
    ),
  );
};
