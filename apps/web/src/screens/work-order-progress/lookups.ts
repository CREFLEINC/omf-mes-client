import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export interface NameLookup {
  labelOf: (id: number | string | undefined) => string;
  options: { value: string; label: string }[];
  isPending: boolean;
  isError: boolean;
  isTruncated: boolean;
}

export const NAME_UNKNOWN = messages.workOrderProgress.nameUnknown;

interface LookupPage {
  entries: { value: string; label: string; optionLabel?: string; plantId?: number }[];
  total: number;
}

const toLookup = (
  page: LookupPage | undefined,
  isPending: boolean,
  isError: boolean,
): NameLookup => {
  const entries = page?.entries ?? [];
  const byValue = new Map(entries.map((entry) => [entry.value, entry.label]));

  return {
    labelOf: (id) => {
      if (id === undefined) return NAME_UNKNOWN;

      return byValue.get(String(id)) ?? NAME_UNKNOWN;
    },
    options: entries.map(({ value, label, optionLabel }) => ({
      value,
      label: optionLabel ?? label,
    })),
    isPending,
    isError,
    isTruncated: page !== undefined && page.total > entries.length,
  };
};

export interface ItemNameLookup {
  labelOf: (id: number | string | undefined) => string;
  specOf: (id: number | string | undefined) => string | null;
  isPending: boolean;
  isError: boolean;
}

export const useItemNames = (itemIds: readonly number[]): ItemNameLookup => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: ['work-order-progress', 'item-name', itemId] as const,
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });

  const byId = new Map(
    results.flatMap((result, index) => {
      const itemId = uniqueIds[index];
      const item = result.data?.item;

      return itemId === undefined || item === undefined
        ? []
        : [
            [
              String(itemId),
              {
                label: `${item.itemCode} · ${masterName(item, item.itemName)}`,
                spec: item.erpSpec?.trim() ?? '',
              },
            ] as const,
          ];
    }),
  );

  return {
    labelOf: (id) =>
      id === undefined ? NAME_UNKNOWN : (byId.get(String(id))?.label ?? NAME_UNKNOWN),
    specOf: (id) => {
      const spec = id === undefined ? undefined : byId.get(String(id))?.spec;
      if (spec === undefined) return NAME_UNKNOWN;

      return spec === '' ? null : spec;
    },
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
  };
};

const useProductionLinePage = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['work-order-progress', 'production-lines'] as const,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/production-lines', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      );

      return {
        entries: data.items.map((line) => ({
          value: String(line.productionLineId),
          label: `${line.lineCode} · ${line.lineName}`,
          optionLabel: line.lineName,
          plantId: line.plantId,
        })),
        total: data.page.total,
      };
    },
  });
};

export const useProductionLineLookup = (): NameLookup => {
  const query = useProductionLinePage();
  const inCurrentPlant = useCurrentPlantFilter();

  const lookup = toLookup(query.data, query.isPending, query.isError);
  return {
    ...lookup,
    options: (query.data?.entries ?? [])
      .filter((entry) => inCurrentPlant(entry.plantId))
      .map(({ value, label, optionLabel }) => ({ value, label: optionLabel ?? label })),
  };
};

export const useProductionLinePlants = (): ReadonlyMap<string, number> => {
  const { data } = useProductionLinePage();

  return useMemo(
    () =>
      new Map(
        (data?.entries ?? []).flatMap((entry) =>
          entry.plantId === undefined ? [] : [[entry.value, entry.plantId] as const],
        ),
      ),
    [data],
  );
};

export const useShiftLookup = (): NameLookup => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['work-order-progress', 'shifts'] as const,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/shifts', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      );

      return {
        entries: data.items.map((shift) => ({
          value: String(shift.shiftId),
          label: shift.shiftName,
        })),
        total: data.page.total,
      };
    },
  });

  return toLookup(query.data, query.isPending, query.isError);
};

export const useProcessLookup = (): NameLookup => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();

  const query = useQuery({
    queryKey: ['work-order-progress', 'processes'] as const,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      );

      return {
        entries: data.items.map((process) => ({
          value: String(process.processId),
          label: process.processName,
          plantId: process.plantId,
        })),
        total: data.page.total,
      };
    },
  });

  const lookup = toLookup(query.data, query.isPending, query.isError);
  return {
    ...lookup,
    options: (query.data?.entries ?? [])
      .filter((entry) => inCurrentPlant(entry.plantId))
      .map(({ value, label }) => ({ value, label })),
  };
};
