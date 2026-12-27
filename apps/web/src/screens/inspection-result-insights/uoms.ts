import { getItem } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import type { InspectionInsightFilters } from './filters';
import { useInspectionResults } from './queries';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export const useItemUomCode = (itemId: string): string | null => {
  const { client } = useApiClient();
  const id = Number(itemId);
  const hasItem = itemId !== '' && Number.isSafeInteger(id) && id > 0;
  const item = useQuery({
    queryKey: ['inspection-result-insights', 'item', id],
    enabled: hasItem,
    queryFn: () => runRequest(() => getItem(client, id)),
  });
  const uomCodeOf = useUomCodeOf(hasItem);

  if (!hasItem || item.data === undefined) return null;
  return uomCodeOf(item.data.item.baseUomId);
};

export const useUomCodeOf = (isEnabled = true): ((uomId: number | undefined) => string | null) => {
  const { client } = useApiClient();
  const uoms = useQuery({
    queryKey: ['inspection-result-insights', 'uoms'],
    enabled: isEnabled,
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

  return (uomId) => (uomId === undefined ? null : (uoms.data?.get(uomId) ?? null));
};

const UNIFORM_SAMPLE_SIZE = 100;

export const usePopulationUomCode = (
  filters: InspectionInsightFilters,
  isEnabled: boolean,
): string | null => {
  const itemUnit = useItemUomCode(filters.itemId);
  const sample = useInspectionResults(
    filters,
    'inspectedAt,desc',
    1,
    isEnabled && filters.itemId === '' && filters.lotNo.trim() === '',
    undefined,
    UNIFORM_SAMPLE_SIZE,
  );
  const uomCodeOf = useUomCodeOf((sample.data?.items.length ?? 0) > 0);
  if (itemUnit !== null) return itemUnit;
  const data = sample.data;
  if (data === undefined || data.items.length === 0 || data.page.total > data.items.length)
    return null;
  const units = new Set(data.items.map((item) => item.uomId));
  return units.size === 1 ? uomCodeOf([...units][0]) : null;
};
