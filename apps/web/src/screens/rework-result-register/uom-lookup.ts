import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export interface UomLookup {
  labelOf: (uomId: number | undefined) => string | null;
  decimalScaleOf: (uomId: number | undefined) => number;
}

const UOM_OPTION_SIZE = 100;

export const useUomLookup = (): UomLookup => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['rework-result-register', 'uoms'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', {
          params: { query: { includeInactive: true, size: UOM_OPTION_SIZE } },
          signal,
        }),
      );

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
