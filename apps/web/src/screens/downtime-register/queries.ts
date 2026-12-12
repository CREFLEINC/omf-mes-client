import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { plantToday } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import {
  isOngoing,
  toBreakdownView,
  toDowntimeView,
  type BreakdownView,
  type DowntimeView,
} from './types';

type Client = ApiClient['client'];

export const downtimeRegisterKeys = {
  all: ['downtime-register'] as const,
  ongoing: (equipmentId: number) => ['downtime-register', 'ongoing', equipmentId] as const,
  today: (equipmentId: number, day: string) =>
    ['downtime-register', 'today', equipmentId, day] as const,
  todaySummary: (equipmentId: number, day: string) =>
    ['downtime-register', 'today-summary', equipmentId, day] as const,
  openBreakdowns: (equipmentId: number) =>
    ['downtime-register', 'open-breakdowns', equipmentId] as const,
  reasonOptions: ['downtime-register', 'reason-options'] as const,
};

const DOWNTIME_REASON_GROUP_CODE = 'DOWNTIME_REASON';

const REASON_OPTION_SIZE = 100;

export const toLocalDay = (at: Date): string => plantToday(at);

const fetchOngoing = async (client: Client, equipmentId: number): Promise<DowntimeView[]> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/downtimes', {
      params: { query: { equipmentId, openOnly: true } },
    }),
  );

  return data.items.map(toDowntimeView).filter(isOngoing);
};

const fetchToday = async (
  client: Client,
  equipmentId: number,
  day: string,
): Promise<DowntimeView[]> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/downtimes', {
      params: { query: { equipmentId, startedFrom: day, startedTo: day } },
    }),
  );

  return data.items.map(toDowntimeView);
};

const fetchTodayMinutes = async (
  client: Client,
  equipmentId: number,
  day: string,
): Promise<number> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/downtimes/summary', {
      params: { query: { equipmentId, startedFrom: day, startedTo: day } },
    }),
  );

  return data.actualDowntimeMinutes;
};

const fetchOpenBreakdowns = async (
  client: Client,
  equipmentId: number,
): Promise<BreakdownView[]> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/breakdowns', {
      params: { query: { equipmentId, openOnly: true } },
    }),
  );

  return data.items.map(toBreakdownView);
};

export interface OngoingResult {
  downtime: DowntimeView | null;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export const useOngoingDowntime = (equipmentId: number | null): OngoingResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: downtimeRegisterKeys.ongoing(equipmentId ?? 0),
    enabled: equipmentId !== null,
    queryFn: () => {
      if (equipmentId === null) {
        throw new Error('설비를 모르면 진행 중 비가동을 조회하지 않습니다.');
      }

      return fetchOngoing(client, equipmentId);
    },
  });

  const earliest = [...(query.data ?? [])].sort((left, right) =>
    left.startedAt.localeCompare(right.startedAt),
  )[0];

  return {
    downtime: earliest ?? null,
    isPending: equipmentId !== null && query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
  };
};

export interface TodayResult {
  downtimes: DowntimeView[];
  totalMinutes: number | null;
  isPending: boolean;
  isAsked: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export const useTodayDowntimes = (
  equipmentId: number | null,
  day: string,
  isOnline: boolean,
): TodayResult => {
  const { client } = useApiClient();

  const enabled = equipmentId !== null && isOnline;

  const list = useQuery({
    queryKey: downtimeRegisterKeys.today(equipmentId ?? 0, day),
    enabled,
    queryFn: () => {
      if (equipmentId === null) {
        throw new Error('설비를 모르면 오늘 비가동을 조회하지 않습니다.');
      }

      return fetchToday(client, equipmentId, day);
    },
  });

  const summary = useQuery({
    queryKey: downtimeRegisterKeys.todaySummary(equipmentId ?? 0, day),
    enabled,
    queryFn: () => {
      if (equipmentId === null) {
        throw new Error('설비를 모르면 오늘 집계를 조회하지 않습니다.');
      }

      return fetchTodayMinutes(client, equipmentId, day);
    },
  });

  return {
    downtimes: list.data ?? [],
    totalMinutes: summary.data ?? null,
    isPending: enabled && (list.isPending || summary.isPending),
    isAsked: enabled,
    isError: list.isError,
    error: list.error,
    refetch: () => {
      void list.refetch();
      void summary.refetch();
    },
  };
};

export interface OpenBreakdownsResult {
  breakdowns: BreakdownView[];
  isError: boolean;
}

export const useOpenBreakdowns = (
  equipmentId: number | null,
  isOnline: boolean,
): OpenBreakdownsResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: downtimeRegisterKeys.openBreakdowns(equipmentId ?? 0),
    enabled: equipmentId !== null && isOnline,
    queryFn: () => {
      if (equipmentId === null) {
        throw new Error('설비를 모르면 열린 고장을 조회하지 않습니다.');
      }

      return fetchOpenBreakdowns(client, equipmentId);
    },
  });

  return { breakdowns: query.data ?? [], isError: query.isError };
};

export interface ReasonOption {
  code: string;
  name: string;
}

export interface ReasonOptionsResult {
  options: ReasonOption[];
  isPending: boolean;
  isUnavailable: boolean;
  isError: boolean;
}

export const useReasonOptions = (): ReasonOptionsResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: downtimeRegisterKeys.reasonOptions,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: DOWNTIME_REASON_GROUP_CODE,
              size: REASON_OPTION_SIZE,
            },
          },
        }),
      );

      return data.items.map((item) => ({
        code: item.code,
        name: masterName(item, item.codeName),
      }));
    },
  });

  const options = query.data ?? [];

  return {
    options,
    isPending: query.isPending,
    isUnavailable: !query.isPending && options.length === 0,
    isError: query.isError,
  };
};
