import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { SharedMasterReader } from '../../patterns/shared-master-list';

type Client = ApiClient['client'];

const LOT_STATUS_GROUP = 'LOT_STATUS';

export const lotStatusKeys = {
  labels: ['material-input-scan', 'lot-status-labels'] as const,
  fourMChangeTypes: ['material-input-scan', 'four-m-change-type-labels'] as const,
};

const FOUR_M_CHANGE_TYPE_GROUP = 'FOUR_M_CHANGE_TYPE';

const fetchCodeLabels = async (
  reader: SharedMasterReader,
  client: Client,
  group: string,
): Promise<Map<string, string>> => {
  const data = await fetchCodeValueList(reader, client, {
    codeGroupCode: group,
    includeInactive: true,
  });

  return new Map(
    data.items
      .filter((item) => item.codeName.trim() !== '')
      .map((item) => [item.code, codeValueName(group, item)]),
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
    queryFn: (context) => fetchCodeLabels(context, client, LOT_STATUS_GROUP),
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
    queryFn: (context) => fetchCodeLabels(context, client, FOUR_M_CHANGE_TYPE_GROUP),
  });

  return (code) => query.data?.get(code) ?? code;
};
