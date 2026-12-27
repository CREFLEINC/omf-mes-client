import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export type InspectionItem = components['schemas']['InspectionItemAssignment'];

export interface InspectionItems {
  effective: InspectionItem[];
  resolvedFromLevelCode: string;
  receivedAt: string;
}

export const NONE = 'NONE';

export const inspectionKeys = {
  items: (equipmentId: number | null) => ['equipment-inspection-items', equipmentId] as const,
};

export const useInspectionItems = (equipmentId: number | null): UseQueryResult<InspectionItems> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionKeys.items(equipmentId),
    enabled: equipmentId !== null,
    queryFn: async ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 점검 항목을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}/inspection-items', {
          params: { path: { equipmentId } },
          signal,
        }),
      );

      return {
        effective: data.effective,
        resolvedFromLevelCode: data.resolvedFromLevelCode,
        receivedAt: new Date().toISOString(),
      };
    },
  });
};

export type Inspection = components['schemas']['Inspection'];

const startOfDay = (now: Date): string =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

export const useTodaysInspection = (
  equipmentId: number | null,
  inspectionTypeCode: string,
): UseQueryResult<Inspection | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['equipment-inspection-today', equipmentId, inspectionTypeCode] as const,
    enabled: equipmentId !== null,
    queryFn: async ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 오늘 기록을 조회하지 않습니다.');
      }

      const now = new Date();
      const data = await runRequest(() =>
        client.GET('/maintenance/inspections', {
          params: {
            query: {
              equipmentId,
              inspectionTypeCode,
              inspectedFrom: startOfDay(now),
              inspectedTo: now.toISOString(),
              size: 1,
            },
          },
          signal,
        }),
      );

      return data.items[0] ?? null;
    },
  });
};
