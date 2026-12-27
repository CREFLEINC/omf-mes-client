import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export const UOM_PAGE_SIZE = 200;

export interface UomLookup {
  codeOf: (uomId: number | undefined) => string | null;
}

export const useUomLookup = (): UomLookup => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['oqc-inspection', 'uoms'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', {
          params: { query: { includeInactive: true, size: UOM_PAGE_SIZE } },
          signal,
        }),
      );

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
    retry: false,
    staleTime: Infinity,
  });

  return {
    codeOf: (uomId) => (uomId === undefined ? null : (query.data?.get(uomId) ?? null)),
  };
};

export const withUom = (value: string, code: string | null): string =>
  code === null ? value : `${value} ${code}`;
