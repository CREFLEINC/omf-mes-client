import {
  createIdempotencyKey,
  getLot,
  isUnauthenticated,
  type ApiClient,
  type components,
} from '@omf-mes/api-client';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { popWorkOrderKeys } from '../../patterns/pop-process-gate';
import { popWorkStepKeys } from '../../patterns/pop-production-tabs';
import { isWorkOrderLockedItem } from '../../patterns/pop-work-order-cancel-watch';
import { runRequest, toApiError } from '../../patterns/request';
import { isOutcomeUnknown } from '../pop-scan-issue/model';
import { toOffsetDateTime } from './post-request';
import type { InputCheckVerdict, StockLeft } from './scan';
import { toReceiptLineView, toReceiptView, type ReceiptLineView, type ReceiptView } from './types';

type Client = ApiClient['client'];

export const materialInputScanKeys = {
  all: ['material-input-scan'] as const,
  receipts: (workOrderId: number) => ['material-input-scan', 'receipts', workOrderId] as const,
  receiptDetail: (shopfloorReceiptId: number) =>
    ['material-input-scan', 'receipt-detail', shopfloorReceiptId] as const,
  consumptions: (workOrderId: number) =>
    ['material-input-scan', 'consumptions', workOrderId] as const,
  issuedLots: (workOrderId: number) => ['material-input-scan', 'issued-lots', workOrderId] as const,
  lot: (lotId: number) => ['material-input-scan', 'lot', lotId] as const,
  wipCandidates: (workOrderId: number, sort: WipCandidateSort, producedOn: string | null) =>
    ['material-input-scan', 'wip-candidates', workOrderId, sort, producedOn] as const,
};

const fetchReceipts = async (
  client: Client,
  workOrderId: number,
  signal?: AbortSignal,
): Promise<ReceiptView[]> => {
  const data = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/logistics/shopfloor-receipts', {
        params: { query: { workOrderId, page, size } },
        signal,
      }),
    ),
  );

  return data.items.map(toReceiptView);
};

const fetchReceiptLines = async (
  client: Client,
  shopfloorReceiptId: number,
  signal?: AbortSignal,
): Promise<ReceiptLineView[]> => {
  const data = await runRequest(() =>
    client.GET('/logistics/shopfloor-receipts/{shopfloorReceiptId}', {
      params: { path: { shopfloorReceiptId } },
      signal,
    }),
  );

  return data.lines.map((line) => toReceiptLineView(line, data.shopfloorReceipt.receivedAt));
};

export interface ReceiptLinesResult {
  lines: ReceiptLineView[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export const useReceiptLines = (workOrderId: number | null): ReceiptLinesResult => {
  const { client } = useApiClient();

  const receipts = useQuery({
    queryKey: materialInputScanKeys.receipts(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('작업지시 없이는 수령 내역을 조회하지 않습니다.');
      }

      return fetchReceipts(client, workOrderId, signal);
    },
  });

  const receiptIds = receipts.data?.map((receipt) => receipt.shopfloorReceiptId) ?? [];

  const details = useQueries({
    queries: receiptIds.map((shopfloorReceiptId) => ({
      queryKey: materialInputScanKeys.receiptDetail(shopfloorReceiptId),
      queryFn: ({ signal }) => fetchReceiptLines(client, shopfloorReceiptId, signal),
    })),
  });

  const detailError = details.find((detail) => detail.isError);

  return {
    lines: details.flatMap((detail) => detail.data ?? []),
    isPending:
      (workOrderId !== null && receipts.isPending) || details.some((detail) => detail.isPending),
    isError: receipts.isError || detailError !== undefined,
    error: receipts.isError ? receipts.error : detailError?.error,
    refetch: () => {
      void receipts.refetch();
      details.forEach((detail) => {
        void detail.refetch();
      });
    },
  };
};

export interface RecordedLot {
  qty: number;
  uomId: number;
  hasMixedUom: boolean;
  consumptionIds: readonly number[];
  items: readonly RecordedItem[];
}

export interface RecordedItem {
  materialConsumptionId: number;
  qty: number;
  uomId: number;
  occurredAt: string;
  isServerMade: boolean;
}

const SERVER_MADE_CONSUMPTION_TYPES: readonly string[] = ['IN_PROCESS_AUTO', 'BACKFLUSH'];

export interface RecordedConsumptions {
  byLot: ReadonlyMap<number, RecordedLot>;
  isPending: boolean;
  isError: boolean;
}

const EMPTY_RECORDED: ReadonlyMap<number, RecordedLot> = new Map();

export const useRecordedConsumptions = (workOrderId: number | null): RecordedConsumptions => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: materialInputScanKeys.consumptions(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('작업지시 없이는 투입 기록을 조회하지 않습니다.');

      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/material-consumptions', {
            params: { query: { workOrderId, page, size } },
            signal,
          }),
        ),
      );

      const byLot = new Map<number, RecordedLot>();
      for (const item of data.items) {
        const prev = byLot.get(item.lotId);
        byLot.set(item.lotId, {
          qty: (prev?.qty ?? 0) + item.inputQty,
          uomId: item.uomId,
          hasMixedUom: prev !== undefined && (prev.hasMixedUom || prev.uomId !== item.uomId),
          consumptionIds: [...(prev?.consumptionIds ?? []), item.materialConsumptionId],
          items: [
            ...(prev?.items ?? []),
            {
              materialConsumptionId: item.materialConsumptionId,
              qty: item.inputQty,
              uomId: item.uomId,
              occurredAt: item.occurredAt,
              isServerMade: SERVER_MADE_CONSUMPTION_TYPES.includes(item.consumptionTypeCode),
            },
          ],
        });
      }

      return byLot;
    },
  });

  return {
    byLot: query.data ?? EMPTY_RECORDED,
    isPending: workOrderId !== null && query.isPending,
    isError: query.isError,
  };
};

