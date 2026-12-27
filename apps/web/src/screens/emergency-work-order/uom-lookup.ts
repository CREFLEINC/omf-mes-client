import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export interface UomLookup {
  labelOf: (uomId: number | undefined) => string;
  isPending: boolean;
}

export const UOM_UNKNOWN = messages.emergencyWorkOrder.uomUnknown;

export const useUomLookup = (): UomLookup => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['emergency-work-order', 'uoms'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } }, signal }),
      );

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });

  return {
    labelOf: (uomId) => {
      if (uomId === undefined) return UOM_UNKNOWN;

      return query.data?.get(uomId) ?? UOM_UNKNOWN;
    },
    isPending: query.isPending,
  };
};
