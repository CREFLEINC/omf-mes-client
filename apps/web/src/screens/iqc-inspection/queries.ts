import type {
  ApiClient,
  components,
  FourMChangeForward,
  InspectionResultConfirmForward,
  InspectionResultCreateForward,
  InspectionResultUpdateForward,
} from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { INSPECTION_HUB_COUNTS_KEY } from '../../patterns/inspection-hub-counts';
import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult, type WriteHeaders } from '../../patterns/master';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import type { CodeValueResponse } from './code-options';
import type { QueueListQuery } from './filters';
import type { PlanVersionRule } from './judgment-change';
import type { InspectionItemSpecResponse, InspectionMeasurementResponse } from './measurement-rows';
import {
  toInspectionQueueResult,
  toInspectionRequestDetail,
  toInspectionResultRound,
  type InspectionQueueResult,
  type InspectionRequestDetail,
  type InspectionResultRound,
} from './types';

type InspectionDefectInput = components['schemas']['InspectionDefectInput'];
type InspectionMeasurementInput = components['schemas']['InspectionMeasurementInput'];

type Client = ApiClient['client'];

const ROUNDS_PAGE_SIZE = 100;

const MEASUREMENTS_PAGE_SIZE = 500;

const CODE_VALUES_PAGE_SIZE = 200;

const ALL_KEY = ['iqc-inspection'] as const;

export const iqcInspectionKeys = {
  all: ALL_KEY,
  queue: (query: QueueListQuery) => [...ALL_KEY, 'queue', query] as const,
  detail: (inspectionRequestId: number) => [...ALL_KEY, 'detail', inspectionRequestId] as const,
  codeValues: (codeGroupCode: string) => [...ALL_KEY, 'code-values', codeGroupCode] as const,
  itemSpecs: (inspectionPlanVersionId: number) =>
    [...ALL_KEY, 'item-specs', inspectionPlanVersionId] as const,
  sampling: (inspectionPlanVersionId: number) =>
    [...ALL_KEY, 'sampling', inspectionPlanVersionId] as const,
  measurements: (inspectionResultId: number) =>
    [...ALL_KEY, 'measurements', inspectionResultId] as const,
  defectCodes: [...ALL_KEY, 'defect-codes'] as const,
  rounds: (inspectionRequestId: number) => [...ALL_KEY, 'rounds', inspectionRequestId] as const,
  round: (inspectionResultId: number) => [...ALL_KEY, 'round', inspectionResultId] as const,
};

export const roundPath = (inspectionResultId: number): string =>
  `/quality/inspection-results/${inspectionResultId}`;

const fetchQueue = (client: Client, query: QueueListQuery): Promise<InspectionQueueResult> =>
  runRequest(() => client.GET('/quality/inspection-requests', { params: { query } })).then(
    toInspectionQueueResult,
  );

export const useInspectionQueue = (
  query: QueueListQuery,
): UseQueryResult<InspectionQueueResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.queue(query),
    queryFn: () => fetchQueue(client, query),
  });
};

const fetchDetail = (
  client: Client,
  inspectionRequestId: number,
): Promise<InspectionRequestDetail> =>
  runRequest(() =>
    client.GET('/quality/inspection-requests/{inspectionRequestId}', {
      params: { path: { inspectionRequestId } },
    }),
  ).then(toInspectionRequestDetail);

const fetchRounds = (
  client: Client,
  inspectionRequestId: number,
): Promise<InspectionResultRound[]> =>
  runRequest(() =>
    client.GET('/quality/inspection-results', {
      params: { query: { inspectionRequestId, page: 1, size: ROUNDS_PAGE_SIZE } },
    }),
  ).then((response) => response.items.map(toInspectionResultRound));

export const useInspectionRequestDetail = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequestDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.detail(inspectionRequestId ?? 0),
    queryFn: () => fetchDetail(client, inspectionRequestId as number),
    enabled: inspectionRequestId !== null,
    staleTime: 0,
  });
};

export const useInspectionRounds = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionResultRound[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.rounds(inspectionRequestId ?? 0),
    queryFn: () => fetchRounds(client, inspectionRequestId as number),
    enabled: inspectionRequestId !== null,
  });
};

const fetchRound = (client: Client, inspectionResultId: number): Promise<InspectionResultRound> =>
  runRequest(() =>
    client.GET('/quality/inspection-results/{inspectionResultId}', {
      params: { path: { inspectionResultId } },
    }),
  ).then(toInspectionResultRound);

export const useInspectionRoundLock = (
  inspectionResultId: number | null,
): UseQueryResult<InspectionResultRound> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.round(inspectionResultId ?? 0),
    queryFn: () => fetchRound(client, inspectionResultId as number),
    enabled: inspectionResultId !== null,
  });
};

type InspectionResultResponse = components['schemas']['InspectionResult'];

export interface SaveDraftVariables {
  inspectionRequestId: number;
  inspectedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  heldQty: number;
  uomId: number;
  overallJudgmentCode: string;
  remarks: string;
  inspectedAt: string;
  previousResultId: number | null;
  defects: InspectionDefectInput[] | undefined;
  fourMChange: FourMChangeForward | null | undefined;
  measurements: InspectionMeasurementInput[] | undefined;
}

