import {
  createIdempotencyKey,
  type ApiClient,
  type components,
  type InspectionResultCreateForward,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useRef } from 'react';

import { CONFIRMED_STATUS } from './inspection-status';
import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult, type WriteHeaders } from '../../patterns/master';
import { runRequest, toApiError, type ApiCallResult } from '../../patterns/request';
import type { CodeValueResponse } from './code-options';
import type { QueueListQuery } from './filters';
import {
  toInspectionQueueResult,
  toInspectionRequestDetail,
  toInspectionResultRound,
  type InspectionQueueResult,
  type InspectionRequestDetail,
  type InspectionResultRound,
} from './types';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { SharedMasterReader } from '../../patterns/shared-master-list';

type InspectionSerialJudgmentInput = components['schemas']['InspectionSerialJudgmentInput'];
type InspectionMeasurementInput = components['schemas']['InspectionMeasurementInput'];
type OqcSerialRecord = components['schemas']['OqcSerialRecord'];
type OqcSerialScan = components['schemas']['OqcSerialScan'];
type OqcLotScan = components['schemas']['OqcLotScan'];

type Client = ApiClient['client'];

const t = messages.oqcInspection;

const ROUNDS_PAGE_SIZE = 100;

const CONFLICT = 409;

const ALL_KEY = ['oqc-inspection'] as const;

export const oqcInspectionKeys = {
  all: ALL_KEY,
  queues: () => [...ALL_KEY, 'queue'] as const,
  queue: (query: QueueListQuery) => [...ALL_KEY, 'queue', query] as const,
  detail: (inspectionRequestId: number) => [...ALL_KEY, 'detail', inspectionRequestId] as const,
  rounds: (inspectionRequestId: number) => [...ALL_KEY, 'rounds', inspectionRequestId] as const,
  codeValues: (codeGroupCode: string) => [...ALL_KEY, 'code-values', codeGroupCode] as const,
  acceptance: (inspectionPlanVersionId: number) =>
    [...ALL_KEY, 'acceptance', inspectionPlanVersionId] as const,
  serialRecords: (inspectionRequestId: number) =>
    [...ALL_KEY, 'serial-records', inspectionRequestId] as const,
  nonconformances: (inspectionRequestId: number) =>
    [...ALL_KEY, 'nonconformances', inspectionRequestId] as const,
  pickedLots: (shipmentRequestId: number, itemId: number) =>
    [...ALL_KEY, 'picked-lots', shipmentRequestId, itemId] as const,
};

const fetchQueue = (
  client: Client,
  query: QueueListQuery,
  signal?: AbortSignal,
): Promise<InspectionQueueResult> =>
  runRequest(() => client.GET('/quality/inspection-requests', { params: { query }, signal })).then(
    toInspectionQueueResult,
  );

export const useInspectionQueue = (
  query: QueueListQuery,
): UseQueryResult<InspectionQueueResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.queue(query),
    queryFn: ({ signal }) => fetchQueue(client, query, signal),
  });
};

const fetchDetail = (
  client: Client,
  inspectionRequestId: number,
  signal?: AbortSignal,
): Promise<InspectionRequestDetail> =>
  runRequest(() =>
    client.GET('/quality/inspection-requests/{inspectionRequestId}', {
      params: { path: { inspectionRequestId } },
      signal,
    }),
  ).then(toInspectionRequestDetail);

export const useInspectionRequestDetail = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequestDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.detail(inspectionRequestId ?? 0),
    queryFn: ({ signal }) => fetchDetail(client, inspectionRequestId as number, signal),
    enabled: inspectionRequestId !== null,
    staleTime: 0,
  });
};

const fetchRounds = (
  client: Client,
  inspectionRequestId: number,
  signal?: AbortSignal,
): Promise<InspectionResultRound[]> =>
  runRequest(() =>
    client.GET('/quality/inspection-results', {
      params: { query: { inspectionRequestId, page: 1, size: ROUNDS_PAGE_SIZE } },
      signal,
    }),
  ).then((response) => response.items.map(toInspectionResultRound));