export type IssuedLotRow = components['schemas']['IssuedLotRow'];

export interface RecordedLotLabel {
  lotId: number;
  lotNo: string;
  itemId: number;
}

export const useRecordedLotLabels = (lotIds: readonly number[]): RecordedLotLabel[] => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: materialInputScanKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: async (): Promise<RecordedLotLabel> => {
        const data = await runRequest(() => getLot(client, lotId));
        return { lotId, lotNo: data.lot.lotNo, itemId: data.lot.itemId };
      },
    })),
    combine: (results) =>
      results.flatMap((result) => (result.data === undefined ? [] : [result.data])),
  });
};

export type PendingIssueRow = components['schemas']['PendingIssueRow'];
export type ItemRequirement = components['schemas']['WorkOrderItemRequirement'];

export type InboundGroupRow = components['schemas']['InboundGroupRow'];

export interface IssuedLotsView {
  items: IssuedLotRow[];
  pendingIssues: PendingIssueRow[];
  requirements: ItemRequirement[];
  inboundGroups: InboundGroupRow[] | null;
}

const useIssuedLotsView = <T>(
  workOrderId: number | null,
  enabled: boolean,
  select: (view: IssuedLotsView) => T,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputScanKeys.issuedLots(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    select,
    queryFn: async ({ signal }): Promise<IssuedLotsView> => {
      if (workOrderId === null) throw new Error('작업지시 없이는 출고 LOT 을 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
      return {
        items: data.items,
        pendingIssues: data.pendingIssues ?? [],
        requirements: data.requirements ?? [],
        inboundGroups: data.inboundGroups ?? null,
      };
    },
  });
};

const selectItems = (view: IssuedLotsView): IssuedLotRow[] => view.items;
const selectPendingIssues = (view: IssuedLotsView): PendingIssueRow[] => view.pendingIssues;
const selectRequirements = (view: IssuedLotsView): ItemRequirement[] => view.requirements;
const selectInboundGroups = (view: IssuedLotsView): InboundGroupRow[] | null => view.inboundGroups;

export const useIssuedLots = (workOrderId: number | null, enabled: boolean) =>
  useIssuedLotsView(workOrderId, enabled, selectItems);

export const usePendingIssues = (workOrderId: number | null, enabled: boolean) =>
  useIssuedLotsView(workOrderId, enabled, selectPendingIssues);

export const useItemRequirements = (workOrderId: number | null, enabled: boolean) =>
  useIssuedLotsView(workOrderId, enabled, selectRequirements);

export const useInboundGroups = (workOrderId: number | null, enabled: boolean) =>
  useIssuedLotsView(workOrderId, enabled, selectInboundGroups);

export type WipCandidateListResponse = components['schemas']['WipCandidateListResponse'];
export type WipCandidate = components['schemas']['WipCandidate'];
export type WipCandidateSort = 'desc' | 'asc';

const fetchWipCandidates = (
  client: Client,
  workOrderId: number,
  sort: WipCandidateSort,
  producedOn: string | null,
  signal?: AbortSignal,
): Promise<WipCandidateListResponse> =>
  runRequest(() =>
    client.GET('/production/work-orders/{workOrderId}/wip-candidates', {
      params: {
        path: { workOrderId },
        query: { sort, ...(producedOn === null ? {} : { producedOn }) },
      },
      signal,
    }),
  );

