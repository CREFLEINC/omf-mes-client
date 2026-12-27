import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';

const EMPTY_ENTRIES: LookupEntry[] = [];

export const useUomLookup = (): LookupSource => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['po-change-review-lookups', 'uoms'],
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);

      return data.items.map((uom) => ({
        value: String(uom.uomId),
        label: uom.uomCode.trim() === '' ? messages.common.reference.unknown : uom.uomCode,
        isActive: uom.isActive,
      }));
    },
  });

  return {
    entries: query.data ?? EMPTY_ENTRIES,
    isError: query.isError,
    isLoading: query.isPending,
  };
};

const EMPTY_NAMES = new Map<string, string>();

export const useWorkOrderStatusName = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['po-change-review-lookups', 'work-order-status'],
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: { codeGroupCode: 'WORK_ORDER_STATUS', includeInactive: true, size: 100 },
          },
          signal,
        }),
      );

      return new Map(
        data.items.map((value) => [value.code, codeValueName('WORK_ORDER_STATUS', value)]),
      );
    },
  });
  const names = query.data ?? EMPTY_NAMES;

  return (code) => names.get(code) ?? code;
};