export const useInspectionRounds = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionResultRound[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.rounds(inspectionRequestId ?? 0),
    queryFn: ({ signal }) => fetchRounds(client, inspectionRequestId as number, signal),
    enabled: inspectionRequestId !== null,
  });
};

const fetchCodeValues = (
  reader: SharedMasterReader,
  client: Client,
  codeGroupCode: string,
): Promise<CodeValueResponse[]> =>
  fetchCodeValueList(reader, client, { codeGroupCode }).then((response) => response.items);

export const useCodeValues = (codeGroupCode: string): UseQueryResult<CodeValueResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.codeValues(codeGroupCode),
    queryFn: (context) => fetchCodeValues(context, client, codeGroupCode),
  });
};

type InspectionResultCreate = InspectionResultCreateForward;
type InspectionResultResponse = components['schemas']['InspectionResult'];

export interface SaveResultVariables {
  inspectionRequestId: number;
  inspectedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  heldQty: number;
  uomId: number;
  overallJudgmentCode: string;
  inspectedAt: string;
  previousResultId: number | null;
  judgmentChangeReason?: string;
  serials?: InspectionSerialJudgmentInput[];
  remarks?: string;
  statusCode?: 'DRAFT' | 'CONFIRMED';
  measurements?: InspectionMeasurementInput[];
  draftRound?: { inspectionResultId: number; versionNo: number } | null;
}

const judgmentOf = (code: string): { overallJudgmentCode?: string } =>
  code === '' ? {} : { overallJudgmentCode: code };

const previousOf = (previousResultId: number | null): { previousResultId?: number } =>
  previousResultId === null ? {} : { previousResultId };

export const toResultCreateBody = (v: SaveResultVariables): InspectionResultCreate => ({
  inspectionRequestId: v.inspectionRequestId,
  inspectedQty: v.inspectedQty,
  acceptedQty: v.acceptedQty,
  rejectedQty: v.rejectedQty,
  heldQty: v.heldQty,
  uomId: v.uomId,
  inspectedAt: v.inspectedAt,
  statusCode: v.statusCode ?? CONFIRMED_STATUS,
  ...judgmentOf(v.overallJudgmentCode),
  ...previousOf(v.previousResultId),
  ...(v.judgmentChangeReason === undefined ? {} : { judgmentChangeReason: v.judgmentChangeReason }),
  ...(v.serials === undefined || v.serials.length === 0 ? {} : { serials: v.serials }),
  ...(v.remarks === undefined || v.remarks === '' ? {} : { remarks: v.remarks }),
  ...(v.measurements === undefined || v.measurements.length === 0
    ? {}
    : { measurements: v.measurements }),
});

