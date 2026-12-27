import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { CodeOption } from './options';
import type {
  CollectionChannel,
  CollectionChannelObservation,
  Equipment,
  EquipmentFilters,
  InspectionItemSpec,
  InspectionPlan,
  InspectionPlanVersion,
  PageMeta,
} from './types';

export interface EquipmentListResponse {
  items: Equipment[];
  page: PageMeta;
}

export interface ChannelListResponse {
  items: CollectionChannel[];
  totalCount?: number;
}

export const CHANNEL_PAGE_SIZE = 200;

const EQUIPMENT_PAGE_SIZE = 100;

export const equipmentKeys = {
  all: ['collection-channel-equipments'] as const,
  list: (filters: EquipmentFilters) => ['collection-channel-equipments', 'list', filters] as const,
};

export const channelKeys = {
  all: ['collection-channels'] as const,
  list: (equipmentId: number, includeInactive: boolean) =>
    ['collection-channels', 'list', equipmentId, includeInactive] as const,
  detail: (collectionChannelId: number) =>
    ['collection-channels', 'detail', collectionChannelId] as const,
};

export const plantIdQuery = (value: string): { plantId: number } | Record<string, never> => {
  if (value === '') return {};
  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? { plantId: parsed } : {};
};

export const useEquipmentList = (
  filters: EquipmentFilters,
  enabled = true,
): UseQueryResult<EquipmentListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: equipmentKeys.list(filters),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipments', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...plantIdQuery(filters.plantId),
              size: EQUIPMENT_PAGE_SIZE,
            },
          },
          signal,
        }),
      ),
  });
};

export const useChannelList = (
  equipmentId: number | null,
  includeInactive: boolean,
): UseQueryResult<ChannelListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: channelKeys.list(equipmentId ?? 0, includeInactive),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 채널을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/collection-channels', {
          params: {
            query: {
              equipmentId,
              ...(includeInactive ? {} : { isActive: true }),
              size: CHANNEL_PAGE_SIZE,
            },
          },
          signal,
        }),
      );
    },
  });
};

export interface PlantLookup {
  value: string;
  label: string;
}

export interface PlantLookupResult {
  plants: PlantLookup[];
  truncated: boolean;
  isError: boolean;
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

  const data = plants.data;

  return {
    plants:
      data?.items.map((item) => ({ value: String(item.plantId), label: item.plantName })) ??
      NO_PLANTS,
    truncated: data !== undefined && data.page.total > data.items.length,
    isError: plants.isError,
  };
};

export const channelDetailPath = (collectionChannelId: number): string =>
  `/maintenance/collection-channels/${String(collectionChannelId)}`;

export const useChannelDetail = (
  collectionChannelId: number | null,
): UseQueryResult<CollectionChannel> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: channelKeys.detail(collectionChannelId ?? 0),
    enabled: collectionChannelId !== null,
    queryFn: ({ signal }) => {
      if (collectionChannelId === null) {
        throw new Error('채널을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/collection-channels/{collectionChannelId}', {
          params: { path: { collectionChannelId } },
          signal,
        }),
      );
    },
  });
};

export interface UomLookupResult {
  uoms: CodeOption[];
  truncated: boolean;
  isError: boolean;
}

const NO_UOMS: CodeOption[] = [];

