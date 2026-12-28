import {
  createIdempotencyKey,
  type ApiClient,
  type AttachmentUpload,
  type ManualInspectionRequest,
  type ManualInspectionCreate,
} from '@omf-mes/api-client';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { plantToday } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type Client = ApiClient['client'];

export type ManualInspectionType = ManualInspectionCreate['inspectionTypeCode'];

export const MANUAL_TARGET = 'MANUAL';
export const TRANSFER_ARRIVAL_TARGET = 'TRANSFER_ARRIVAL';
export const PQC_TYPE = 'PQC';
export const IQC_TYPE = 'IQC';
export const OQC_TYPE = 'OQC';

export const isManualTarget = (targetTypeCode: string | null | undefined): boolean =>
  targetTypeCode === MANUAL_TARGET;

const ALL_KEY = ['manual-inspection'] as const;
const LIST_ROOTS = [
  ALL_KEY,
  ['oqc-inspection'],
  ['iqc-inspection'],
  ['pqc-inspection'],
  ['parts-iqc-inspection'],
  ['inspection-history'],
  ['iqc-inbound-lot', 'result'],
] as const;

export const manualInspectionKeys = {
  detail: (inspectionRequestId: number) => [...ALL_KEY, 'detail', inspectionRequestId] as const,
  plan: (inspectionTypeCode: string, itemId: number, processId: number | null) =>
    [...ALL_KEY, 'plan', inspectionTypeCode, itemId, processId ?? 0] as const,
  processes: [...ALL_KEY, 'processes'] as const,
  lines: [...ALL_KEY, 'production-lines'] as const,
};

export const useManualInspection = (
  inspectionRequestId: number | null,
): UseQueryResult<ManualInspectionRequest> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: manualInspectionKeys.detail(inspectionRequestId ?? 0),
    enabled: inspectionRequestId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId: inspectionRequestId ?? 0 } },
          signal,
        }),
      ) as Promise<ManualInspectionRequest>,
  });
};

export interface ManualPlan {
  inspectionPlanVersionId: number;
  planCode: string;
  planVersion: number;
  samplingRatio: number | null;
  samplingQty: number | null;
}

const CONFIRMED = 'CONFIRMED';
const PLAN_PAGE_SIZE = 50;

const isEffective = (from: string, to: string | null | undefined, today: string): boolean =>
  from.slice(0, 10) <= today && (to == null || to.slice(0, 10) >= today);

export const findManualPlan = async (
  client: Client,
  inspectionTypeCode: string,
  itemId: number,
  processId: number | null,
  signal?: AbortSignal,
): Promise<ManualPlan | null> => {
  const plans = await runRequest(() =>
    client.GET('/quality/inspection-plans', {
      params: { query: { inspectionTypeCode, itemId, page: 1, size: PLAN_PAGE_SIZE } },
      signal,
    }),
  );
  const usable = plans.items.filter(
    (candidate) => candidate.isActive && candidate.itemId === itemId,
  );
  const plan =
    inspectionTypeCode === PQC_TYPE
      ? (usable.find((candidate) => candidate.processId === processId) ??
        usable.find((candidate) => candidate.processId == null))
      : usable[0];
  if (plan === undefined) return null;
  const versions = await runRequest(() =>
    client.GET('/quality/inspection-plan-versions', {
      params: { query: { inspectionPlanId: plan.inspectionPlanId } },
      signal,
    }),
  );
  const today = plantToday();
  const version = versions.items.find(
    (candidate) =>
      candidate.statusCode === CONFIRMED &&
      isEffective(candidate.effectiveFrom, candidate.effectiveTo, today),
  );
  if (version === undefined) return null;
  return {
    inspectionPlanVersionId: version.inspectionPlanVersionId,
    planCode: plan.inspectionPlanCode,
    planVersion: version.planVersion,
    samplingRatio: version.samplingRatio ?? null,
    samplingQty: version.samplingQty ?? null,
  };
};

export const useManualPlan = (
  inspectionTypeCode: string,
  itemId: number | null,
  processId: number | null,
): UseQueryResult<ManualPlan | null> => {
  const { client } = useApiClient();
  const ready = itemId !== null && (inspectionTypeCode !== PQC_TYPE || processId !== null);
  return useQuery({
    queryKey: manualInspectionKeys.plan(inspectionTypeCode, itemId ?? 0, processId),
    enabled: ready,
    queryFn: ({ signal }) =>
      findManualPlan(client, inspectionTypeCode, itemId ?? 0, processId, signal),
  });
};