const DRAFT_STATUS = 'DRAFT';

export const useSaveDraft = (
  inspectionRequestId: number | null,
  editingResultId: number | null,
  onSaved: () => void,
): MasterWriteResult<SaveDraftVariables> => {
  const { client } = useApiClient();

  return useMasterWrite<SaveDraftVariables, InspectionResultResponse>({
    request: (
      variables,
      headers: WriteHeaders,
    ): Promise<ApiCallResult<InspectionResultResponse>> =>
      editingResultId === null
        ? client.POST('/quality/inspection-results', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toCreateBody(variables),
          })
        : client.PUT('/quality/inspection-results/{inspectionResultId}', {
            params: {
              path: { inspectionResultId: editingResultId },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toUpdateBody(variables),
          }),
    etagPath: editingResultId === null ? null : roundPath(editingResultId),
    invalidateKeys:
      editingResultId === null
        ? [iqcInspectionKeys.rounds(inspectionRequestId ?? 0), ALL_KEY, INSPECTION_HUB_COUNTS_KEY]
        : [
            iqcInspectionKeys.rounds(inspectionRequestId ?? 0),
            iqcInspectionKeys.round(editingResultId),
            ALL_KEY,
            INSPECTION_HUB_COUNTS_KEY,
          ],
    knownFields: SAVE_FIELDS,
    onSuccess: onSaved,
  });
};

export const SAVE_FIELDS = ['acceptedQty', 'rejectedQty', 'heldQty'] as const;

const judgmentOf = (code: string): { overallJudgmentCode?: string } =>
  code === '' ? {} : { overallJudgmentCode: code };

const previousOf = (previousResultId: number | null): { previousResultId?: number } =>
  previousResultId === null ? {} : { previousResultId };

const fourMOf = (
  value: FourMChangeForward | null | undefined,
): { fourMChange?: FourMChangeForward | null } =>
  value === undefined ? {} : { fourMChange: value };

const toCreateBody = (v: SaveDraftVariables): InspectionResultCreateForward => ({
  inspectionRequestId: v.inspectionRequestId,
  inspectedQty: v.inspectedQty,
  acceptedQty: v.acceptedQty,
  rejectedQty: v.rejectedQty,
  heldQty: v.heldQty,
  uomId: v.uomId,
  inspectedAt: v.inspectedAt,
  statusCode: DRAFT_STATUS,
  ...(v.remarks === '' ? {} : { remarks: v.remarks }),
  ...judgmentOf(v.overallJudgmentCode),
  ...previousOf(v.previousResultId),
  ...(v.defects === undefined || v.defects.length === 0 ? {} : { defects: v.defects }),
  ...fourMOf(v.fourMChange),
  ...(v.measurements === undefined || v.measurements.length === 0
    ? {}
    : { measurements: v.measurements }),
});

const toUpdateBody = (v: SaveDraftVariables): InspectionResultUpdateForward => ({
  acceptedQty: v.acceptedQty,
  rejectedQty: v.rejectedQty,
  heldQty: v.heldQty,
  inspectedAt: v.inspectedAt,
  remarks: v.remarks,
  ...judgmentOf(v.overallJudgmentCode),
  ...(v.defects === undefined ? {} : { defects: v.defects }),
  ...fourMOf(v.fourMChange),
  ...(v.measurements === undefined ? {} : { measurements: v.measurements }),
});

const fetchItemSpecs = (
  client: Client,
  inspectionPlanVersionId: number,
): Promise<InspectionItemSpecResponse[]> =>
  runRequest(() =>
    client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
      params: { path: { inspectionPlanVersionId } },
    }),
  ).then((response) => response.items);

export const useSamplingRule = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<PlanVersionRule> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.sampling(inspectionPlanVersionId ?? 0),
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: inspectionPlanVersionId as number } },
        }),
      ).then(({ inspectionPlanVersion }) => ({
        samplingMethodCode: inspectionPlanVersion.samplingMethodCode,
        samplingRatio: inspectionPlanVersion.samplingRatio ?? null,
        samplingQty: inspectionPlanVersion.samplingQty ?? null,
        acceptanceNumber: inspectionPlanVersion.acceptanceNumber ?? null,
        inspectionPlanId: inspectionPlanVersion.inspectionPlanId,
        planVersion: inspectionPlanVersion.planVersion,
      })),
    enabled: inspectionPlanVersionId !== null,
  });
};

export const useInspectionItemSpecs = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<InspectionItemSpecResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.itemSpecs(inspectionPlanVersionId ?? 0),
    queryFn: () => fetchItemSpecs(client, inspectionPlanVersionId as number),
    enabled: inspectionPlanVersionId !== null,
  });
};

