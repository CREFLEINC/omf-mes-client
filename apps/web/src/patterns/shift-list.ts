import type { ApiClient, paths } from '@omf-mes/api-client';

import { runRequest } from './request';
import { fetchSharedMasterList, type SharedMasterReader } from './shared-master-list';

export const SHIFT_LIST_KEY = ['mdm-shifts'] as const;

export type ShiftListFilter = Omit<
  NonNullable<paths['/mdm/shifts']['get']['parameters']['query']>,
  'q' | 'page' | 'size'
>;

export const fetchShiftList = (
  reader: SharedMasterReader,
  client: ApiClient['client'],
  { includeInactive, ...rest }: ShiftListFilter,
) => {
  const filter = includeInactive === true ? { ...rest, includeInactive: true } : rest;

  return fetchSharedMasterList(reader, [...SHIFT_LIST_KEY, filter], (page, size) =>
    runRequest(() => client.GET('/mdm/shifts', { params: { query: { ...filter, page, size } } })),
  );
};