export const SAVE_FIELDS = [
  'acceptedQty',
  'rejectedQty',
  'heldQty',
  'overallJudgmentCode',
  'uomId',
  'serials',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const useSaveInspectionResult = (
  inspectionRequestId: number | null,
  onSaved: () => void,
  workerNo?: string,
): MasterWriteResult<SaveResultVariables> => {
  const { client } = useApiClient();
  const lastPut = useRef<{ id: number; from: number; to: number } | null>(null);
  const putKeys = useRef(new Map<string, string>());

  const writeDraftRound = async (
    variables: SaveResultVariables,
    draftRound: { inspectionResultId: number; versionNo: number },
    headers: WriteHeaders,
  ): Promise<ApiCallResult<InspectionResultResponse>> => {
    const id = draftRound.inspectionResultId;
    const known = lastPut.current;
    const ifMatch =
      known !== null && known.id === id && known.from === draftRound.versionNo
        ? known.to
        : draftRound.versionNo;
    const body = toResultCreateBody(variables);
    const putKey = putKeys.current.get(headers['Idempotency-Key']) ?? createIdempotencyKey();
    putKeys.current.set(headers['Idempotency-Key'], putKey);
    const put = await client.PUT('/quality/inspection-results/{inspectionResultId}', {
      params: {
        path: { inspectionResultId: id },
        header: { 'Idempotency-Key': putKey, 'If-Match': String(ifMatch) },
      },
      body: {
        inspectedQty: body.inspectedQty,
        acceptedQty: body.acceptedQty,
        rejectedQty: body.rejectedQty,
        heldQty: body.heldQty,
        inspectedAt: body.inspectedAt,
        ...(body.overallJudgmentCode === undefined
          ? {}
          : { overallJudgmentCode: body.overallJudgmentCode }),
        measurements: variables.measurements ?? [],
        remarks: variables.remarks ?? '',
      },
    });
    if (put.error !== undefined) return put;
    const versionNo = put.data.versionNo ?? ifMatch + 1;
    lastPut.current = { id, from: draftRound.versionNo, to: versionNo };
    if (variables.statusCode === 'DRAFT') return put;

    return client.POST('/quality/inspection-results/{inspectionResultId}:confirm', {
      params: {
        path: { inspectionResultId: id },
        header: { 'Idempotency-Key': headers['Idempotency-Key'], 'If-Match': String(versionNo) },
      },
      ...(workerNo === undefined ? {} : { headers: { 'X-Worker-No': workerNo } }),
      body: {
        overallJudgmentCode: variables.overallJudgmentCode,
        ...(variables.remarks === undefined || variables.remarks === ''
          ? {}
          : { remarks: variables.remarks }),
        ...(variables.judgmentChangeReason === undefined
          ? {}
          : { judgmentChangeReason: variables.judgmentChangeReason }),
      },
    });
  };

  return useMasterWrite<SaveResultVariables, InspectionResultResponse>({
    request: async (
      variables,
      headers: WriteHeaders,
    ): Promise<ApiCallResult<InspectionResultResponse>> => {
      const result =
        variables.draftRound !== undefined && variables.draftRound !== null
          ? await writeDraftRound(variables, variables.draftRound, headers)
          : await client.POST('/quality/inspection-results', {
              params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
              ...(workerNo === undefined ? {} : { headers: { 'X-Worker-No': workerNo } }),
              body: toResultCreateBody(variables),
            });

      if (result.response.status !== CONFLICT || !isRecord(result.error)) return result;

      const raw = result.error as Record<string, unknown>;

      if (raw.code === 'DUPLICATE_KEY') {
        return { ...result, error: { ...raw, message: t.save.duplicateRound } };
      }

      if (raw.code === 'INVALID_STATE') {
        return { ...result, error: { ...raw, message: t.save.invalidState } };
      }

      return result;
    },
    etagPath: null,
    invalidateKeys: [
      oqcInspectionKeys.rounds(inspectionRequestId ?? 0),
      oqcInspectionKeys.detail(inspectionRequestId ?? 0),
      oqcInspectionKeys.queues(),
      oqcInspectionKeys.serialRecords(inspectionRequestId ?? 0),
      ['pqc-panel', 'measurements'],
    ],
    knownFields: SAVE_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: onSaved,
  });
};

export const useAcceptanceNumber = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<number | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.acceptance(inspectionPlanVersionId ?? 0),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: inspectionPlanVersionId as number } },
          signal,
        }),
      ).then(({ inspectionPlanVersion }) => inspectionPlanVersion.acceptanceNumber ?? null),
    enabled: inspectionPlanVersionId !== null,
  });
};

export type SerialLookup =
  { kind: 'found'; scan: OqcSerialScan } | { kind: 'notFound' } | { kind: 'failed' };

const NOT_FOUND = 404;

