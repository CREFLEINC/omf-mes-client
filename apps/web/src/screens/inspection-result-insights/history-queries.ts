import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toLotHistoryBounds } from '../lot-status-history/request-queries';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type DefectRecord = components['schemas']['DefectRecord'];
type Nonconformance = components['schemas']['Nonconformance'];
type DispositionDecision = components['schemas']['DispositionDecision'];
export type InspectionPlanVersion = components['schemas']['InspectionPlanVersion'];

const KEY = ['inspection-result-insights', 'history'] as const;

const NONCONFORMANCE_PAGE_SIZE = 50;

export const useLotIdByNo = (lotNo: string): UseQueryResult<number | null> => {
  const { client } = useApiClient();
  const trimmed = lotNo.trim();
  return useQuery({
    queryKey: [...KEY, 'lot-by-no', trimmed],
    enabled: trimmed !== '',
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: { query: { lotNo: trimmed, page: 1, size: 1 } },
          signal,
        }),
      );
      return data.items[0]?.lotId ?? null;
    },
  });
};

export const useInspectionPlanVersion = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<InspectionPlanVersion> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'plan-version', inspectionPlanVersionId],
    enabled: inspectionPlanVersionId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: inspectionPlanVersionId as number } },
          signal,
        }),
      ).then((response) => response.inspectionPlanVersion),
  });
};

export const usePlanItemCount = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<number> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'plan-items', inspectionPlanVersionId],
    enabled: inspectionPlanVersionId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
          params: { path: { inspectionPlanVersionId: inspectionPlanVersionId as number } },
          signal,
        }),
      ).then((response) => response.items.length),
  });
};

export interface DefectReasonRow {
  defectRecordId: number;
  defectCodeLabel: string;
  defectName: string | null;
  defectCode: string | null;
  qty: number;
  description: string | null;
}

const codeLabel = (code: string, name: string): string => `${code} · ${name}`;

export const useResultDefectReasons = (
  inspectionResultId: number,
): UseQueryResult<DefectReasonRow[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'defects', inspectionResultId],
    queryFn: async ({ signal }) => {
      const [records, defectCodes] = await Promise.all([
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/quality/defect-records', {
              params: { query: { inspectionResultId, page, size } },
              signal,
            }),
          ),
        ),
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/quality/defect-codes', {
              params: { query: { includeInactive: true, page, size } },
              signal,
            }),
          ),
        ),
      ]);
      const defectName = new Map(
        defectCodes.items.map((code) => [
          code.defectCodeId,
          codeLabel(code.defectCode, code.defectName),
        ]),
      );
      const defectParts = new Map(defectCodes.items.map((code) => [code.defectCodeId, code]));
      return records.items.map((record: DefectRecord) => ({
        defectRecordId: record.defectRecordId,
        defectCodeLabel: defectName.get(record.defectCodeId) ?? String(record.defectCodeId),
        defectName: defectParts.get(record.defectCodeId)?.defectName ?? null,
        defectCode: defectParts.get(record.defectCodeId)?.defectCode ?? null,
        qty: record.defectQty,
        description: record.defectDescription ?? null,
      }));
    },
  });
};

export interface LotRejection {
  nonconformance: Nonconformance;
  decisions: DispositionDecision[];
}

export const useLotRejections = (lotId: number | null): UseQueryResult<LotRejection[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'rejections', lotId],
    enabled: lotId !== null,
    queryFn: async ({ signal }) => {
      const bounds = toLotHistoryBounds(new Date());
      const list = await runRequest(() =>
        client.GET('/quality/nonconformances', {
          params: {
            query: {
              lotId: lotId as number,
              openedFrom: bounds.occurredFrom,
              openedTo: bounds.occurredTo,
              page: 1,
              size: NONCONFORMANCE_PAGE_SIZE,
            },
          },
          signal,
        }),
      );
      return Promise.all(
        list.items.map(async (nonconformance) => {
          const decisions = await runRequest(() =>
            client.GET('/quality/nonconformances/{nonconformanceId}/disposition-decisions', {
              params: { path: { nonconformanceId: nonconformance.nonconformanceId } },
              signal,
            }),
          );
          return { nonconformance, decisions: decisions.items };
        }),
      );
    },
  });
};

export const useRequestRejection = (
  nonconformanceId: number | null,
): UseQueryResult<LotRejection[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'request-rejection', nonconformanceId],
    enabled: nonconformanceId !== null,
    queryFn: async ({ signal }) => {
      const id = nonconformanceId as number;
      const [nonconformance, decisions] = await Promise.all([
        runRequest(() =>
          client.GET('/quality/nonconformances/{nonconformanceId}', {
            params: { path: { nonconformanceId: id } },
            signal,
          }),
        ),
        runRequest(() =>
          client.GET('/quality/nonconformances/{nonconformanceId}/disposition-decisions', {
            params: { path: { nonconformanceId: id } },
            signal,
          }),
        ),
      ]);
      return [{ nonconformance, decisions: decisions.items }];
    },
  });
};
