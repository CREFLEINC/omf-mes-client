import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import { nextCalendarCode } from './calendar-code';
import type { CalendarFilters, WorkCalendar } from './types';

type PageMeta = components['schemas']['PageMeta'];
type WorkCalendarDetailResponse = components['schemas']['WorkCalendarDetailResponse'];
type WorkCalendarDayList = components['schemas']['WorkCalendarDayList'];

export interface CalendarListResponse {
  items: WorkCalendar[];
  page: PageMeta;
}

export const calendarKeys = {
  all: ['work-calendars'] as const,
  list: (filters: CalendarFilters) => ['work-calendars', 'list', filters] as const,
  detail: (workCalendarId: number) => ['work-calendars', 'detail', workCalendarId] as const,
};

export const calendarDetailPath = (workCalendarId: number): string =>
  `/mdm/work-calendars/${String(workCalendarId)}`;

export const useCalendarList = (filters: CalendarFilters): UseQueryResult<CalendarListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: calendarKeys.list(filters),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/work-calendars', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              includeInactive: filters.includeInactive,
            },
          },
          signal,
        }),
      ),
  });
};

const CODE_SCAN_SIZE = 200;

export const useNextCalendarCode = (base: string | null): string | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [...calendarKeys.all, 'next-code', base] as const,
    enabled: base !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/work-calendars', {
          params: { query: { q: base ?? '', includeInactive: true, size: CODE_SCAN_SIZE } },
          signal,
        }),
      ),
  });
  const data = query.data;

  if (base === null || data === undefined || isTruncated(data.page, data.items.length)) return null;

  return nextCalendarCode(
    base,
    data.items.map((item) => item.calendarCode),
  );
};

export const calendarDayKeys = {
  all: ['work-calendar-days'] as const,
  ofCalendar: (workCalendarId: number, from: string, to: string) =>
    ['work-calendar-days', workCalendarId, from, to] as const,
};

export const useCalendarDays = (
  workCalendarId: number | null,
  range: { from: string; to: string },
): UseQueryResult<WorkCalendarDayList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: calendarDayKeys.ofCalendar(workCalendarId ?? 0, range.from, range.to),
    enabled: workCalendarId !== null,
    queryFn: ({ signal }) => {
      if (workCalendarId === null) {
        throw new Error('캘린더를 고르기 전에는 일자를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/work-calendars/{workCalendarId}/days', {
          params: { path: { workCalendarId }, query: { from: range.from, to: range.to } },
          signal,
        }),
      );
    },
  });
};

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const useCalendarDetail = (
  workCalendarId: number | null,
): UseQueryResult<WorkCalendarDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: calendarKeys.detail(workCalendarId ?? 0),
    enabled: workCalendarId !== null,
    queryFn: ({ signal }) => {
      if (workCalendarId === null) {
        throw new Error('캘린더를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/work-calendars/{workCalendarId}', {
          params: { path: { workCalendarId } },
          signal,
        }),
      );
    },
  });
};

type WorkCalendarApplication = components['schemas']['WorkCalendarApplication'];

export const applicationKeys = {
  all: ['work-calendar-applications'] as const,
  ofCalendar: (workCalendarId: number) =>
    ['work-calendar-applications', 'calendar', workCalendarId] as const,
  ofPlant: (plantId: number | null) => ['work-calendar-applications', 'plant', plantId] as const,
  ofType: (targetTypeCode: string) =>
    ['work-calendar-applications', 'type', targetTypeCode] as const,
};

export interface ApplicationListResponse {
  items: WorkCalendarApplication[];
  page: PageMeta;
}

export const useCalendarApplications = (
  workCalendarId: number | null,
): UseQueryResult<ApplicationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: applicationKeys.ofCalendar(workCalendarId ?? 0),
    enabled: workCalendarId !== null,
    queryFn: ({ signal }) => {
      if (workCalendarId === null) {
        throw new Error('캘린더를 고르기 전에는 적용 대상을 조회하지 않습니다.');
      }

      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/work-calendar-applications', {
            params: { query: { workCalendarId, page, size } },
            signal,
          }),
        ),
      );
    },
  });
};

