import { useMemo } from 'react';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { runRequest } from '../../patterns/request';
import {
  INSPECTION_TYPE_CODE_GROUP,
  PRECHECK_POLICY_CODE,
  UNRESOLVED_CONTROL_LEVEL,
  type ControlLevelCode,
} from './codes';
import { cycleWindowStart } from './cycle-window';
import type { PrecheckTarget } from './verdict';
import type {
  BreakdownListResponse,
  EquipmentInspectionItemAssignmentsResponse,
  InspectionListResponse,
  OperationPolicyEffective,
} from './types';

const ALL_KEY = ['work-precheck-gate'] as const;

export const precheckKeys = {
  all: ALL_KEY,
  policy: (plantId: number | null, processId: number | null) =>
    [...ALL_KEY, 'policy', plantId, processId] as const,
  assignments: (equipmentId: number) => [...ALL_KEY, 'assignments', equipmentId] as const,
  inspection: (equipmentId: number, inspectionTypeCode: string, from: string) =>
    [...ALL_KEY, 'inspection', equipmentId, inspectionTypeCode, from] as const,
  breakdowns: (equipmentId: number) => [...ALL_KEY, 'breakdowns', equipmentId] as const,
  typeNames: () => [...ALL_KEY, 'type-names'] as const,
};

export const usePrecheckPolicy = (
  plantId: number | null,
  processId: number | null,
  enabled: boolean,
): UseQueryResult<OperationPolicyEffective> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: precheckKeys.policy(plantId, processId),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/operation-policies/effective', {
          params: {
            query: {
              policyCode: PRECHECK_POLICY_CODE,
              ...(plantId === null ? {} : { plantId }),
              ...(processId === null ? {} : { processId }),
            },
          },
          signal,
        }),
      ),
  });
};

export const toControlLevel = (policy: OperationPolicyEffective): ControlLevelCode => {
  if (!policy.resolved) return UNRESOLVED_CONTROL_LEVEL;

  const value = (policy.valueText ?? '').trim();

  return value === 'BLOCK' || value === 'WARN' || value === 'OFF'
    ? value
    : UNRESOLVED_CONTROL_LEVEL;
};

export const useInspectionAssignments = (
  equipmentId: number | null,
  enabled: boolean,
): UseQueryResult<EquipmentInspectionItemAssignmentsResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: precheckKeys.assignments(equipmentId ?? 0),
    enabled: enabled && equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) throw new Error('설비를 모르면 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}/inspection-items', {
          params: { path: { equipmentId } },
          signal,
        }),
      );
    },
  });
};

export interface PrecheckTypeWindow {
  inspectionTypeCode: string;
  windowFrom: string;
}

export const toTypeWindows = (
  response: EquipmentInspectionItemAssignmentsResponse | undefined,
  today: string,
): PrecheckTypeWindow[] | null => {
  if (response === undefined) return null;

  if (!Array.isArray(response.effective)) return null;

  if (response.resolvedFromLevelCode === 'NONE') return [];

  const windows = new Map<string, string>();

  for (const item of response.effective) {
    if (item.isActive === false) continue;

    const code = item.inspectionTypeCode.trim();

    if (code === '') continue;

    const from = cycleWindowStart(item, today);
    const previous = windows.get(code);

    if (previous === undefined || from > previous) windows.set(code, from);
  }

  return [...windows].map(([inspectionTypeCode, windowFrom]) => ({
    inspectionTypeCode,
    windowFrom,
  }));
};

export const useLatestInspections = (
  equipmentId: number | null,
  windows: readonly PrecheckTypeWindow[],
  enabled: boolean,
): {
  targets: PrecheckTarget[];
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
} => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: windows.map((window) => ({
      queryKey: precheckKeys.inspection(
        equipmentId ?? 0,
        window.inspectionTypeCode,
        window.windowFrom,
      ),
      enabled: enabled && equipmentId !== null,
      queryFn: ({ signal }): Promise<InspectionListResponse> => {
        if (equipmentId === null) throw new Error('설비를 모르면 조회하지 않습니다.');

        return runRequest(() =>
          client.GET('/maintenance/inspections', {
            params: {
              query: {
                equipmentId,
                inspectionTypeCode: window.inspectionTypeCode,
                inspectedFrom: window.windowFrom,
                sort: 'inspectedAtDesc' as const,
                page: 1,
                size: 1,
              },
            },
            signal,
          }),
        );
      },
    })),
  });

  return {
    targets: results.map((result, index) => {
      const window = windows[index];
      const newest = result.data?.items?.[0];

      return {
        inspectionTypeCode: window?.inspectionTypeCode ?? '',
        windowFrom: window?.windowFrom ?? '',
        latest:
          newest === undefined
            ? null
            : {
                inspectionId: newest.inspectionId,
                inspectedAt: newest.inspectedAt,
                overallResultCode: newest.overallResultCode,
                workerNo: newest.inspectorWorkerNo,
              },
      };
    }),
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const useOpenBreakdownCount = (
  equipmentId: number | null,
  enabled: boolean,
): UseQueryResult<BreakdownListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: precheckKeys.breakdowns(equipmentId ?? 0),
    enabled: enabled && equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) throw new Error('설비를 모르면 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/maintenance/breakdowns', {
          params: { query: { equipmentId, openOnly: true, page: 1, size: 1 } },
          signal,
        }),
      );
    },
  });
};

export const useInspectionTypeNames = (enabled: boolean): Map<string, string> => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: precheckKeys.typeNames(),
    enabled,
    queryFn: (context) =>
      fetchCodeValueList(context, client, {
        codeGroupCode: INSPECTION_TYPE_CODE_GROUP,
        includeInactive: true,
      }),
  });

  return useMemo(() => {
    const names = new Map<string, string>();

    for (const value of query.data?.items ?? []) {
      const label = (value.nameKo ?? '').trim() || value.codeName.trim();

      if (label !== '') names.set(value.code, label);
    }

    return names;
  }, [query.data]);
};
