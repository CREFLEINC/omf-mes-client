import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type Client = ApiClient['client'];
type DowntimeResponse = components['schemas']['Downtime'];

export interface DowntimeView {
  downtimeId: number;
  equipmentId: number;
  reasonCode: string;
  reasonName: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  breakdownId: number | null;
  remarks: string | null;
}

export const isOngoing = (downtime: Pick<DowntimeView, 'endedAt'>): boolean =>
  downtime.endedAt === null;

export const toDowntimeView = (downtime: DowntimeResponse): DowntimeView => ({
  downtimeId: downtime.downtimeId,
  equipmentId: downtime.equipmentId,
  reasonCode: downtime.reasonCode,
  reasonName: downtime.reasonName ?? null,
  startedAt: downtime.startedAt,
  endedAt: downtime.endedAt ?? null,
  durationMinutes: downtime.durationMinutes ?? null,
  breakdownId: downtime.breakdownId ?? null,
  remarks: downtime.remarks ?? null,
});

export const ongoingDowntimeKey = (equipmentId: number) =>
  ['downtime-register', 'ongoing', equipmentId] as const;

const fetchOngoing = async (
  client: Client,
  equipmentId: number,
  signal?: AbortSignal,
): Promise<DowntimeView[]> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/downtimes', {
      params: { query: { equipmentId, openOnly: true } },
      signal,
    }),
  );

  return data.items.map(toDowntimeView).filter(isOngoing);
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
    queryKey: ongoingDowntimeKey(equipmentId ?? 0),
    enabled: equipmentId !== null,
    queryFn: ({ signal }) => {
      if (equipmentId === null) {
        throw new Error('설비를 모르면 진행 중 비가동을 조회하지 않습니다.');
      }

      return fetchOngoing(client, equipmentId, signal);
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