export interface PickOption {
  value: string;
  label: string;
}

export const useProcessOptions = (): UseQueryResult<PickOption[]> => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  return useQuery({
    queryKey: manualInspectionKeys.processes,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', { params: { query: { page, size } }, signal }),
        ),
      );
      return data.items
        .filter((process) => process.isActive)
        .map((process) => ({
          value: String(process.processId),
          label: `${process.processCode} · ${process.processName}`,
          plantId: process.plantId,
        }));
    },
    select: (options) =>
      options
        .filter((option) => inCurrentPlant(option.plantId))
        .map(({ value, label }) => ({ value, label })),
  });
};

export const useProductionLineOptions = (): UseQueryResult<PickOption[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: manualInspectionKeys.lines,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/production-lines', {
            params: { query: { page, size } },
            signal,
          }),
        ),
      );
      return data.items.map((line) => ({
        value: String(line.productionLineId),
        label: `${line.lineCode} · ${line.lineName}`,
      }));
    },
  });
};

export interface FoundLot {
  lotId: number;
  lotNo: string;
  itemId: number;
  qty: number;
  workOrderId: number | null;
}

const WORK_ORDER_SOURCE = 'WORK_ORDER';

export const findLotByNo = async (client: Client, lotNo: string): Promise<FoundLot | null> => {
  const lots = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { lotNo, size: 5 } } }),
  );
  const lot = lots.items.find((candidate) => candidate.lotNo === lotNo);
  if (lot === undefined) return null;
  return {
    lotId: lot.lotId,
    lotNo: lot.lotNo,
    itemId: lot.itemId,
    qty: lot.initialQty,
    workOrderId:
      lot.sourceTypeCode === WORK_ORDER_SOURCE && lot.sourceId != null ? lot.sourceId : null,
  };
};

export type NumberLookup = { id: number } | 'not-found' | 'ambiguous';

export const findWorkOrderByNo = async (client: Client, no: string): Promise<NumberLookup> => {
  const found = await runRequest(() =>
    client.GET('/production/work-orders', { params: { query: { q: no, page: 1, size: 20 } } }),
  );
  const exact = found.items.find((row) => row.workOrderNo.toUpperCase() === no.toUpperCase());
  if (exact !== undefined) return { id: exact.workOrderId };
  const [only, ...rest] = found.items;
  if (only === undefined) return 'not-found';
  return rest.length === 0 ? { id: only.workOrderId } : 'ambiguous';
};

export const createManualInspection = (
  client: Client,
  body: ManualInspectionCreate,
): Promise<ManualInspectionRequest> =>
  runRequest(() =>
    client.POST('/quality/inspection-requests:manual', {
      params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
      body,
    }),
  );

export const updateManualInspection = (
  client: Client,
  inspectionRequestId: number,
  versionNo: number,
  body: ManualInspectionCreate,
): Promise<ManualInspectionRequest> =>
  runRequest(() =>
    client.PUT('/quality/inspection-requests/{inspectionRequestId}/manual', {
      params: {
        path: { inspectionRequestId },
        header: { 'Idempotency-Key': createIdempotencyKey(), 'If-Match': String(versionNo) },
      },
      body,
    }),
  );

export const cancelManualInspection = (
  client: Client,
  inspectionRequestId: number,
  versionNo: number,
  reason: string,
): Promise<ManualInspectionRequest> =>
  runRequest(() =>
    client.POST('/quality/inspection-requests/{inspectionRequestId}:cancel', {
      params: {
        path: { inspectionRequestId },
        header: { 'Idempotency-Key': createIdempotencyKey(), 'If-Match': String(versionNo) },
      },
      body: reason.trim() === '' ? {} : { reason: reason.trim() },
    }),
  );

export const useRefreshInspectionLists = (): (() => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(LIST_ROOTS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
};

export const uploadResultFiles = async (
  client: Client,
  inspectionResultId: number | null,
  files: readonly File[],
): Promise<boolean> => {
  if (files.length === 0) return true;
  if (inspectionResultId === null) return false;
  for (const file of files) {
    const form = new FormData();
    form.append('targetTypeCode', 'INSPECTION_RESULT');
    form.append('targetId', String(inspectionResultId));
    form.append('file', file);
    try {
      const result = await client.POST('/app/attachments', {
        params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
        body: form as unknown as AttachmentUpload,
      });
      if (result.error !== undefined) return false;
    } catch {
      return false;
    }
  }
  return true;
};