export const useSerialLookup = (): ((
  serialNo: string,
  signal?: AbortSignal,
) => Promise<SerialLookup>) => {
  const { client } = useApiClient();

  return async (serialNo, signal) => {
    try {
      const scan = await runRequest(() =>
        client.GET('/quality/oqc-serials/{serialNo}', { params: { path: { serialNo } }, signal }),
      );
      return { kind: 'found', scan };
    } catch (error) {
      const apiError = toApiError(error);
      return 'status' in apiError && apiError.status === NOT_FOUND
        ? { kind: 'notFound' }
        : { kind: 'failed' };
    }
  };
};

export type LotLookup =
  { kind: 'found'; scan: OqcLotScan } | { kind: 'notFound' } | { kind: 'failed' };

export const useLotLookup = (): ((lotNo: string) => Promise<LotLookup>) => {
  const { client } = useApiClient();

  return async (lotNo) => {
    try {
      const scan = await runRequest(() =>
        client.GET('/quality/oqc-lots/{lotNo}', { params: { path: { lotNo } } }),
      );
      return { kind: 'found', scan };
    } catch (error) {
      const apiError = toApiError(error);
      return 'status' in apiError && apiError.status === NOT_FOUND
        ? { kind: 'notFound' }
        : { kind: 'failed' };
    }
  };
};

export type UnpickedLotLookup =
  { kind: 'pqcPending' } | { kind: 'request'; inspectionRequestId: number } | { kind: 'none' };

const OPENABLE_STATUSES = ['REQUESTED', 'IN_PROGRESS', 'COMPLETED'];

export const useUnpickedLotLookup = (): ((lotNo: string) => Promise<UnpickedLotLookup>) => {
  const { client } = useApiClient();

  return async (lotNo) => {
    const lots = await runRequest(() =>
      client.GET('/trace/lots', { params: { query: { lotNo, size: 5 } } }),
    );
    const lot = lots.items.find((item) => item.lotNo === lotNo);
    if (lot === undefined) return { kind: 'none' };
    const { lotId, sourceId: workOrderId } = lot;
    if (lot.statusCode === 'INSPECTION_PENDING' && lot.sourceTypeCode === 'WORK_ORDER') {
      const pqc = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: {
            query: { inspectionTypeCode: 'PQC', pendingOnly: true, workOrderId, page: 1, size: 1 },
          },
        }),
      );
      if (pqc.items.length > 0) return { kind: 'pqcPending' };
    }
    const oqc = await runRequest(() =>
      client.GET('/quality/inspection-requests', {
        params: { query: { inspectionTypeCode: 'OQC', lotId, page: 1, size: 20 } },
      }),
    );
    const openable = oqc.items.filter(
      (item) => item.targetTypeCode === 'LOT' && OPENABLE_STATUSES.includes(item.statusCode),
    );
    const own = openable.find((item) => item.statusCode !== 'COMPLETED') ?? openable[0];
    return own === undefined
      ? { kind: 'none' }
      : { kind: 'request', inspectionRequestId: own.inspectionRequestId };
  };
};

export const useOqcSerialRecords = (
  inspectionRequestId: number | null,
  enabled: boolean,
): UseQueryResult<OqcSerialRecord[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.serialRecords(inspectionRequestId ?? 0),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}/oqc-serials', {
          params: { path: { inspectionRequestId: inspectionRequestId as number } },
          signal,
        }),
      ).then((response) => response.items),
    enabled: inspectionRequestId !== null && enabled,
  });
};

export const usePickedLotNumbers = (
  shipmentRequestId: number | null,
  itemId: number,
): UseQueryResult<string[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: oqcInspectionKeys.pickedLots(shipmentRequestId ?? 0, itemId),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/shipment-requests/{shipmentRequestId}', {
          params: { path: { shipmentRequestId: shipmentRequestId as number } },
          signal,
        }),
      ).then((request) => [
        ...new Set(
          (request.lines ?? [])
            .filter((line) => line.itemId === itemId)
            .flatMap((line) => line.picks.map((pick) => pick.lotNo ?? String(pick.lotId))),
        ),
      ]),
    enabled: shipmentRequestId !== null,
  });
};
