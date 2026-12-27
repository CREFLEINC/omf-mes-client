import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { IN_SERVICE_STATUS_CODE, type CodeValue } from './code-options';
import { runRequest } from '../../patterns/request';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { LookupSource } from '../../patterns/lookup-display';
import { fetchPlantList } from '../../patterns/plant-list';
import { fetchUomList } from '../../patterns/uom-list';
import type {
  EquipmentFilters,
  InspectionItemDetail,
  InspectionItemFilters,
  EquipmentInspectionAssignments,
  EquipmentInspectionItem,
  GroupFilters,
  InspectionItemAssignment,
  LookupEntry,
  LookupSources,
} from './types';

type PageMeta = components['schemas']['PageMeta'];
type EquipmentGroup = components['schemas']['EquipmentGroup'];
type EquipmentGroupDetailResponse = components['schemas']['EquipmentGroupDetailResponse'];
type Equipment = components['schemas']['Equipment'];
type EquipmentDetailResponse = components['schemas']['EquipmentDetailResponse'];

export interface ListPaging {
  page: number;
  size: number;
}

export const FIRST_PAGE: ListPaging = { page: 1, size: 100 };

export interface GroupListResponse {
  items: EquipmentGroup[];
  page: PageMeta;
}

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const isListTruncated = (data: { items: unknown[]; page: PageMeta } | undefined): boolean =>
  data !== undefined && isTruncated(data.page, data.items.length);

export const groupKeys = {
  all: ['equipment-groups'] as const,
  list: (filters: GroupFilters, paging: ListPaging) =>
    ['equipment-groups', 'list', filters, paging] as const,
  detail: (equipmentGroupId: number) => ['equipment-groups', 'detail', equipmentGroupId] as const,
};

export const groupDetailPath = (equipmentGroupId: number): string =>
  `/mdm/equipment-groups/${String(equipmentGroupId)}`;

const plantIdQuery = (value: string): { plantId: number } | Record<string, never> => {
  if (value === '') return {};
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? { plantId: parsed } : {};
};

export const useGroupList = (
  filters: GroupFilters,
  paging: ListPaging,
  enabled = true,
): UseQueryResult<GroupListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: groupKeys.list(filters, paging),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipment-groups', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...plantIdQuery(filters.plantId),
              includeInactive: filters.includeInactive,
              page: paging.page,
              size: paging.size,
            },
          },
          signal,
        }),
      ),
  });
};

export const useGroupDetail = (
  equipmentGroupId: number | null,
): UseQueryResult<EquipmentGroupDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: groupKeys.detail(equipmentGroupId ?? 0),
    enabled: equipmentGroupId !== null,
    queryFn: ({ signal }) => {
      if (equipmentGroupId === null) {
        throw new Error('설비 그룹을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/equipment-groups/{equipmentGroupId}', {
          params: { path: { equipmentGroupId } },
          signal,
        }),
      );
    },
  });
};

export interface GroupOptionsResult {
  groups: EquipmentGroup[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const NO_GROUPS: EquipmentGroup[] = [];

export const useGroupOptions = (plantId: string): GroupOptionsResult => {
  const { client } = useApiClient();
  const query = plantIdQuery(plantId);

  const result = useQuery({
    queryKey: ['equipment-groups', 'options', plantId] as const,
    enabled: 'plantId' in query,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipment-groups', {
            params: { query: { ...query, includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });

  return {
    groups: result.data?.items ?? NO_GROUPS,
    truncated: result.data?.truncated ?? false,
    isError: result.isError,
    isLoading: result.isPending,
  };
};

export interface EquipmentListResponse {
  items: Equipment[];
  page: PageMeta;
}

const EQUIPMENT_LIST_PAGE_SIZE = 200;
const WHOLE_EQUIPMENT_LIST: ListPaging = { page: 1, size: EQUIPMENT_LIST_PAGE_SIZE };

export const equipmentKeys = {
  all: ['equipments'] as const,
  list: (
    plantId: string,
    filters: EquipmentFilters,
    typeCodes: readonly string[],
    paging: ListPaging,
  ) => ['equipments', 'list', plantId, filters, [...typeCodes], paging] as const,
  detail: (equipmentId: number) => ['equipments', 'detail', equipmentId] as const,
};

export const equipmentDetailPath = (equipmentId: number): string =>
  `/mdm/equipments/${String(equipmentId)}`;

export const useEquipmentDetail = (
  equipmentId: number | null,
): UseQueryResult<EquipmentDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: equipmentKeys.detail(equipmentId ?? 0),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}', { params: { path: { equipmentId } }, signal }),
      );
    },
  });
};