export const usePlantApplications = (): UseQueryResult<ApplicationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: applicationKeys.ofType('PLANT'),
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/work-calendar-applications', {
            params: { query: { targetTypeCode: 'PLANT', page, size } },
            signal,
          }),
        ),
      ),
  });
};

const APPLICATION_PAGE_SIZE = 200;

const usePlantScopedApplications = (
  plantId: number | null,
  enabled: boolean,
): UseQueryResult<ApplicationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: applicationKeys.ofPlant(plantId),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/work-calendar-applications', {
          params: {
            query: { ...(plantId === null ? {} : { plantId }), size: APPLICATION_PAGE_SIZE },
          },
          signal,
        }),
      ),
  });
};

export const useOtherPlantCalendarIds = (
  plantId: number | null,
): { isPending: boolean; ids: ReadonlySet<number> } => {
  const all = usePlantScopedApplications(null, plantId !== null);
  const mine = usePlantScopedApplications(plantId, plantId !== null);
  const isPending = plantId !== null && (all.isPending || mine.isPending);

  if (
    all.data === undefined ||
    mine.data === undefined ||
    all.data.page.total > all.data.items.length
  ) {
    return { isPending, ids: NO_CALENDAR_IDS };
  }
  const kept = new Set(mine.data.items.map((item) => item.workCalendarId));
  return {
    isPending,
    ids: new Set(all.data.items.map((item) => item.workCalendarId).filter((id) => !kept.has(id))),
  };
};

const NO_CALENDAR_IDS: ReadonlySet<number> = new Set();

export interface TargetOption {
  value: string;
  label: string;
}

const NO_TARGETS: TargetOption[] = [];

export const usePlantTargets = (): TargetOption[] => {
  const { client } = useApiClient();

  const plants = useQuery({
    queryKey: ['lookups', 'plants'] as const,
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: true }),
  });

  return (
    plants.data?.items.map((item) => ({
      value: String(item.plantId),
      label: item.plantName,
    })) ?? NO_TARGETS
  );
};

export const useEquipmentGroupTargets = (
  enabled: boolean,
  plantId: number | null = null,
): TargetOption[] => {
  const { client } = useApiClient();

  const lines = useQuery({
    queryKey: ['lookups', 'production-lines', plantId] as const,
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/production-lines', {
            params: {
              query: {
                ...(plantId === null ? {} : { plantId }),
                includeInactive: true,
                page,
                size,
              },
            },
            signal,
          }),
        ),
      ),
  });

  return (
    lines.data?.items.map((item) => ({
      value: String(item.productionLineId),
      label: item.lineName,
    })) ?? NO_TARGETS
  );
};

type WorkCalendarEffectiveResponse = components['schemas']['WorkCalendarEffectiveResponse'];

export const EFFECTIVE_CALENDAR_KEY = ['work-calendar-effective'] as const;

export const useEffectiveCalendar = (
  equipmentId: number | null,
): UseQueryResult<WorkCalendarEffectiveResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...EFFECTIVE_CALENDAR_KEY, equipmentId ?? 0] as const,
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 고르기 전에는 해석을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/work-calendar-applications/effective', {
          params: { query: { equipmentId } },
          signal,
        }),
      );
    },
  });
};

export const useEquipmentTargets = (
  enabled: boolean,
  plantId: number | null = null,
): TargetOption[] => {
  const { client } = useApiClient();

  const equipments = useQuery({
    queryKey: ['lookups', 'equipments', plantId] as const,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/equipments', {
          params: { query: plantId === null ? {} : { plantId } },
          signal,
        }),
      ),
  });

  return (
    equipments.data?.items.map((item) => ({
      value: String(item.equipmentId),
      label: item.equipmentName,
    })) ?? NO_TARGETS
  );
};
