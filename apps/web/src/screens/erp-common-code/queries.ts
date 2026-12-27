import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { isErpCodeGroup } from './erp-groups';

export type CodeGroup = components['schemas']['CodeGroup'];
export type CodeValue = components['schemas']['CodeValue'];
export type PageMeta = components['schemas']['PageMeta'];

export interface CodeValueListResult {
  items: CodeValue[];
  page: PageMeta;
}

export interface CodeValueListQuery {
  codeGroupCode: string;
  q?: string;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const erpCodeKeys = {
  all: ['erp-common-code'] as const,
  groups: ['erp-common-code', 'groups'] as const,
  values: (query: CodeValueListQuery) => ['erp-common-code', 'values', query] as const,
};

const GROUP_PAGE_SIZE = 200;
const MAX_GROUP_PAGES = 20;

export const useErpCodeGroups = (): UseQueryResult<CodeGroup[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpCodeKeys.groups,
    queryFn: async ({ signal }) => {
      const collected: CodeGroup[] = [];

      for (let page = 1; page <= MAX_GROUP_PAGES; page += 1) {
        const data = await runRequest(() =>
          client.GET('/mdm/code-groups', {
            params: {
              query: {
                includeInactive: true,
                size: GROUP_PAGE_SIZE,
                ...(page > 1 ? { page } : {}),
              },
            },
            signal,
          }),
        );
        collected.push(...data.items);
        if (data.items.length === 0 || collected.length >= data.page.total) break;
      }

      return collected
        .filter((group) => isErpCodeGroup(group.groupCode))
        .sort((a, b) => a.groupCode.localeCompare(b.groupCode));
    },
  });
};

export const useCodeValues = (
  query: CodeValueListQuery | null,
): UseQueryResult<CodeValueListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpCodeKeys.values(query ?? { codeGroupCode: '' }),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('그룹을 고르기 전에는 코드값을 조회하지 않습니다.');
      }

      return runRequest(() => client.GET('/mdm/code-values', { params: { query }, signal }));
    },
  });
};