const typeCodeQuery = (
  picked: string,
  groupCodes: readonly string[],
): { equipmentTypeCode: string[] } | Record<string, never> => {
  if (picked !== '') return { equipmentTypeCode: [picked] };

  return groupCodes.length === 0 ? {} : { equipmentTypeCode: [...groupCodes] };
};

export const useEquipmentList = (
  plantId: string,
  filters: EquipmentFilters,
  equipmentTypeCodes: readonly string[],
  typeCodesLoaded: boolean,
  enabled: boolean,
  paging: ListPaging = WHOLE_EQUIPMENT_LIST,
): UseQueryResult<EquipmentListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: equipmentKeys.list(plantId, filters, equipmentTypeCodes, paging),
    enabled: enabled && typeCodesLoaded,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipments', {
          params: {
            query: {
              ...plantIdQuery(plantId),
              ...(filters.productionLineId === ''
                ? {}
                : { productionLineId: Number(filters.productionLineId) }),
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...typeCodeQuery(filters.equipmentTypeCode, equipmentTypeCodes),
              ...(filters.calibrationRequired ? { calibrationRequired: true } : {}),
              ...(filters.includeDisposed ? {} : { statusCode: IN_SERVICE_STATUS_CODE }),
              includeInactive: filters.includeInactive,
              page: paging.page,
              size: paging.size,
            },
          },
          signal,
        }),
      ),
  });
};

const CODE_VALUES_PAGE_SIZE = 200;

export const codeValueKeys = {
  group: (codeGroupCode: string) => ['code-values', codeGroupCode] as const,
};

export const useCodeValues = (codeGroupCode: string): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.group(codeGroupCode),
    queryFn: (context) =>
      fetchCodeValueList(context, client, { codeGroupCode }).then((response) => response.items),
  });
};

export const lookupKeys = {
  all: ['lookups'] as const,
  list: (resource: string) => ['lookups', resource] as const,
};

export interface LookupResult {
  sources: LookupSources;
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

export const useLookupOptions = (): LookupResult => {
  const { client } = useApiClient();

  const processes = useQuery({
    queryKey: lookupKeys.list('processes'),
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });

  const plants = useQuery({
    queryKey: lookupKeys.list('plants'),
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: true }),
  });

  return {
    sources: {
      plants: {
        entries:
          plants.data?.items.map((item) => ({
            value: String(item.plantId),
            label: item.plantName,
            isActive: item.isActive,
          })) ?? EMPTY_ENTRIES,
        isError: plants.isError,
        isLoading: plants.isPending,
      },
      processes: {
        entries:
          processes.data?.items.map((item) => ({
            value: String(item.processId),
            label: item.processName,
            isActive: item.isActive,
            plantId: item.plantId,
          })) ?? EMPTY_ENTRIES,
        isError: processes.isError,
        isLoading: processes.isPending,
      },
    },
    truncated: isListTruncated(plants.data) || isListTruncated(processes.data),
    isError: plants.isError || processes.isError,
    isLoading: plants.isPending || processes.isPending,
  };
};

export interface DepartmentOptionsResult extends LookupSource<LookupEntry> {
  truncated: boolean;
}

