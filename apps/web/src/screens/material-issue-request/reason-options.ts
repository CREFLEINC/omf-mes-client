import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { EMPTY_ENTRIES, type LookupResult } from './lookups';
import { localName } from '../../patterns/master-name';

export const MATERIAL_ISSUE_REQUEST_REASON_GROUP_CODE = 'MATERIAL_ISSUE_REQUEST_REASON';

export const REASON_OPTION_SIZE = 100;

export const reasonLookupKeys = {
  reasons: ['material-issue-request-lookups', 'reasons'] as const,
};

export const useReasonOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: reasonLookupKeys.reasons,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: MATERIAL_ISSUE_REQUEST_REASON_GROUP_CODE,
              includeInactive: false,
              size: REASON_OPTION_SIZE,
            },
          },
          signal,
        }),
      );

      return [...data.items]
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((item) => ({
          value: item.code,
          label: localName(item.codeName, item.nameVi),
          isActive: item.isActive,
        }));
    },
  });

  return {
    entries: query.data ?? EMPTY_ENTRIES,
    truncated: false,
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
