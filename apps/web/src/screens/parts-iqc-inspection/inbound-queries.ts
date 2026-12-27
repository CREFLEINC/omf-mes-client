import {
  createIdempotencyKey,
  getInboundLot,
  type FourMChangeForward,
  type InboundLotSplitPreview,
  type InboundLotSplitResult,
  type InspectionRequestEventForward,
  type InspectionRequestForward,
} from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { PENDING_COUNTS_KEY } from '../../patterns/pending-counts-key';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export type InboundInspection = InspectionRequestForward;

const ROOT = ['iqc-inbound-lot'] as const;

export const iqcInboundKeys = {
  all: ROOT,
  detail: (inspectionRequestId: number) => [...ROOT, 'detail', inspectionRequestId] as const,
  events: (inspectionRequestId: number) => [...ROOT, 'events', inspectionRequestId] as const,
  fourM: (lotNo: string | null, itemId: number | null) =>
    [...ROOT, 'four-m', lotNo, itemId] as const,
  splitPreview: (inboundLotId: number, lotIds: readonly number[]) =>
    [...ROOT, 'split-preview', inboundLotId, [...lotIds].sort((a, b) => a - b)] as const,
};

export const INBOUND_INVALIDATE: readonly (readonly unknown[])[] = [
  ROOT,
  ['iqc-inspection'],
  ['parts-iqc-inspection'],
  PENDING_COUNTS_KEY,
];

export const fetchInboundInspection = (
  client: Client,
  inspectionRequestId: number,
  signal?: AbortSignal,
): Promise<InboundInspection> =>
  runRequest(() =>
    client.GET('/quality/inspection-requests/{inspectionRequestId}', {
      params: { path: { inspectionRequestId } },
      signal,
    }),
  );

export const useInboundInspection = (
  inspectionRequestId: number | null,
): UseQueryResult<InboundInspection> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInboundKeys.detail(inspectionRequestId ?? 0),
    queryFn: ({ signal }) => fetchInboundInspection(client, inspectionRequestId as number, signal),
    enabled: inspectionRequestId !== null,
    staleTime: 0,
  });
};

export const useInboundFourM = (
  lotNo: string | null,
  itemId: number | null,
): UseQueryResult<FourMChangeForward | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInboundKeys.fourM(lotNo, itemId),
    queryFn: async ({ signal }) => {
      const page = await runRequest(() =>
        client.GET('/trace/lots', {
          params: { query: { lotNo: lotNo as string, itemId: itemId as number, page: 1, size: 1 } },
          signal,
        }),
      );
      return page.items[0]?.fourMChange ?? null;
    },
    enabled: lotNo !== null && itemId !== null,
    staleTime: 0,
  });
};

export interface InboundLotRef {
  inboundLotNo: string;
  lotNoOf: ReadonlyMap<number, string>;
}

export const useInboundLotRefs = (
  inboundLotIds: readonly number[],
): ReadonlyMap<number, InboundLotRef> => {
  const { client } = useApiClient();
  const ids = [...new Set(inboundLotIds)];
  const results = useQueries({
    queries: ids.map((inboundLotId) => ({
      queryKey: [...ROOT, 'inbound-lot-ref', inboundLotId] as const,
      staleTime: 60_000,
      queryFn: () => runRequest(() => getInboundLot(client, inboundLotId)),
    })),
  });
  const refs = new Map<number, InboundLotRef>();
  results.forEach((result, index) => {
    const id = ids[index];
    if (result.data === undefined || id === undefined) return;
    refs.set(id, {
      inboundLotNo: result.data.inboundLotNo,
      lotNoOf: new Map(result.data.lots.map((lot) => [lot.lotId, lot.lotNo])),
    });
  });
  return refs;
};

export const useInspectionEvents = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequestEventForward[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInboundKeys.events(inspectionRequestId ?? 0),
    enabled: inspectionRequestId !== null,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}/history', {
          params: { path: { inspectionRequestId: inspectionRequestId as number } },
          signal,
        }),
      );

      return [...(data.requestEvents ?? [])].sort((a, b) =>
        b.occurredAt.localeCompare(a.occurredAt),
      );
    },
  });
};

export const deleteInspectionResult = (
  client: Client,
  inspectionResultId: number,
  versionNo: number,
): Promise<void> =>
  runRequest(() =>
    client.DELETE('/quality/inspection-results/{inspectionResultId}', {
      params: {
        path: { inspectionResultId },
        header: { 'If-Match': String(versionNo), 'Idempotency-Key': createIdempotencyKey() },
      },
    }),
  ).then(() => undefined);

export const confirmInspection = (
  client: Client,
  inspectionRequestId: number,
  versionNo: number,
): Promise<InboundInspection & { nonconformanceId?: number | null }> =>
  runRequest(() =>
    client.POST('/quality/inspection-requests/{inspectionRequestId}:confirm', {
      params: {
        path: { inspectionRequestId },
        header: { 'Idempotency-Key': createIdempotencyKey() },
      },
      body: { versionNo },
    }),
  );

export const cancelConfirmInspection = (
  client: Client,
  inspectionRequestId: number,
  versionNo: number,
  reason: string | null,
): Promise<InboundInspection> =>
  runRequest(() =>
    client.POST('/quality/inspection-requests/{inspectionRequestId}:cancel-confirm', {
      params: {
        path: { inspectionRequestId },
        header: { 'Idempotency-Key': createIdempotencyKey() },
      },
      body: {
        versionNo,
        ...(reason === null || reason.trim() === '' ? {} : { reason: reason.trim() }),
      },
    }),
  );

export const useSplitPreview = (
  inboundLotId: number | null,
  lotIds: readonly number[],
): UseQueryResult<InboundLotSplitPreview> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInboundKeys.splitPreview(inboundLotId ?? 0, lotIds),
    enabled: inboundLotId !== null && lotIds.length > 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/inbound-lots/{inboundLotId}/split-preview', {
          params: {
            path: { inboundLotId: inboundLotId as number },
            query: { lotIds: [...lotIds] },
          },
          signal,
        }),
      ),
  });
};

export const splitLots = (
  client: Client,
  inboundLotId: number,
  body: { lotIds: number[]; versionNo: number; reason: string | null },
): Promise<InboundLotSplitResult> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:split-lots', {
      params: { path: { inboundLotId }, header: { 'Idempotency-Key': createIdempotencyKey() } },
      body: {
        lotIds: body.lotIds,
        versionNo: body.versionNo,
        ...(body.reason === null || body.reason.trim() === ''
          ? {}
          : { reason: body.reason.trim() }),
      },
    }),
  );

export const useInboundRefresh = () => {
  const queryClient = useQueryClient();

  return async (): Promise<void> => {
    await Promise.all(
      INBOUND_INVALIDATE.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  };
};
