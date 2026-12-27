import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

const FOUR_M_CHANGE_TYPE = 'FOUR_M_CHANGE_TYPE';

const changeTypesKey = ['four-m-inputs', 'change-types'] as const;

export const useFourMChangeTypeLabel = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const changeTypes = useQuery({
    queryKey: changeTypesKey,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: FOUR_M_CHANGE_TYPE, includeInactive: true } },
          signal,
        }),
      ).then((page) => new Map(page.items.map((item) => [item.code, item.codeName]))),
  });
  return (code) => changeTypes.data?.get(code) ?? code;
};
