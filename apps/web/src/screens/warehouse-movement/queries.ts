import type {
  ShopfloorReceiptCancel,
  MovementDifferenceResolve,
  MovementDifferenceResolved,
  WarehouseMovementDetail,
  WarehouseMovementDocumentPage,
  WarehouseMovementDocumentQuery,
  WarehouseMovementPage,
  WarehouseMovementQuery,
  WarehouseMovementRange,
} from '@omf-mes/api-client';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { saveCsv } from '../../patterns/csv';
import { fetchAllPages, MAX_PAGES, PAGE_SIZE } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { movementCsv, movementDocumentCsv } from './model';

export const movementKeys = {
  all: ['warehouse-movement'] as const,
  list: (query: WarehouseMovementQuery | null) => ['warehouse-movement', 'list', query] as const,
  documents: (query: WarehouseMovementDocumentQuery | null) =>
    ['warehouse-movement', 'documents', query] as const,
  detail: (itemId: number | null, range: WarehouseMovementRange) =>
    ['warehouse-movement', 'detail', itemId, range] as const,
};

export const useMovements = (
  query: WarehouseMovementQuery | null,
): UseQueryResult<WarehouseMovementPage> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: movementKeys.list(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/warehouse-movements', {
          params: { query: query as WarehouseMovementQuery },
          signal,
        }),
      ),
  });
};

export const useMovementDocuments = (
  query: WarehouseMovementDocumentQuery | null,
): UseQueryResult<WarehouseMovementDocumentPage> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: movementKeys.documents(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/warehouse-movement-documents', {
          params: { query: query as WarehouseMovementDocumentQuery },
          signal,
        }),
      ),
  });
};

export const useMovementDetail = (
  itemId: number,
  range: WarehouseMovementRange,
): UseQueryResult<WarehouseMovementDetail> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: movementKeys.detail(itemId, range),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/warehouse-movements/{itemId}', {
          params: { path: { itemId }, query: range },
          signal,
        }),
      ),
  });
};

export const DOWNLOAD_LIMIT = PAGE_SIZE * MAX_PAGES;

export class DownloadTooLargeError extends Error {}

const withinDownloadLimit = <Page extends { page: { total: number } }>(data: Page): Page => {
  if (data.page.total > DOWNLOAD_LIMIT) throw new DownloadTooLargeError();

  return data;
};

export const useDownloadMovements = (
  fileName: string,
): UseMutationResult<void, Error, WarehouseMovementQuery> => {
  const { client } = useApiClient();
  return useMutation({
    mutationFn: async (query) => {
      const all = await fetchAllPages(async (page, size) =>
        withinDownloadLimit(
          await runRequest(() =>
            client.GET('/logistics/warehouse-movements', {
              params: { query: { ...query, page, size } },
            }),
          ),
        ),
      );
      saveCsv(fileName, movementCsv(all.items));
    },
  });
};

export const useDownloadMovementDocuments = (
  fileName: string,
): UseMutationResult<void, Error, WarehouseMovementDocumentQuery> => {
  const { client } = useApiClient();
  return useMutation({
    mutationFn: async (query) => {
      const all = await fetchAllPages(async (page, size) =>
        withinDownloadLimit(
          await runRequest(() =>
            client.GET('/logistics/warehouse-movement-documents', {
              params: { query: { ...query, page, size } },
            }),
          ),
        ),
      );
      saveCsv(fileName, movementDocumentCsv(all.items));
    },
  });
};

export interface ReceiptCancelInput extends ShopfloorReceiptCancel {
  shopfloorReceiptId: number;
}

export const useCancelReceipt = (onSuccess: () => void): MasterWriteResult<ReceiptCancelInput> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: ({ shopfloorReceiptId, ...body }, headers) =>
      client.POST('/logistics/shopfloor-receipts/{shopfloorReceiptId}:cancel', {
        params: {
          path: { shopfloorReceiptId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [movementKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useResolveDifference = (
  onSuccess: (result: MovementDifferenceResolved) => void,
): MasterWriteResult<MovementDifferenceResolve> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/warehouse-movements/differences:resolve', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [movementKeys.all],
    knownFields: [],
    onSuccess,
  });
};