const fetchMeasurements = (
  client: Client,
  inspectionResultId: number,
): Promise<InspectionMeasurementResponse[]> =>
  runRequest(() =>
    client.GET('/quality/inspection-results/{inspectionResultId}/measurements', {
      params: { path: { inspectionResultId }, query: { page: 1, size: MEASUREMENTS_PAGE_SIZE } },
    }),
  ).then((response) => response.items);

export const useMeasurements = (
  inspectionResultId: number | null,
): UseQueryResult<InspectionMeasurementResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.measurements(inspectionResultId ?? 0),
    queryFn: () => fetchMeasurements(client, inspectionResultId as number),
    enabled: inspectionResultId !== null,
  });
};

const fetchCodeValues = (client: Client, codeGroupCode: string): Promise<CodeValueResponse[]> =>
  runRequest(() =>
    client.GET('/mdm/code-values', {
      params: { query: { codeGroupCode, page: 1, size: CODE_VALUES_PAGE_SIZE } },
    }),
  ).then((response) => response.items);

export const useCodeValues = (codeGroupCode: string): UseQueryResult<CodeValueResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.codeValues(codeGroupCode),
    queryFn: () => fetchCodeValues(client, codeGroupCode),
  });
};

export interface ConfirmVariables {
  overallJudgmentCode: string;
  remarks?: string;
  defects?: InspectionDefectInput[];
  judgmentChangeReason?: string;
  fourMChange?: FourMChangeForward | null;
}

export const useConfirmResult = (
  inspectionRequestId: number | null,
  inspectionResultId: number | null,
  onConfirmed: () => void,
): MasterWriteResult<ConfirmVariables> => {
  const { client } = useApiClient();

  return useMasterWrite<ConfirmVariables, InspectionResultResponse>({
    request: (variables, headers: WriteHeaders): Promise<ApiCallResult<InspectionResultResponse>> =>
      client.POST('/quality/inspection-results/{inspectionResultId}:confirm', {
        params: {
          path: { inspectionResultId: inspectionResultId as number },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: {
          overallJudgmentCode: variables.overallJudgmentCode,
          ...(variables.remarks === undefined ? {} : { remarks: variables.remarks }),
          ...(variables.defects === undefined ? {} : { defects: variables.defects }),
          ...(variables.judgmentChangeReason === undefined
            ? {}
            : { judgmentChangeReason: variables.judgmentChangeReason }),
          ...fourMOf(variables.fourMChange),
        } satisfies InspectionResultConfirmForward,
      }),
    etagPath: inspectionResultId === null ? null : roundPath(inspectionResultId),
    invalidateKeys: [
      iqcInspectionKeys.rounds(inspectionRequestId ?? 0),
      ALL_KEY,
      INSPECTION_HUB_COUNTS_KEY,
    ],
    knownFields: CONFIRM_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: onConfirmed,
  });
};

export const CONFIRM_FIELDS = ['overallJudgmentCode'] as const;

const DEFECT_CODE_PAGE_SIZE = 500;

export const useDefectCodes = (enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: iqcInspectionKeys.defectCodes,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/defect-codes', {
          params: { query: { page: 1, size: DEFECT_CODE_PAGE_SIZE } },
        }),
      ).then((response) => response.items),
    enabled,
  });
};

export const useDraftRejectionRecords = (inspectionResultId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...ALL_KEY, 'draft-rejection', inspectionResultId ?? 0] as const,
    enabled: inspectionResultId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/defect-records', {
          params: {
            query: { inspectionResultId: inspectionResultId as number, page: 1, size: 20 },
          },
        }),
      ).then((response) => response.items),
  });
};

export interface RejectedLotFollowUp {
  isDefective: boolean;
  nonconformanceId: number | null;
  isInspectionPending: boolean;
}

export const useRejectedLotFollowUp = (lotId: number | null, enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...ALL_KEY, 'follow-up', lotId ?? 0] as const,
    enabled: enabled && lotId !== null,
    staleTime: 0,
    queryFn: async (): Promise<RejectedLotFollowUp> => {
      const id = lotId as number;
      const lot = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId: id } } }),
      );
      if (lot.lot.statusCode !== DEFECTIVE_LOT_STATUS)
        return {
          isDefective: false,
          nonconformanceId: null,
          isInspectionPending: lot.lot.statusCode === INSPECTION_PENDING_LOT_STATUS,
        };
      const open = await runRequest(() =>
        client.GET('/quality/nonconformances', {
          params: {
            query: {
              lotId: id,
              statusCode: PENDING_DECISION,
              openedFrom: OPENED_FROM_ANY,
              openedTo: new Date(Date.now() + 86_400_000).toISOString(),
              page: 1,
              size: 1,
            },
          },
        }),
      );
      return {
        isDefective: true,
        nonconformanceId: open.items[0]?.nonconformanceId ?? null,
        isInspectionPending: false,
      };
    },
  });
};

const DEFECTIVE_LOT_STATUS = 'DEFECTIVE';
const INSPECTION_PENDING_LOT_STATUS = 'INSPECTION_PENDING';
const PENDING_DECISION = 'PENDING_DECISION';
const OPENED_FROM_ANY = '2000-01-01T00:00:00.000Z';
