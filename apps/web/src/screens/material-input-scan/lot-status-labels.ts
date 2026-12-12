import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

const LOT_STATUS_GROUP = 'LOT_STATUS';

export const lotStatusKeys = {
  labels: ['material-input-scan', 'lot-status-labels'] as const,
  fourMChangeTypes: ['material-input-scan', 'four-m-change-type-labels'] as const,
};

const FOUR_M_CHANGE_TYPE_GROUP = 'FOUR_M_CHANGE_TYPE';

const fetchCodeLabels = async (client: Client, group: string): Promise<Map<string, string>> => {
  const data = await runRequest(() =>
    client.GET('/mdm/code-values', {
      params: { query: { codeGroupCode: group, includeInactive: true } },
    }),
  );

  return new Map(
    data.items
      .filter((item) => item.codeName.trim() !== '')
      .map((item) => [item.code, masterName(item, item.codeName)]),
  );
};

export interface LotStatusLabels {
  describe: (code: string) => string;
  isUnavailable: boolean;
}

export const useLotStatusLabels = (): LotStatusLabels => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lotStatusKeys.labels,
    queryFn: () => fetchCodeLabels(client, LOT_STATUS_GROUP),
  });

  const labels = query.data;

  return {
    describe: (code) => labels?.get(code) ?? code,
    isUnavailable: query.isError,
  };
};

export const useFourMChangeTypeLabels = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lotStatusKeys.fourMChangeTypes,
    queryFn: () => fetchCodeLabels(client, FOUR_M_CHANGE_TYPE_GROUP),
  });

  return (code) => query.data?.get(code) ?? code;
};
