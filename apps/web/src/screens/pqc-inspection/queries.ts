import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import type { CodeValueResponse } from './code-options';
import type { CoverageDraft } from './coverage';
import type { InspectionMeasurementInput } from './measurement-draft';
import { toCoverageBody } from './coverage';
import type { InspectionItemSpecResponse, InspectionMeasurementResponse } from './measurement-rows';
import { toInspectionRequestDetail, type InspectionRequestDetail } from './types';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { SharedMasterReader } from '../../patterns/shared-master-list';

type Client = ApiClient['client'];

const ALL_KEY = ['pqc-inspection'] as const;

export const pqcInspectionKeys = {
  all: ALL_KEY,
  detail: (inspectionRequestId: number) => [...ALL_KEY, 'detail', inspectionRequestId] as const,
  codeValues: (codeGroupCode: string) => [...ALL_KEY, 'code-values', codeGroupCode] as const,
  itemSpecs: (inspectionPlanVersionId: number) =>
    [...ALL_KEY, 'item-specs', inspectionPlanVersionId] as const,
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

type Uom = components['schemas']['Uom'];

export interface PlanVersionView {
  planCode: string;
  planVersion: number;
  samplingRatio: number | null;
  samplingQty: number | null;
  acceptanceNumber: number | null;
}

export const useInspectionRequestDetail = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequestDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pqcInspectionKeys.detail(inspectionRequestId ?? 0),
    queryFn: ({ signal }) => fetchDetail(client, inspectionRequestId as number, signal),
    enabled: inspectionRequestId !== null,
  });
};

const fetchItemSpecs = (
  client: Client,
  inspectionPlanVersionId: number,
  signal?: AbortSignal,
): Promise<InspectionItemSpecResponse[]> =>
  runRequest(() =>
    client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
      params: { path: { inspectionPlanVersionId } },
      signal,
    }),
  ).then((response) => response.items);

export const useInspectionItemSpecs = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<InspectionItemSpecResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pqcInspectionKeys.itemSpecs(inspectionPlanVersionId ?? 0),
    queryFn: ({ signal }) => fetchItemSpecs(client, inspectionPlanVersionId as number, signal),
    enabled: inspectionPlanVersionId !== null,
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
    queryKey: pqcInspectionKeys.codeValues(codeGroupCode),
    queryFn: (context) => fetchCodeValues(context, client, codeGroupCode),
  });
};

type InspectionResultCreate = components['schemas']['InspectionResultCreate'];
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
  coverage: CoverageDraft;
  remarks: string;
  measurements: InspectionMeasurementInput[];
  statusCode: InspectionResultCreate['statusCode'];
  judgmentChangeReason?: string;
  previousResultId?: number;
}

export const RESULT_STATUS: {
  draft: InspectionResultCreate['statusCode'];
  confirmed: InspectionResultCreate['statusCode'];
} = {
  draft: 'DRAFT',
  confirmed: 'CONFIRMED',
};

export const toResultBody = (v: SaveResultVariables): InspectionResultCreate => toCreateBody(v);

export const SAVE_FIELDS = ['acceptedQty', 'rejectedQty', 'heldQty'] as const;

const judgmentOf = (code: string): { overallJudgmentCode?: string } =>
  code === '' ? {} : { overallJudgmentCode: code };

const remarksOf = (remarks: string): { remarks?: string } =>
  remarks.trim() === '' ? {} : { remarks: remarks.trim() };

const measurementsOf = (
  measurements: InspectionMeasurementInput[],
): { measurements?: InspectionMeasurementInput[] } =>
  measurements.length === 0 ? {} : { measurements };

const toCreateBody = (v: SaveResultVariables): InspectionResultCreate => ({
  inspectionRequestId: v.inspectionRequestId,
  inspectedQty: v.inspectedQty,
  acceptedQty: v.acceptedQty,
  rejectedQty: v.rejectedQty,
  heldQty: v.heldQty,
  uomId: v.uomId,
  inspectedAt: v.inspectedAt,
  statusCode: v.statusCode,
  ...judgmentOf(v.overallJudgmentCode),
  ...toCoverageBody(v.coverage),
  ...remarksOf(v.remarks),
  ...measurementsOf(v.measurements),
  ...(v.judgmentChangeReason === undefined || v.judgmentChangeReason.trim() === ''
    ? {}
    : { judgmentChangeReason: v.judgmentChangeReason.trim() }),
  ...(v.previousResultId === undefined ? {} : { previousResultId: v.previousResultId }),
});

export const useUoms = (): UseQueryResult<Uom[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pqc-inspection', 'uoms'] as const,
    queryFn: async (context): Promise<Uom[]> => {
      const data = await fetchUomList(context, client);

      return data.items;
    },
  });
};

export const useInspectionPlanVersion = (
  inspectionPlanVersionId: number | null,
): UseQueryResult<PlanVersionView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pqc-inspection', 'plan-version', inspectionPlanVersionId] as const,
    enabled: inspectionPlanVersionId !== null,
    queryFn: async ({ signal }): Promise<PlanVersionView> => {
      if (inspectionPlanVersionId === null) throw new Error('기준 버전 없이 조회하지 않습니다.');

      const version = await runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId } },
          signal,
        }),
      );

      const plan = await runRequest(() =>
        client.GET('/quality/inspection-plans/{inspectionPlanId}', {
          params: { path: { inspectionPlanId: version.inspectionPlanVersion.inspectionPlanId } },
          signal,
        }),
      );

      return {
        planCode: plan.inspectionPlan.inspectionPlanCode,
        planVersion: version.inspectionPlanVersion.planVersion,
        samplingRatio: version.inspectionPlanVersion.samplingRatio ?? null,
        samplingQty: version.inspectionPlanVersion.samplingQty ?? null,
        acceptanceNumber: version.inspectionPlanVersion.acceptanceNumber ?? null,
      };
    },
  });
};