export const useDepartmentOptions = (): DepartmentOptionsResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.list('departments'),
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/departments', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });

  return {
    entries:
      query.data?.items.map((item) => ({
        value: String(item.departmentId),
        label: `${item.departmentCode} · ${item.departmentName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: isListTruncated(query.data),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const inspectionKeys = {
  all: ['equipment-inspection-items'] as const,
  master: (q: string) => ['equipment-inspection-items', 'master', q] as const,
  masterList: (filters: InspectionItemFilters, plantId: string, paging: ListPaging) =>
    ['equipment-inspection-items', 'master-list', filters, plantId, paging] as const,
  masterDetail: (equipmentInspectionItemId: number) =>
    ['equipment-inspection-items', 'master-detail', equipmentInspectionItemId] as const,
  groupAssignments: (equipmentGroupId: number) =>
    ['equipment-inspection-items', 'group', equipmentGroupId] as const,
  equipmentAssignments: (equipmentId: number) =>
    ['equipment-inspection-items', 'equipment', equipmentId] as const,
};

export const groupInspectionPath = (equipmentGroupId: number): string =>
  `/mdm/equipment-groups/${String(equipmentGroupId)}/inspection-items`;

export const useInspectionItemMaster = (
  enabled: boolean,
): UseQueryResult<EquipmentInspectionItem[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionKeys.master(''),
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipment-inspection-items', {
            params: { query: { page, size } },
            signal,
          }),
        ),
      ).then((response) => response.items),
  });
};

export const useGroupInspectionItems = (
  equipmentGroupId: number | null,
): UseQueryResult<InspectionItemAssignment[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionKeys.groupAssignments(equipmentGroupId ?? 0),
    enabled: equipmentGroupId !== null,
    queryFn: ({ signal }) => {
      if (equipmentGroupId === null) {
        throw new Error('그룹을 고르기 전에는 점검 항목을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/equipment-groups/{equipmentGroupId}/inspection-items', {
          params: { path: { equipmentGroupId } },
          signal,
        }),
      ).then((response) => response.items);
    },
  });
};

export const equipmentInspectionPath = (equipmentId: number): string =>
  `/mdm/equipments/${String(equipmentId)}/inspection-items`;

export const useEquipmentInspectionItems = (
  equipmentId: number | null,
): UseQueryResult<EquipmentInspectionAssignments> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionKeys.equipmentAssignments(equipmentId ?? 0),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 점검 항목을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/equipments/{equipmentId}/inspection-items', {
          params: { path: { equipmentId } },
          signal,
        }),
      );
    },
  });
};

export const inspectionItemDetailPath = (equipmentInspectionItemId: number): string =>
  `/mdm/equipment-inspection-items/${String(equipmentInspectionItemId)}`;

export const useInspectionItemList = (
  filters: InspectionItemFilters,
  enabled: boolean,
  plantId: string,
  paging: ListPaging,
): UseQueryResult<{ items: EquipmentInspectionItem[]; page: PageMeta }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionKeys.masterList(filters, plantId, paging),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipment-inspection-items', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...plantIdQuery(plantId),
              ...(filters.inspectionTypeCode === ''
                ? {}
                : { inspectionTypeCode: filters.inspectionTypeCode }),
              includeInactive: filters.includeInactive,
              page: paging.page,
              size: paging.size,
            },
          },
          signal,
        }),
      ),
  });
};

export const useInspectionItemDetail = (
  equipmentInspectionItemId: number | null,
): UseQueryResult<InspectionItemDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionKeys.masterDetail(equipmentInspectionItemId ?? 0),
    enabled: equipmentInspectionItemId !== null,
    queryFn: ({ signal }) => {
      if (equipmentInspectionItemId === null) {
        throw new Error('점검 항목을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/equipment-inspection-items/{equipmentInspectionItemId}', {
          params: { path: { equipmentInspectionItemId } },
          signal,
        }),
      );
    },
  });
};

export const useUomOptions = (): UseQueryResult<{ uomId: number; uomName: string }[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['lookups', 'uoms'] as const,
    queryFn: (context) => fetchUomList(context, client),
    select: (response) =>
      response.items.map((item) => ({ uomId: item.uomId, uomName: item.uomName })),
  });
};
