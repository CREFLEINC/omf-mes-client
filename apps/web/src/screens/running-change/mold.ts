import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export const moldKeys = {
  detail: (moldId: number) => ['running-change', 'mold', moldId] as const,
};

export interface CurrentMold {
  moldId: number;
  moldCode: string;
  moldName: string;
  currentShotCount: number;
  availableShotCount: number | null;
}

const fetchMold = async (
  client: Client,
  moldId: number,
  signal?: AbortSignal,
): Promise<CurrentMold> => {
  const data = await runRequest(() =>
    client.GET('/mdm/molds/{moldId}', { params: { path: { moldId } }, signal }),
  );

  return {
    moldId: data.mold.moldId,
    moldCode: data.mold.moldCode,
    moldName: data.mold.moldName,
    currentShotCount: data.mold.currentShotCount,
    availableShotCount: data.mold.availableShotCount ?? null,
  };
};

export const isShotCountExceeded = (mold: CurrentMold): boolean =>
  mold.availableShotCount !== null && mold.availableShotCount <= 0;

export interface CurrentMoldResult {
  mold: CurrentMold | null;
  isError: boolean;
}

export const useCurrentMold = (moldId: number | null): CurrentMoldResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: moldKeys.detail(moldId ?? 0),
    enabled: moldId !== null,
    queryFn: ({ signal }) => {
      if (moldId === null) {
        throw new Error('금형 번호를 모르면 조회하지 않습니다.');
      }

      return fetchMold(client, moldId, signal);
    },
  });

  return { mold: query.data ?? null, isError: query.isError };
};
