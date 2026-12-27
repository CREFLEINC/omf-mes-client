import type { components, paths } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages, type AllPagesResult } from '../../patterns/fetch-all-pages';
import { codeValueName } from '../../patterns/master-name';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { StockBalance } from './location-stock';
import type { LayoutView, LocationView } from './types';
import { toLayoutView } from './types';

type WarehouseLayout = components['schemas']['WarehouseLayout'];
type WarehouseLayoutReplace = components['schemas']['WarehouseLayoutReplace'];
type Attachment = components['schemas']['Attachment'];
type AttachmentUpload =
  paths['/app/attachments']['post']['requestBody']['content']['multipart/form-data'];

export const layoutKeys = {
  all: ['warehouse-layout'] as const,
  layout: (warehouseId: number | null) => ['warehouse-layout', 'layout', warehouseId ?? 0] as const,
  locations: (warehouseId: number | null, includeInactive: boolean) =>
    ['warehouse-layout', 'locations', warehouseId ?? 0, includeInactive] as const,
  drawing: (attachmentId: number | null) => ['warehouse-layout', 'drawing', attachmentId] as const,
  stock: (warehouseId: number | null) => ['warehouse-layout', 'stock', warehouseId ?? 0] as const,
  qualityStatuses: ['warehouse-layout', 'quality-statuses'] as const,
};

export const layoutPath = (warehouseId: number): string =>
  `/mdm/warehouses/${String(warehouseId)}/layout`;

export const useLayout = (
  warehouseId: number | null,
  refetchOnMount = true,
): UseQueryResult<LayoutView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: layoutKeys.layout(warehouseId),
    enabled: warehouseId !== null,
    refetchOnMount,
    queryFn: ({ signal }) => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 배치도를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/warehouses/{warehouseId}/layout', {
          params: { path: { warehouseId } },
          signal,
        }),
      ).then(toLayoutView);
    },
  });
};

export const useLocations = (
  warehouseId: number | null,
  includeInactive: boolean,
): UseQueryResult<LocationView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: layoutKeys.locations(warehouseId, includeInactive),
    enabled: warehouseId !== null,
    queryFn: async ({ signal }) => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');

      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: {
              query: {
                warehouseId,
                ...(includeInactive ? { includeInactive: true } : {}),
                page,
                size,
              },
            },
            signal,
          }),
        ),
      );

      return all.items;
    },
  });
};

export const useDrawingContent = (attachmentId: number | null): UseQueryResult<Blob> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: layoutKeys.drawing(attachmentId),
    enabled: attachmentId !== null,
    staleTime: Infinity,
    queryFn: ({ signal }) => {
      if (attachmentId === null) throw new Error('도면이 없으면 그림을 받지 않습니다.');

      return runRequest(() =>
        client.GET('/app/attachments/{attachmentId}/content', {
          params: { path: { attachmentId } },
          parseAs: 'blob',
          signal,
        }),
      );
    },
  });
};

export interface DrawingUploadInput {
  file: File;
}

const toUploadBody = (warehouseId: number, file: File): AttachmentUpload => {
  const form = new FormData();

  form.append('targetTypeCode', 'WAREHOUSE');
  form.append('targetId', String(warehouseId));
  form.append('file', file);

  return form as unknown as AttachmentUpload;
};

export const useDrawingUpload = (
  warehouseId: number | null,
  onUploaded: (attachment: Attachment) => void,
): MasterWriteResult<DrawingUploadInput> => {
  const { client } = useApiClient();

  return useMasterWrite<DrawingUploadInput, Attachment>({
    request: ({ file }, headers) =>
      client.POST('/app/attachments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toUploadBody(warehouseId ?? 0, file),
      }),
    etagPath: null,
    invalidateKeys: [],
    knownFields: ['file'],
    onSuccess: onUploaded,
  });
};

export const useLayoutReplace = (
  warehouseId: number | null,
  onSuccess: () => void,
): MasterWriteResult<WarehouseLayoutReplace> => {
  const { client } = useApiClient();

  return useMasterWrite<WarehouseLayoutReplace, WarehouseLayout>({
    request: (body, headers) =>
      client.PUT('/mdm/warehouses/{warehouseId}/layout', {
        params: {
          path: { warehouseId: warehouseId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: warehouseId === null ? null : layoutPath(warehouseId),
    invalidateKeys: [layoutKeys.layout(warehouseId)],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

const STOCK_PAGE_SIZE = 200;

export const useLocationStock = (
  warehouseId: number | null,
): UseQueryResult<AllPagesResult<StockBalance>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: layoutKeys.stock(warehouseId),
    enabled: warehouseId !== null,
    queryFn: ({ signal }) => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      return fetchAllPages(
        (page, size) =>
          runRequest(() =>
            client.GET('/inventory/balances', {
              params: { query: { warehouseId, groupBy: 'LOCATION', page, size } },
              signal,
            }),
          ),
        { size: STOCK_PAGE_SIZE },
      );
    },
  });
};

export const useQualityStatusNames = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: layoutKeys.qualityStatuses,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: 'LOT_STATUS', includeInactive: true, size: 100 } },
          signal,
        }),
      ),
  });
  const names = new Map(
    (query.data?.items ?? []).map((value) => [value.code, codeValueName('LOT_STATUS', value)]),
  );

  return (code) => names.get(code) ?? code;
};