export const useWipCandidates = (
  workOrderId: number | null,
  sort: WipCandidateSort,
  producedOn: string | null,
  enabled: boolean,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputScanKeys.wipCandidates(workOrderId ?? 0, sort, producedOn),
    enabled: enabled && workOrderId !== null,
    staleTime: 0,
    queryFn: async (): Promise<WipCandidateListResponse> => {
      if (workOrderId === null) throw new Error('작업지시 없이는 반제품 후보를 조회하지 않습니다.');

      return fetchWipCandidates(client, workOrderId, sort, producedOn);
    },
  });
};

export const useInProcessLeft = (
  workOrderId: number | null,
): ((lotId: number, signal?: AbortSignal) => Promise<StockLeft | null>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return async (lotId, signal) => {
    if (workOrderId === null) return null;
    const queryKey = materialInputScanKeys.wipCandidates(workOrderId, 'desc', null);
    const stop = (): void => {
      void queryClient.cancelQueries({ queryKey, exact: true });
    };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const data = await queryClient.fetchQuery({
        queryKey,
        staleTime: 0,
        queryFn: ({ signal: querySignal }) =>
          fetchWipCandidates(client, workOrderId, 'desc', null, querySignal),
      });
      const found = data.inProcessItems.find((item) => item.lotId === lotId);

      return found === undefined
        ? null
        : { remainingQty: found.remainingQty, lookedUpAt: new Date().toISOString() };
    } catch {
      return null;
    } finally {
      signal?.removeEventListener('abort', stop);
    }
  };
};

export const useInputCheck = (
  workOrderId: number | null,
): ((lotId: number, signal?: AbortSignal) => Promise<InputCheckVerdict | null>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return async (lotId, signal) => {
    if (workOrderId === null) return null;
    try {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/input-check', {
          params: { path: { workOrderId }, query: { lotId } },
          signal,
        }),
      );
      if (data.accepted) {
        return {
          accepted: true,
          ...(data.remainingQty === undefined ? {} : { remainingQty: data.remainingQty }),
          ...(data.earlierStock === undefined ? {} : { earlierStock: data.earlierStock }),
        };
      }
      if (
        data.code !== undefined &&
        isWorkOrderLockedItem({ field: data.field, code: data.code })
      ) {
        void queryClient.invalidateQueries({ queryKey: popWorkOrderKeys.detail(workOrderId) });
      }
      const reason = data.message?.trim() ?? '';

      return { accepted: false, reason: reason === '' ? null : reason };
    } catch (cause) {
      if (!isUnauthenticated(toApiError(cause))) return null;
      void queryClient.invalidateQueries({ queryKey: popWorkOrderKeys.detail(workOrderId) });

      return { accepted: false, reason: null };
    }
  };
};

type ConsumptionCancelBody = components['schemas']['MaterialConsumptionCancel'];
export type CancelReasonCode = ConsumptionCancelBody['reasonCode'];

export interface CancelConsumptionInput {
  workOrderId: number;
  materialConsumptionId: number;
  reasonCode: CancelReasonCode;
  remarks: string | null;
  workerNo: string;
}

export const useCancelConsumption = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{
    signature: string;
    key: string;
    body: ConsumptionCancelBody;
  } | null>(null);

  return useMutation({
    mutationFn: ({
      materialConsumptionId,
      reasonCode,
      remarks,
      workerNo,
    }: CancelConsumptionInput) => {
      const signature = JSON.stringify([materialConsumptionId, reasonCode, remarks]);
      if (attempt.current?.signature !== signature) {
        attempt.current = {
          signature,
          key: createIdempotencyKey(),
          body: { reasonCode, remarks, occurredAt: toOffsetDateTime(new Date()) },
        };
      }
      const { key, body } = attempt.current;

      return runRequest(() =>
        client.POST('/production/material-consumptions/{materialConsumptionId}:cancel', {
          params: {
            path: { materialConsumptionId },
            header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo },
          },
          body,
        }),
      );
    },
    onError: (error) => {
      if (!isOutcomeUnknown(toApiError(error))) attempt.current = null;
    },
    onSuccess: (_data, input) => {
      attempt.current = null;
      void queryClient.invalidateQueries({
        queryKey: materialInputScanKeys.consumptions(input.workOrderId),
      });
      void queryClient.invalidateQueries({
        queryKey: materialInputScanKeys.issuedLots(input.workOrderId),
      });
      void queryClient.invalidateQueries({
        queryKey: popWorkStepKeys.issuedLots(input.workOrderId),
      });
      void queryClient.invalidateQueries({
        queryKey: popWorkStepKeys.inputs(input.workOrderId),
      });
    },
  });
};
