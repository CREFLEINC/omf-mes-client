import { getLot } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot, lotKeys, type ScannedLot } from '../../patterns/lots';
import { packageUnitOf, type PackageUnit } from '../../patterns/package-qty';
import { runRequest } from '../../patterns/request';
import type { PickingLine } from './picking';

export const useLinePackages = (lines: readonly PickingLine[]): Map<number, PackageUnit> => {
  const { client } = useApiClient();
  const coded = lines.filter(
    (line): line is PickingLine & { lotNo: string } =>
      typeof line.lotNo === 'string' && line.lotNo !== '',
  );
  const results = useQueries({
    queries: coded.map((line) => ({
      queryKey: lotKeys.scanned(line.lotNo),
      queryFn: async (): Promise<ScannedLot> => {
        const { lotId } = line;

        return lotId === null
          ? findLot(client, line.lotNo)
          : (await runRequest(() => getLot(client, lotId))).lot;
      },
      retry: false,
    })),
  });

  const units = new Map<number, PackageUnit>();
  coded.forEach((line, index) => {
    const unit = packageUnitOf(results[index]?.data?.package);
    if (unit !== null) units.set(line.pickingLineId, unit);
  });

  return units;
};

const NO_PACKAGES: ReadonlyMap<number, PackageUnit> = new Map();

export const useStockPackages = (
  warehouseId: number | null,
  items: readonly number[],
): ReadonlyMap<number, PackageUnit> => {
  const { client } = useApiClient();
  const itemIds = [...new Set(items)];

  const packages = useQuery({
    queryKey: ['item-stock-packages', warehouseId, itemIds],
    enabled: warehouseId !== null && itemIds.length > 0,
    queryFn: async (): Promise<ReadonlyMap<number, PackageUnit>> => {
      if (warehouseId === null) return NO_PACKAGES;

      const stocks = await Promise.allSettled(
        itemIds.map(async (itemId) => {
          const { items: found } = await runRequest(() =>
            client.GET('/inventory/balances', {
              params: { query: { itemId, warehouseId, groupBy: 'LOT', size: 1 } },
            }),
          );

          return { itemId, lotId: found[0]?.lotId ?? null };
        }),
      );
      const units = await Promise.allSettled(
        stocks.map(async (stock) => {
          if (stock.status === 'rejected' || stock.value.lotId === null) return null;
          const { itemId, lotId } = stock.value;
          const unit = packageUnitOf((await runRequest(() => getLot(client, lotId))).lot.package);

          return unit === null ? null : ([itemId, unit] as const);
        }),
      );

      return new Map(
        units.flatMap((unit) =>
          unit.status === 'rejected' || unit.value === null ? [] : [unit.value],
        ),
      );
    },
    retry: false,
  });

  return packages.data ?? NO_PACKAGES;
};
