import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import { DISPOSED_STATUS_CODE, IN_SERVICE_STATUS_CODE } from './code-options';
import type { Equipment, GaugeFilters } from './types';

type PageMeta = components['schemas']['PageMeta'];
type CodeValue = components['schemas']['CodeValue'];
type EquipmentDetailResponse = components['schemas']['EquipmentDetailResponse'];
type Calibration = components['schemas']['Calibration'];

export interface GaugeListResponse {
  items: Equipment[];
  page: PageMeta;
}

export const gaugeKeys = {
  all: ['gauges'] as const,
  list: (filters: GaugeFilters, typeCodes: readonly string[]) =>
    ['gauges', 'list', filters, [...typeCodes]] as const,
  detail: (equipmentId: number) => ['gauges', 'detail', equipmentId] as const,
};

export const gaugeDetailPath = (equipmentId: number): string =>
  `/mdm/equipments/${String(equipmentId)}`;

const plantIdQuery = (value: string): { plantId: number } | Record<string, never> => {
  if (value === '') return {};
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? { plantId: parsed } : {};
};

const typeCodeQuery = (
  picked: string,
  groupCodes: readonly string[],
): { equipmentTypeCode: string[] } | Record<string, never> => {
  if (picked !== '') return { equipmentTypeCode: [picked] };

  return groupCodes.length === 0 ? {} : { equipmentTypeCode: [...groupCodes] };
};

export const useGaugeList = (
  filters: GaugeFilters,
  instrumentTypeCodes: readonly string[],
  typeCodesLoaded: boolean,
): UseQueryResult<GaugeListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: gaugeKeys.list(filters, instrumentTypeCodes),
    enabled: typeCodesLoaded,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipments', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...plantIdQuery(filters.plantId),
              ...typeCodeQuery(filters.equipmentTypeCode, instrumentTypeCodes),
              ...statusQuery(filters.status),
            },
          },
          signal,
        }),
      ),
  });
};

export const statusQuery = (
  status: GaugeFilters['status'],
): { statusCode?: string; includeInactive: boolean } => {
  switch (status) {
    case 'active':
      return { statusCode: IN_SERVICE_STATUS_CODE, includeInactive: false };
    case 'inactive':
      return { statusCode: IN_SERVICE_STATUS_CODE, includeInactive: true };
    case 'disposed':
      return { statusCode: DISPOSED_STATUS_CODE, includeInactive: true };
    case 'all':
      return { includeInactive: true };
  }
};

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const isListTruncated = (data: { items: unknown[]; page: PageMeta } | undefined): boolean =>
  data !== undefined && isTruncated(data.page, data.items.length);

const CODE_VALUES_PAGE_SIZE = 200;

export const codeValueKeys = {
  group: (codeGroupCode: string) => ['code-values', codeGroupCode] as const,
};

export const useCodeValues = (codeGroupCode: string): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.group(codeGroupCode),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode, page: 1, size: CODE_VALUES_PAGE_SIZE } },
          signal,
        }),
      ).then((response) => response.items),
  });
};

export const useGaugeDetail = (
  equipmentId: number | null,
): UseQueryResult<EquipmentDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: gaugeKeys.detail(equipmentId ?? 0),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('계측기를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}', { params: { path: { equipmentId } }, signal }),
      );
    },
  });
};

export const CALIBRATION_PAGE_SIZE = 20;

export const calibrationKeys = {
  ofGauge: (equipmentId: number) => ['calibrations', equipmentId] as const,
};

export interface CalibrationHistory {
  items: Calibration[];
  totalCount: number | null;
}

export const useCalibrationHistory = (
  equipmentId: number | null,
): UseQueryResult<CalibrationHistory> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: calibrationKeys.ofGauge(equipmentId ?? 0),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('계측기를 고르기 전에는 검교정 이력을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/calibrations', {
          params: { query: { equipmentId, page: 1, size: CALIBRATION_PAGE_SIZE } },
          signal,
        }),
      ).then((response) => ({
        items: response.items,
        totalCount: response.totalCount ?? null,
      }));
    },
  });
};

export interface UomLookup {
  value: string;
  label: string;
  isActive: boolean;
  decimalScale: number;
}

export interface UomLookupResult {
  uoms: UomLookup[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const NO_UOMS: UomLookup[] = [];

export const useUomLookup = (): UomLookupResult => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const uoms = useQuery({
    queryKey: ['lookups', 'uoms'] as const,
    queryFn: () => fetchUomList(queryClient, client),
  });

  return {
    uoms:
      uoms.data?.items.map((item) => ({
        value: String(item.uomId),
        label: item.uomName,
        isActive: item.isActive,
        decimalScale: item.decimalScale,
      })) ?? NO_UOMS,
    truncated: isListTruncated(uoms.data),
    isError: uoms.isError,
    isLoading: uoms.isPending,
  };
};

export interface PlantLookup {
  value: string;
  label: string;
  isActive: boolean;
}

export interface PlantLookupResult {
  plants: PlantLookup[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const NO_PLANTS: PlantLookup[] = [];

export const usePlantLookup = (): PlantLookupResult => {
  const { client } = useApiClient();

  const plants = useQuery({
    queryKey: ['lookups', 'plants'] as const,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  return {
    plants:
      plants.data?.items.map((item) => ({
        value: String(item.plantId),
        label: item.plantName,
        isActive: item.isActive,
      })) ?? NO_PLANTS,
    truncated: isListTruncated(plants.data),
    isError: plants.isError,
    isLoading: plants.isPending,
  };
};
