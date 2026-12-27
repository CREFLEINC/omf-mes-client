import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { CodeValueOption } from './options';
import { localName } from '../../patterns/master-name';

export const CODE_GROUPS = {
  itemType: 'ITEM_TYPE',
  masterVersionStatus: 'MASTER_VERSION_STATUS',
  mesCategory: 'MES_CATEGORY',
} as const;

type CodeGroup = (typeof CODE_GROUPS)[keyof typeof CODE_GROUPS];

export const codeValueKeys = {
  all: ['item-extended-attrs-code-values'] as const,
  group: (codeGroupCode: CodeGroup, includeInactive: boolean) =>
    ['item-extended-attrs-code-values', codeGroupCode, includeInactive] as const,
};

const CODE_VALUE_SIZE = 100;

export interface CodeValueQueryOptions {
  enabled?: boolean;
  includeInactive?: boolean;
}

export const useCodeValueOptions = (
  codeGroupCode: CodeGroup,
  { enabled = true, includeInactive = false }: CodeValueQueryOptions = {},
): UseQueryResult<CodeValueOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.group(codeGroupCode, includeInactive),
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode,
              size: CODE_VALUE_SIZE,
              ...(includeInactive ? { includeInactive: true } : {}),
            },
          },
          signal,
        }),
      );

      return data.items.map((item) => ({
        code: item.code,
        codeName: localName(item.codeName, item.nameVi),
      }));
    },
  });
};
