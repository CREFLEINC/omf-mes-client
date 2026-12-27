import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import { NONCONFORMANCE_STATUS_CODE_GROUP, SEVERITY_CODE_GROUP } from './disposition-codes';
import type { PageMeta } from './types';

export interface DispositionLookup extends LookupSource {
  entries: LookupEntry[];
  truncated: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const toLookup = (
  data: { entries: LookupEntry[]; page: PageMeta } | undefined,
  isError: boolean,
  isLoading: boolean,
): DispositionLookup => ({
  entries: data?.entries ?? EMPTY_ENTRIES,
  truncated: data !== undefined && data.page.total > data.entries.length,
  isError,
  isLoading,
});

const nameOr = (value: string): string =>
  value.trim() === '' ? messages.common.reference.unknown : value;

const codeLabelOf = (
  group: string,
  value: {
    code: string;
    codeName: string;
    nameKo?: string | null;
    nameVi?: string | null;
  },
): string => codeValueName(group, { ...value, codeName: value.codeName.trim() || value.code });

const useCodeValueLookup = (group: string): DispositionLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['disposition-lookups', 'code-values', group],
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: group, includeInactive: true } },
          signal,
        }),
      );

      return {
        entries: [...data.items]
          .sort((left, right) => left.displayOrder - right.displayOrder)
          .map((value) => ({
            value: value.code,
            label: codeLabelOf(group, value),
            isActive: value.isActive,
          })),
        page: data.page,
      };
    },
  });

  return toLookup(query.data, query.isError, query.isPending);
};

export const useSeverityLookup = (): DispositionLookup => useCodeValueLookup(SEVERITY_CODE_GROUP);

export const useNonconformanceStatusLookup = (): DispositionLookup =>
  useCodeValueLookup(NONCONFORMANCE_STATUS_CODE_GROUP);

export const useItemLookup = (): DispositionLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['disposition-lookups', 'items'],
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/items', { params: { query: { includeInactive: true } }, signal }),
      );

      return {
        entries: data.items.map((item) => ({
          value: String(item.itemId),
          label: `${item.itemCode} · ${nameOr(item.itemName)}`,
          isActive: item.isActive,
        })),
        page: data.page,
      };
    },
  });

  return toLookup(query.data, query.isError, query.isPending);
};

export const useItemLookupFor = (
  itemIds: readonly (number | null | undefined)[],
): DispositionLookup => {
  const { client } = useApiClient();
  const base = useItemLookup();
  const known = new Set(base.entries.map((entry) => entry.value));
  const missing = base.isLoading
    ? []
    : [...new Set(itemIds.filter((id): id is number => typeof id === 'number' && id > 0))].filter(
        (id) => !known.has(String(id)),
      );
  const singles = useQueries({
    queries: missing.map((itemId) => ({
      queryKey: ['disposition-lookups', 'item', itemId] as const,
      queryFn: () => runRequest(() => getItem(client, itemId)),
      staleTime: 5 * 60_000,
    })),
  });
  const extra: LookupEntry[] = singles.flatMap((result) => {
    const item = result.data?.item;
    return item === undefined
      ? []
      : [
          {
            value: String(item.itemId),
            label: `${item.itemCode} · ${nameOr(item.itemName)}`, // ui-check-ignore: C-13 위 첫 쪽 목록과 같은 「코드 · 이름」 표기
            isActive: item.isActive,
          },
        ];
  });

  return extra.length === 0 ? base : { ...base, entries: [...base.entries, ...extra] };
};

export const useUomLookup = (): DispositionLookup => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['disposition-lookups', 'uoms'],
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);

      return {
        entries: data.items.map((uom) => ({
          value: String(uom.uomId),
          label: nameOr(uom.uomCode),
          isActive: uom.isActive,
        })),
        page: data.page,
      };
    },
  });

  return toLookup(query.data, query.isError, query.isPending);
};
