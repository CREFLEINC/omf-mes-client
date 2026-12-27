import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchUomList } from '../../patterns/uom-list';

export const useUomCodeOf = (): ((uomId: number | null) => string | null) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['lot-status-history', 'uoms'] as const,
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);
      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });

  return (uomId) => (uomId === null ? null : (query.data?.get(uomId) ?? null));
};

export const withUom = (quantity: string, uomCode: string | null): string =>
  uomCode === null ? quantity : `${quantity} ${uomCode}`;
