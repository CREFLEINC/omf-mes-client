import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { runRequest } from '../../patterns/request';
import type { LookupResult, ReferenceSource } from './lookups';
import type { LookupEntry, PageMeta } from './types';

type CodeGroupResponse = components['schemas']['CodeGroup'];

export const ADJUST_REASON_GROUP_CODE = 'INVENTORY_ADJUSTMENT_REASON';

export const findAdjustReasonGroup = (
  groups: readonly CodeGroupResponse[],
): CodeGroupResponse | null =>
  groups.find((group) => group.groupCode === ADJUST_REASON_GROUP_CODE) ?? null;

export const reasonLookupKeys = {
  group: ['stock-adjust-reasons', 'group'] as const,
  values: (codeGroupId: number) => ['stock-adjust-reasons', 'values', codeGroupId] as const,
};

const GROUP_QUERY = { q: ADJUST_REASON_GROUP_CODE, includeInactive: true } as const;

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const REASON_LABEL_JOIN = ' · ';

export const adjustReasonName = (lookup: ReferenceSource, code: string): string => {
  const label = lookup.entries.find((entry) => entry.value === code)?.label ?? '';
  const prefix = `${code}${REASON_LABEL_JOIN}`;
  const name = label.startsWith(prefix) ? label.slice(prefix.length).trim() : '';

  return name === '' ? code : name;
};

export const useAdjustReasonLookup = (): LookupResult => {
  const { client } = useApiClient();

  const groupQuery = useQuery({
    queryKey: reasonLookupKeys.group,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/mdm/code-groups', { params: { query: GROUP_QUERY }, signal })),
  });

  const groupId = groupQuery.isSuccess
    ? (findAdjustReasonGroup(groupQuery.data.items)?.codeGroupId ?? null)
    : null;

  const valueQuery = useQuery({
    queryKey: reasonLookupKeys.values(groupId ?? 0),
    enabled: groupId !== null,
    queryFn: (context) => {
      if (groupId === null) {
        throw new Error('조정 사유 코드 그룹을 찾기 전에는 코드값을 조회하지 않습니다.');
      }

      return fetchCodeValueList(context, client, { codeGroupId: groupId });
    },
  });

  const data = valueQuery.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: item.code,
        label: `${item.code}${REASON_LABEL_JOIN}${item.codeName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: groupQuery.isError || valueQuery.isError,
    isLoading: groupQuery.isPending || (groupId !== null && valueQuery.isPending),
    refetch: () => {
      void groupQuery.refetch();
      void valueQuery.refetch();
    },
  };
};