export const useUomLookup = (): UomLookupResult => {
  const { client } = useApiClient();

  const uoms = useQuery({
    queryKey: ['lookups', 'uoms'] as const,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = uoms.data;

  return {
    uoms:
      data?.items.map((uom) => ({
        value: uom.uomCode,
        label: `${uom.uomCode} · ${uom.uomName}`,
      })) ?? NO_UOMS,
    truncated: data !== undefined && data.page.total > data.items.length,
    isError: uoms.isError,
  };
};

export const inspectionKeys = {
  plans: ['collection-channel-inspection-plans'] as const,
  versions: (inspectionPlanId: number) =>
    ['collection-channel-inspection-plan-versions', inspectionPlanId] as const,
  items: (inspectionPlanVersionId: number) =>
    ['collection-channel-inspection-items', inspectionPlanVersionId] as const,
};

const PLAN_PAGE_SIZE = 200;

export interface InspectionLookupResult<TItem> {
  items: TItem[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const NO_PLANS: InspectionPlan[] = [];
const NO_VERSIONS: InspectionPlanVersion[] = [];
const NO_SPECS: InspectionItemSpec[] = [];

export const useInspectionPlans = (enabled: boolean): InspectionLookupResult<InspectionPlan> => {
  const { client } = useApiClient();

  const plans = useQuery({
    queryKey: inspectionKeys.plans,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plans', {
          params: { query: { size: PLAN_PAGE_SIZE } },
          signal,
        }),
      ),
  });

  const data = plans.data;

  return {
    items: data?.items ?? NO_PLANS,
    truncated: data !== undefined && data.page.total > data.items.length,
    isError: plans.isError,
    isLoading: enabled && plans.isPending,
  };
};

export const useInspectionPlanVersions = (
  inspectionPlanId: number | null,
): InspectionLookupResult<InspectionPlanVersion> => {
  const { client } = useApiClient();

  const versions = useQuery({
    queryKey: inspectionKeys.versions(inspectionPlanId ?? 0),
    enabled: inspectionPlanId !== null,
    queryFn: ({ signal }) => {
      if (inspectionPlanId === null) {
        throw new Error('검사기준을 고르기 전에는 버전을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/inspection-plan-versions', {
          params: { query: { inspectionPlanId } },
          signal,
        }),
      );
    },
  });

  return {
    items: versions.data?.items ?? NO_VERSIONS,
    truncated: false,
    isError: versions.isError,
    isLoading: inspectionPlanId !== null && versions.isPending,
  };
};

export const useInspectionItemSpecs = (
  inspectionPlanVersionId: number | null,
): InspectionLookupResult<InspectionItemSpec> => {
  const { client } = useApiClient();

  const specs = useQuery({
    queryKey: inspectionKeys.items(inspectionPlanVersionId ?? 0),
    enabled: inspectionPlanVersionId !== null,
    queryFn: ({ signal }) => {
      if (inspectionPlanVersionId === null) {
        throw new Error('버전을 고르기 전에는 검사 항목을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
          params: { path: { inspectionPlanVersionId } },
          signal,
        }),
      );
    },
  });

  return {
    items: specs.data?.items ?? NO_SPECS,
    truncated: false,
    isError: specs.isError,
    isLoading: inspectionPlanVersionId !== null && specs.isPending,
  };
};

export const useUomCodeById = (): Map<number, string> => {
  const { client } = useApiClient();

  const uoms = useQuery({
    queryKey: ['lookups', 'uoms'] as const,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  return new Map((uoms.data?.items ?? []).map((uom) => [uom.uomId, uom.uomCode]));
};

export interface ObservationListResponse {
  items: CollectionChannelObservation[];
  totalCount?: number;
}

export const observationKeys = {
  all: ['collection-channel-observations'] as const,
  list: (equipmentId: number, unmappedOnly: boolean) =>
    ['collection-channel-observations', equipmentId, unmappedOnly] as const,
};

export const useObservations = (
  equipmentId: number | null,
  unmappedOnly: boolean,
): UseQueryResult<ObservationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: observationKeys.list(equipmentId ?? 0, unmappedOnly),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 수신 신호를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/collection-channels/observations', {
          params: {
            query: { equipmentId, ...(unmappedOnly ? { unmappedOnly: true } : {}) },
          },
          signal,
        }),
      );
    },
  });
};

type ScopeEntry = CodeOption & { plantId?: number };

const useScopeLookup = (
  key: string,
  path: '/mdm/processes',
  toEntry: (row: never) => ScopeEntry,
): { entries: ScopeEntry[]; truncated: boolean; isError: boolean } => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['lookups', key] as const,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET(path, { params: { query: { includeInactive: true } }, signal })),
  });

  const data = query.data;

  return {
    entries: data?.items.map((row) => toEntry(row as never)) ?? NO_SCOPE_ENTRIES,
    truncated: data !== undefined && data.page.total > data.items.length,
    isError: query.isError,
  };
};

const NO_SCOPE_ENTRIES: ScopeEntry[] = [];

export const useScopeProcessLookup = () =>
  useScopeLookup(
    'processes',
    '/mdm/processes',
    (row: { processId: number; processCode: string; processName: string; plantId?: number }) => ({
      value: String(row.processId),
      label: `${row.processCode} · ${row.processName}`,
      plantId: row.plantId,
    }),
  );
