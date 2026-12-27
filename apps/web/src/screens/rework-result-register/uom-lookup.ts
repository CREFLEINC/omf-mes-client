import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchUomList } from '../../patterns/uom-list';

export interface UomLookup {
  labelOf: (uomId: number | undefined) => string | null;
  decimalScaleOf: (uomId: number | undefined) => number;
}

export const useUomLookup = (): UomLookup => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['rework-result-register', 'uoms'] as const,
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);

      return new Map(
        data.items.map((uom) => [
          uom.uomId,
          { code: uom.uomCode, decimalScale: uom.decimalScale ?? 0 },
        ]),
      );
    },
  });

  return {
    labelOf: (uomId) => (uomId === undefined ? null : (query.data?.get(uomId)?.code ?? null)),
    decimalScaleOf: (uomId) =>
      uomId === undefined ? 0 : (query.data?.get(uomId)?.decimalScale ?? 0),
  };
};
