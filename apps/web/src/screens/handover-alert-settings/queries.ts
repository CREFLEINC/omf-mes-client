import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import type {
  HandoverAlertSetting,
  HandoverAlertSettingReplace,
  Plant,
  SettingSummary,
} from './types';

export const settingPath = (plantId: number, alertTypeCode: string): string =>
  `/app/handover-alert-settings/${String(plantId)}/${encodeURIComponent(alertTypeCode)}`;

export const handoverSettingKeys = {
  all: ['handover-alert-settings'] as const,
  plants: ['handover-alert-settings', 'plants'] as const,
  summary: (plantId: number | null) =>
    ['handover-alert-settings', 'summary', plantId ?? 0] as const,
  detail: (plantId: number | null, alertTypeCode: string | null) =>
    ['handover-alert-settings', 'detail', plantId ?? 0, alertTypeCode ?? ''] as const,
};

export interface DataScope {
  businessUnitId: number;
  plantId?: number;
}

export const inDataScope = (plant: Plant, scopes: readonly DataScope[]): boolean =>
  scopes.length === 0 ||
  scopes.some((scope) =>
    scope.plantId !== undefined
      ? scope.plantId === plant.plantId
      : scope.businessUnitId === plant.businessUnitId,
  );

export const usePlants = (scopes: readonly DataScope[]): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: handoverSettingKeys.plants,
    queryFn: async (context) =>
      (await fetchPlantList(context, client, { includeInactive: false })).items,
    select: (plants) => plants.filter((plant) => plant.isActive && inDataScope(plant, scopes)),
  });
};

export const useSettingSummary = (plantId: number | null): UseQueryResult<SettingSummary> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: handoverSettingKeys.summary(plantId),
    enabled: plantId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/handover-alert-settings', {
          params: { query: { plantId: plantId ?? 0 } },
          signal,
        }),
      ),
  });
};

export const useSettingDetail = (
  plantId: number | null,
  alertTypeCode: string | null,
): UseQueryResult<HandoverAlertSetting> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: handoverSettingKeys.detail(plantId, alertTypeCode),
    enabled: plantId !== null && alertTypeCode !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/handover-alert-settings/{plantId}/{alertTypeCode}', {
          params: { path: { plantId: plantId ?? 0, alertTypeCode: alertTypeCode ?? '' } },
          signal,
        }),
      ),
  });
};

export const useReplaceSetting = (
  plantId: number | null,
  alertTypeCode: string | null,
  onSuccess: (data: HandoverAlertSetting) => void,
): MasterWriteResult<HandoverAlertSettingReplace> => {
  const { client, etags } = useApiClient();
  const path =
    plantId === null || alertTypeCode === null ? null : settingPath(plantId, alertTypeCode);
  const locked = path !== null && etags.ifMatch(path) !== undefined;

  return useMasterWrite({
    request: (body, headers) =>
      client.PUT('/app/handover-alert-settings/{plantId}/{alertTypeCode}', {
        params: {
          path: { plantId: plantId ?? 0, alertTypeCode: alertTypeCode ?? '' },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            ...(locked ? { 'If-Match': requireIfMatch(headers) } : {}),
          },
        },
        body,
      }),
    etagPath: locked ? path : null,
    invalidateKeys: [handoverSettingKeys.summary(plantId)],
    knownFields: [],
    onSuccess,
  });
};
