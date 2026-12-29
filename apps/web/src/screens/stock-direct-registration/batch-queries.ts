import {
  createIdempotencyKey,
  type ApiError,
  type ErrorItem,
  type components,
  type StockDirectRegistrationBatch,
  type StockDirectRegistrationBatchCreate,
  type StockDirectRegistrationBatchValidation,
} from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchQueryPastCancel } from '../../patterns/fetch-query-past-cancel';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { BATCH_FIELDS, type BatchField } from './batch-rows';
import type { DefaultsPatch } from './item-defaults';
import { registrationKeys } from './queries';
import type { Location } from './types';

export type BatchCreate = StockDirectRegistrationBatchCreate;
export type Batch = StockDirectRegistrationBatch;
export type BatchValidation = StockDirectRegistrationBatchValidation;

export interface ItemBrief {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemTypeCode: string;
  baseUomId: number;
  defaultLotStorageUomId: number | null;
  defaultPackageUomId: number | null;
  defaultPackageCount: number | null;
  defaultLotSize: number | null;
  boxNumbered: boolean;
}

const batchKeys = {
  detail: (id: number) => ['stock-direct-registration-batch', 'detail', id] as const,
  items: ['stock-direct-registration-batch', 'item-by-code'] as const,
  itemByCode: (code: string, types: readonly string[]) =>
    ['stock-direct-registration-batch', 'item-by-code', code, types] as const,
};

export const useValidateBatch = () => {
  const { client } = useApiClient();
  return useMutation({
    mutationFn: (body: BatchCreate) =>
      runRequest(() =>
        client.POST('/inventory/stock-direct-registration-batches:validate', { body }),
      ),
  });
};

export const useCreateBatch = (
  onSuccess: (batch: Batch) => void,
): MasterWriteResult<BatchCreate> => {
  const { client } = useApiClient();
  return useMasterWrite<BatchCreate, Batch>({
    request: (body, headers) =>
      client.POST('/inventory/stock-direct-registration-batches', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [registrationKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const useBatch = (id: number | null): UseQueryResult<Batch> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: batchKeys.detail(id ?? -1),
    enabled: id !== null,
    staleTime: 0,
    queryFn: ({ signal }) => {
      if (id === null) throw new Error('묶음을 고르기 전에는 조회하지 않습니다.');
      return runRequest(() =>
        client.GET(
          '/inventory/stock-direct-registration-batches/{stockDirectRegistrationBatchId}',
          {
            params: { path: { stockDirectRegistrationBatchId: id } },
            signal,
          },
        ),
      );
    },
  });
};

export const useItemByCode = (): ((
  code: string,
  types: readonly string[],
) => Promise<ItemBrief | null>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  return (code, types) =>
    queryClient.fetchQuery({
      queryKey: batchKeys.itemByCode(code, types),
      staleTime: 5 * 60_000,
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/mdm/items', {
            params: {
              query: { q: code, itemTypeCode: [...types], includeInactive: false, size: 20 },
            },
          }),
        );
        const found = data.items.find((item) => item.itemCode.toLowerCase() === code.toLowerCase());
        return found === undefined
          ? null
          : {
              itemId: found.itemId,
              itemCode: found.itemCode,
              itemName: found.itemName,
              itemTypeCode: found.itemTypeCode,
              baseUomId: found.baseUomId,
              defaultLotStorageUomId: found.defaultLotStorageUomId ?? null,
              defaultPackageUomId: found.defaultPackageUomId ?? null,
              defaultPackageCount: found.defaultPackageCount ?? null,
              defaultLotSize: found.defaultProductionLotSize ?? null,
              boxNumbered: found.boxNumbered ?? false,
            };
      },
    });
};

type ItemUpdate = components['schemas']['ItemUpdate'];

export interface ItemDefaultsFailure {
  itemId: number;
  error: ApiError;
}

export interface ItemDefaultsResult {
  saved: number[];
  failed: ItemDefaultsFailure[];
}

export const useSaveItemDefaults = () => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patches: readonly DefaultsPatch[]): Promise<ItemDefaultsResult> => {
      const result: ItemDefaultsResult = { saved: [], failed: [] };
      for (const { itemId, ...defaults } of patches) {
        try {
          const { item } = await runRequest(() =>
            client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
          );
          const body: ItemUpdate = {
            lotControlled: item.lotControlled,
            serialControlTypeCode: item.serialControlTypeCode,
            inspectionRequired: item.inspectionRequired,
            fifoPolicyCode: item.fifoPolicyCode,
            negativeStockAllowed: item.negativeStockAllowed,
            isActive: item.isActive,
            shelfLifeDays: item.shelfLifeDays ?? null,
            ...defaults,
          };
          await runRequest(() =>
            client.PUT('/mdm/items/{itemId}', {
              params: {
                path: { itemId },
                header: {
                  'Idempotency-Key': createIdempotencyKey(),
                  'If-Match': etags.ifMatch(`/mdm/items/${String(itemId)}`) ?? '',
                },
              },
              body,
            }),
          );
          result.saved.push(itemId);
        } catch (error) {
          result.failed.push({ itemId, error: toApiError(error) });
        }
      }
      return result;
    },
    onSettled: () => queryClient.removeQueries({ queryKey: batchKeys.items }),
  });
};

const LINE_FIELD = /^lines\[(\d+)\]\.(\w+)$/;

export interface LineErrorItem {
  index: number;
  field: BatchField | null;
  message: string;
}

export const splitLineErrors = (
  error: ApiError | null,
): { lines: LineErrorItem[]; rest: ApiError | null } => {
  if (error === null || error.kind !== 'validation') return { lines: [], rest: error };
  const lines: LineErrorItem[] = [];
  const rest: ErrorItem[] = [];
  for (const item of error.errors) {
    const match = LINE_FIELD.exec(item.field ?? '');
    if (match === null) {
      rest.push(item);
      continue;
    }
    const field = BATCH_FIELDS.find((name) => name === match[2]) ?? null;
    lines.push({ index: Number(match[1]), field, message: item.message });
  }
  return {
    lines,
    rest: rest.length === 0 ? null : { ...error, errors: rest },
  };
};

export const useAssignedLocationFetcher = (): ((itemId: number) => Promise<Location[]>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  return (itemId) =>
    fetchQueryPastCancel(queryClient, {
      queryKey: registrationKeys.assignedLocations(itemId),
      staleTime: 60_000,
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { itemId, includeInactive: false, size: 50 } },
          }),
        );
        return data.items.filter((location) => location.isActive);
      },
    });
};
