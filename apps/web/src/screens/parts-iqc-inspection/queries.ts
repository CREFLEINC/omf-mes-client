import {
  createIdempotencyKey,
  type components,
  type FourMChangeForward,
} from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import type { QueueListQuery } from '../iqc-inspection/filters';
import { toInspectionQueueResult, type InspectionQueueResult } from '../iqc-inspection/types';

type InspectionResult = components['schemas']['InspectionResult'];
type MeasurementInput = components['schemas']['InspectionMeasurementInput'];
type DefectInput = components['schemas']['InspectionDefectInput'];

const ALL_KEY = ['parts-iqc-inspection'] as const;

export const partsIqcKeys = {
  all: ALL_KEY,
  queue: (query: PartsQueueQuery) => [...ALL_KEY, 'queue', query] as const,
  drawings: (versionId: number) => [...ALL_KEY, 'drawings', versionId] as const,
  inbound: (requestId: number) => [...ALL_KEY, 'inbound', requestId] as const,
  plan: (planId: number) => [...ALL_KEY, 'plan', planId] as const,
};

export type PartsQueueQuery = QueueListQuery & { plantId: number };

export const usePartsQueue = (query: PartsQueueQuery) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: partsIqcKeys.queue(query),
    queryFn: ({ signal }): Promise<InspectionQueueResult> =>
      runRequest(() =>
        client.GET('/quality/inspection-requests', { params: { query }, signal }),
      ).then(toInspectionQueueResult),
  });
};

export const usePlanVersion = (versionId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...ALL_KEY, 'version', versionId ?? 0] as const,
    enabled: versionId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: versionId as number } },
          signal,
        }),
      ).then((response) => response.inspectionPlanVersion),
  });
};

export const useInspectionPlan = (planId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: partsIqcKeys.plan(planId ?? 0),
    enabled: planId !== null,
    staleTime: Infinity,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plans/{inspectionPlanId}', {
          params: { path: { inspectionPlanId: planId as number } },
          signal,
        }),
      ).then((response) => response.inspectionPlan),
  });
};

export const useDrawings = (versionId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: partsIqcKeys.drawings(versionId ?? 0),
    enabled: versionId !== null,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<{ attachmentId: number; blob: Blob }[]> => {
      const listed = await runRequest(() =>
        client.GET('/app/attachments', {
          params: {
            query: { targetTypeCode: 'INSPECTION_PLAN_VERSION', targetId: versionId as number },
          },
          signal,
        }),
      );
      const rows = [...listed.items].sort((a, b) => a.attachmentId - b.attachmentId);
      return Promise.all(
        rows.map(async (row) => ({
          attachmentId: row.attachmentId,
          blob: (await runRequest(() =>
            client.GET('/app/attachments/{attachmentId}/content', {
              params: { path: { attachmentId: row.attachmentId } },
              parseAs: 'blob',
              signal,
            }),
          )) as Blob,
        })),
      );
    },
  });
};

export interface InboundInfo {
  receiptNo: string | null;
  receivedAt: string | null;
  supplierLabel: string | null;
}

export const useInboundInfo = (requestId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: partsIqcKeys.inbound(requestId ?? 0),
    enabled: requestId !== null,
    queryFn: async ({ signal }): Promise<InboundInfo> => {
      const history = await runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}/history', {
          params: { path: { inspectionRequestId: requestId as number } },
          signal,
        }),
      );
      const receiptNo = history.source.documentNo ?? null;
      if (receiptNo === null) return { receiptNo, receivedAt: null, supplierLabel: null };
      const receipts = await runRequest(() =>
        client.GET('/logistics/inbound-receipts', {
          params: { query: { q: receiptNo, page: 1, size: 5 } },
          signal,
        }),
      );
      const receipt = receipts.items.find((r) => r.inboundReceiptNo === receiptNo);
      if (receipt === undefined) return { receiptNo, receivedAt: null, supplierLabel: null };
      const partner = await runRequest(() =>
        client.GET('/mdm/partners/{partnerId}', {
          params: { path: { partnerId: receipt.supplierId } },
          signal,
        }),
      ).catch(() => null);
      return {
        receiptNo,
        receivedAt: receipt.receiptDatetime,
        supplierLabel: partner === null ? null : `${partner.partnerCode} · ${partner.partnerName}`,
      };
    },
  });
};

export interface SubmitVariables {
  inspectionRequestId: number;
  draftResultId: number | null;
  draftVersionNo?: number | null;
  previousResultId: number | null;
  uomId: number;
  inspectedAt: string;
  inspectedQty: number;
  rejectedQty: number;
  overallJudgmentCode: string;
  measurements: MeasurementInput[];
  defects: DefectInput[];
  judgmentChangeReason?: string;
  remarks: string;
  fourMChange?: FourMChangeForward | null;
  draftOnly?: boolean;
  matchedLotIds?: number[];
  reinspectionReasonCode?: string;
}

