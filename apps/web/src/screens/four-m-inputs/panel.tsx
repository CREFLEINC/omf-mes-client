import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';

const FOUR_M_CHANGE_TYPE = 'FOUR_M_CHANGE_TYPE';

const changeTypesKey = ['four-m-inputs', 'change-types'] as const;

export const useFourMChangeTypeLabel = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const changeTypes = useQuery({
    queryKey: changeTypesKey,
    queryFn: (context) =>
      fetchCodeValueList(context, client, {
        codeGroupCode: FOUR_M_CHANGE_TYPE,
        includeInactive: true,
      }).then((page) => new Map(page.items.map((item) => [item.code, item.codeName]))),
  });
  return (code) => changeTypes.data?.get(code) ?? code;
};
