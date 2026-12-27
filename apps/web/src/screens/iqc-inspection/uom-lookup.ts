import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchUomList } from '../../patterns/uom-list';

export interface UomLookup {
  codeOf: (uomId: number | undefined) => string | null;
}

export const useUomLookup = (): UomLookup => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['iqc-inspection', 'uoms'] as const,
    queryFn: async (context) => {
      const data = await fetchUomList(context, client);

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
