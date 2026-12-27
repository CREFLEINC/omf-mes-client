import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { BREAK_FIELDS } from './break-rows';

export type Shift = components['schemas']['Shift'];
type ShiftCreate = components['schemas']['ShiftCreate'];
type ShiftUpdate = components['schemas']['ShiftUpdate'];
type ShiftDetailResponse = components['schemas']['ShiftDetailResponse'];
type Plant = components['schemas']['Plant'];
type SessionScope = components['schemas']['SessionScope'];

export const shiftKeys = {
  all: ['shift-management'] as const,
  plants: ['shift-management', 'plants'] as const,
  list: (plantId: number) => ['shift-management', 'list', plantId] as const,
  detail: (shiftId: number) => ['shift-management', 'detail', shiftId] as const,
};

export const shiftDetailPath = (shiftId: number): string => `/mdm/shifts/${String(shiftId)}`;

const inDataScope = (plant: Plant, scopes: readonly SessionScope[]): boolean =>
  scopes.length === 0 ||
  scopes.some((scope) =>
    scope.plantId !== undefined
      ? scope.plantId === plant.plantId
      : scope.businessUnitId === plant.businessUnitId,
  );

export const usePlants = (scopes: readonly SessionScope[]): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: shiftKeys.plants,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/plants', { params: { query: { page, size } }, signal }),
          ),
        )
      ).items,
    select: (plants) =>
      plants
        .filter((plant) => plant.isActive && inDataScope(plant, scopes))
        .sort((left, right) => left.plantCode.localeCompare(right.plantCode)),
  });
};

export const useShifts = (plantId: number | 'all' | null): UseQueryResult<Shift[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: shiftKeys.list(plantId === 'all' ? 0 : (plantId ?? -1)),
    enabled: plantId !== null,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/shifts', {
              params: {
                query: {
                  ...(typeof plantId === 'number' ? { plantId } : {}),
                  includeInactive: true,
                  page,
                  size,
                },
              },
              signal,
            }),
          ),
        )
      ).items,
    select: (shifts) =>
      [...shifts].sort(
        (left, right) =>
          left.plantId - right.plantId ||
          left.startTime.localeCompare(right.startTime) ||
          left.shiftCode.localeCompare(right.shiftCode),
      ),
  });
};

export const useShiftDetail = (shiftId: number | null): UseQueryResult<ShiftDetailResponse> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: shiftKeys.detail(shiftId ?? 0),
    enabled: shiftId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/shifts/{shiftId}', {
          params: { path: { shiftId: shiftId ?? 0 } },
          signal,
        }),
      ),
  });
};

export type ShiftSave =
  { mode: 'create'; body: ShiftCreate } | { mode: 'update'; shiftId: number; body: ShiftUpdate };

export const SHIFT_FORM_FIELDS = [
  'shiftCode',
  'shiftName',
  'processTypeCode',
  'startTime',
  'endTime',
  ...BREAK_FIELDS,
] as const;

export const useSaveShift = (
  editingId: number | null,
  onSuccess: () => void,
): MasterWriteResult<ShiftSave> => {
  const { client } = useApiClient();
  return useMasterWrite<ShiftSave, Shift>({
    request: (save, headers) =>
      save.mode === 'create'
        ? client.POST('/mdm/shifts', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: save.body,
          })
        : client.PUT('/mdm/shifts/{shiftId}', {
            params: {
              path: { shiftId: save.shiftId },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: save.body,
          }),
    etagPath: editingId === null ? null : shiftDetailPath(editingId),
    invalidateKeys: [shiftKeys.all],
    knownFields: SHIFT_FORM_FIELDS,
    onSuccess,
  });
};

export const useToggleShift = (
  shiftId: number | null,
  to: 'on' | 'off',
  onSuccess: () => void,
): MasterWriteResult<void> => {
  const { client } = useApiClient();
  return useMasterWrite<void, Shift>({
    request: (_variables, headers) => {
      const params = {
        path: { shiftId: shiftId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };
      return to === 'off'
        ? client.POST('/mdm/shifts/{shiftId}:deactivate', { params })
        : client.POST('/mdm/shifts/{shiftId}:activate', { params });
    },
    etagPath: shiftId === null ? null : shiftDetailPath(shiftId),
    invalidateKeys: [shiftKeys.all],
    knownFields: [],
    onSuccess,
  });
};
