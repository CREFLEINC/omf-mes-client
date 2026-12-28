import { readEveryPage } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { masterName } from './master-name';
import { runRequest } from './request';

export interface CodeValue {
  code: string;
  name: string;
}

const CODE_VALUE_PAGE_SIZE = 200;

export const codeValueKeys = {
  group: (group: string) => ['code-values', group] as const,
};

export const LOT_HOLD_REASON = 'LOT_HOLD_REASON';

export const useCodeValues = (group: string): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.group(group),
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: group, page, size: CODE_VALUE_PAGE_SIZE } },
            signal,
          }),
        ),
      );

      return rows
        .filter((value) => value.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((value) => ({ code: value.code, name: masterName(value, value.codeName) }));
    },
  });
};

export const displayNameOf = (codes: { code: string; name: string }[], code: string): string =>
  codes.find((each) => each.code === code)?.name ?? code;