export const useSubmitInspection = (
  onDone: (result: InspectionResult) => void,
  resolveAttachments?: (
    resultId: number,
    measurements: MeasurementInput[],
  ) => Promise<MeasurementInput[]>,
): MasterWriteResult<SubmitVariables> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const saved = useRef<{
    requestId: number;
    resultId: number;
    versionNo: number;
  } | null>(null);

  return useMasterWrite<SubmitVariables, InspectionResult>({
    request: async (v, headers): Promise<ApiCallResult<InspectionResult>> => {
      const good = v.inspectedQty - v.rejectedQty;
      const held = v.overallJudgmentCode === 'HELD';
      const quantities = {
        acceptedQty: held ? 0 : good,
        rejectedQty: v.rejectedQty,
        heldQty: held ? good : 0,
        inspectedAt: v.inspectedAt,
        ...(v.overallJudgmentCode === '' ? {} : { overallJudgmentCode: v.overallJudgmentCode }),
        measurements: v.measurements.map((m) => {
          if ((m.xrf?.attachmentId ?? 0) >= 0) return m;
          const { attachmentId: _pending, ...xrf } = m.xrf!;
          return { ...m, xrf };
        }),
        remarks: v.remarks.trim(),
        ...(v.fourMChange === undefined ? {} : { fourMChange: v.fourMChange }),
        defects: v.defects,
      };
      const prior = saved.current?.requestId === v.inspectionRequestId ? saved.current : null;
      const existing =
        prior ??
        (v.draftResultId === null
          ? null
          : {
              requestId: v.inspectionRequestId,
              resultId: v.draftResultId,
              versionNo:
                v.draftVersionNo ??
                (
                  await runRequest(() =>
                    client.GET('/quality/inspection-results/{inspectionResultId}', {
                      params: { path: { inspectionResultId: v.draftResultId as number } },
                    }),
                  )
                ).versionNo ??
                0,
            });
      let draft =
        existing === null
          ? await client.POST('/quality/inspection-results', {
              params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
              body: {
                inspectionRequestId: v.inspectionRequestId,
                inspectedQty: v.inspectedQty,
                uomId: v.uomId,
                statusCode: 'DRAFT',
                acceptedQty: quantities.acceptedQty,
                rejectedQty: quantities.rejectedQty,
                heldQty: quantities.heldQty,
                inspectedAt: quantities.inspectedAt,
                ...(quantities.overallJudgmentCode === undefined
                  ? {}
                  : { overallJudgmentCode: quantities.overallJudgmentCode }),
                measurements: quantities.measurements,
                ...(quantities.remarks === '' ? {} : { remarks: quantities.remarks }),
                ...(quantities.fourMChange === undefined
                  ? {}
                  : { fourMChange: quantities.fourMChange }),
                ...(v.previousResultId === null ? {} : { previousResultId: v.previousResultId }),
                ...(quantities.defects.length === 0 ? {} : { defects: quantities.defects }),
                ...(v.matchedLotIds === undefined ? {} : { matchedLotIds: v.matchedLotIds }),
                ...(v.reinspectionReasonCode === undefined
                  ? {}
                  : { reinspectionReasonCode: v.reinspectionReasonCode }),
              },
            })
          : await client.PUT('/quality/inspection-results/{inspectionResultId}', {
              params: {
                path: { inspectionResultId: existing.resultId },
                header: {
                  'Idempotency-Key': createIdempotencyKey(),
                  'If-Match': String(existing.versionNo),
                },
              },
              body: {
                inspectedQty: v.inspectedQty,
                ...quantities,
                ...(v.matchedLotIds === undefined ? {} : { matchedLotIds: v.matchedLotIds }),
                ...(v.reinspectionReasonCode === undefined
                  ? {}
                  : { reinspectionReasonCode: v.reinspectionReasonCode }),
              },
            });
      if (draft.error !== undefined) return draft;
      let result = draft.data;
      const current = {
        requestId: v.inspectionRequestId,
        resultId: result.inspectionResultId,
        versionNo: result.versionNo ?? 0,
      };
      saved.current = current;
      if (
        resolveAttachments !== undefined &&
        v.measurements.some((m) => (m.xrf?.attachmentId ?? 0) < 0)
      ) {
        const measurements = await resolveAttachments(current.resultId, v.measurements);
        draft = await client.PUT('/quality/inspection-results/{inspectionResultId}', {
          params: {
            path: { inspectionResultId: current.resultId },
            header: {
              'Idempotency-Key': createIdempotencyKey(),
              'If-Match': String(current.versionNo),
            },
          },
          body: { inspectedQty: v.inspectedQty, ...quantities, measurements },
        });
        if (draft.error !== undefined) return draft;
        result = draft.data;
        current.versionNo = result.versionNo ?? 0;
        saved.current = current;
      }
      if (v.draftOnly === true) return draft;

      const remarks = v.remarks.trim();
      return client.POST('/quality/inspection-results/{inspectionResultId}:confirm', {
        params: {
          path: { inspectionResultId: result.inspectionResultId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': String(current.versionNo),
          },
        },
        body: {
          overallJudgmentCode: v.overallJudgmentCode,
          ...(remarks === '' ? {} : { remarks }),
          ...(v.fourMChange === undefined ? {} : { fourMChange: v.fourMChange }),
          ...(v.judgmentChangeReason === undefined
            ? {}
            : { judgmentChangeReason: v.judgmentChangeReason }),
        },
      });
    },
    etagPath: null,
    invalidateKeys: [ALL_KEY, ['iqc-inspection'], ['iqc-inbound-lot']],
    knownFields: ['judgmentChangeReason', 'defectRecords', 'defects', 'X-Worker-No'],
    keyLifetime: 'until-applied',
    onSuccess: (data) => {
      if (data.statusCode !== 'DRAFT') saved.current = null;
      void queryClient.invalidateQueries({ queryKey: ALL_KEY });
      onDone(data);
    },
  });
};

type InspectionResultRow = components['schemas']['InspectionResult'];

export const useRoundHistory = (requestId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...ALL_KEY, 'history', requestId ?? 0] as const,
    enabled: requestId !== null,
    queryFn: ({ signal }): Promise<InspectionResultRow[]> =>
      runRequest(() =>
        client.GET('/quality/inspection-results', {
          params: { query: { inspectionRequestId: requestId as number, page: 1, size: 50 } },
          signal,
        }),
      ).then((response) =>
        [...response.items].sort((a, b) => b.inspectionRound - a.inspectionRound),
      ),
  });
};
