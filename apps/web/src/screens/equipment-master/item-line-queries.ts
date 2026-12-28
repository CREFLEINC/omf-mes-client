import type {
  ItemProductionLine,
  ItemProductionLineCreate,
  ItemProductionLineImport,
  ItemProductionLineImportResult,
  ItemProductionLineList,
  ItemProductionLineUpdate,
} from '@omf-mes/api-client';
import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { ListPaging } from './queries';

export interface ItemLineFilters {
  productionLineId: string;
  itemId: string;
  includeInactive: boolean;
}

export const defaultItemLineFilters: ItemLineFilters = {
  productionLineId: '',
  itemId: '',
  includeInactive: false,
};

export const itemLineKeys = {
  all: ['item-production-lines'] as const,
  list: (plantId: string, filters: ItemLineFilters, paging: ListPaging) =>
    ['item-production-lines', 'list', plantId, filters, paging] as const,
  ofLine: (productionLineId: number) =>
    ['item-production-lines', 'line', productionLineId] as const,
};

const idOf = (value: string): number | undefined => {
  if (value === '') return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
};

const defined = <T extends object>(query: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

export const useItemLineList = (
  plantId: string,
  filters: ItemLineFilters,
  paging: ListPaging,
  enabled: boolean,
): UseQueryResult<ItemProductionLineList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemLineKeys.list(plantId, filters, paging),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/item-production-lines', {
          params: {
            query: defined({
              plantId: idOf(plantId),
              productionLineId: idOf(filters.productionLineId),
              itemId: idOf(filters.itemId),
              includeInactive: filters.includeInactive ? true : undefined,
              page: paging.page,
              size: paging.size,
            }),
          },
          signal,
        }),
      ),
  });
};

export const useLineItems = (
  productionLineId: number | null,
  enabled: boolean,
): UseQueryResult<ItemProductionLineList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemLineKeys.ofLine(productionLineId ?? 0),
    enabled: enabled && productionLineId !== null,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/item-production-lines', {
            params: { query: { productionLineId: productionLineId ?? 0, page, size } },
            signal,
          }),
        ),
      ),
  });
};

export const ITEM_LINE_FIELDS = [
  'itemId',
  'productionLineId',
  'isDefault',
  'priorityNo',
  'isActive',
  'remarks',
] as const;

export const useCreateItemLine = (
  onSuccess: (created: ItemProductionLine) => void,
): MasterWriteResult<ItemProductionLineCreate> => {
  const { client } = useApiClient();
  return useMasterWrite<ItemProductionLineCreate, ItemProductionLine>({
    request: (body, headers) =>
      client.POST('/mdm/item-production-lines', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [itemLineKeys.all, ['equipment-groups']],
    knownFields: ITEM_LINE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export interface ItemLineEdit {
  target: ItemProductionLine;
  body: ItemProductionLineUpdate;
}

export const useUpdateItemLine = (
  onSuccess: (updated: ItemProductionLine) => void,
): MasterWriteResult<ItemLineEdit> => {
  const { client } = useApiClient();
  return useMasterWrite<ItemLineEdit, ItemProductionLine>({
    request: ({ target, body }, headers) =>
      client.PUT('/mdm/item-production-lines/{itemProductionLineId}', {
        params: {
          path: { itemProductionLineId: target.itemProductionLineId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': String(target.versionNo),
          },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [itemLineKeys.all, ['equipment-groups']],
    knownFields: ITEM_LINE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const useValidateItemLineImport = () => {
  const { client } = useApiClient();
  return useMutation({
    mutationFn: (body: ItemProductionLineImport) =>
      runRequest(() => client.POST('/mdm/item-production-line-imports:validate', { body })),
  });
};

export const useRegisterItemLineImport = (
  onSuccess: (result: ItemProductionLineImportResult) => void,
): MasterWriteResult<ItemProductionLineImport> => {
  const { client } = useApiClient();
  return useMasterWrite<ItemProductionLineImport, ItemProductionLineImportResult>({
    request: (body, headers) =>
      client.POST('/mdm/item-production-line-imports', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [itemLineKeys.all, ['equipment-groups']],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
