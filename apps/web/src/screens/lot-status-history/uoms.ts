import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export const useUomCodeOf = (): ((uomId: number | null) => string | null) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['lot-status-history', 'uoms'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', {
          params: { query: { includeInactive: true, size: 200 } },
          signal,
        }),
      );
      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });

  return (uomId) => (uomId === null ? null : (query.data?.get(uomId) ?? null));
};

export const withUom = (quantity: string, uomCode: string | null): string =>
  uomCode === null ? quantity : `${quantity} ${uomCode}`;
