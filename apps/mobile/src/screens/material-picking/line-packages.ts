import { getLot } from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';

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

export const useStockPackages = (
  keys: readonly { itemId: number; warehouseId: number }[],
): Map<number, PackageUnit> => {
  const { client } = useApiClient();
  const unique = [...new Map(keys.map((key) => [key.itemId, key])).values()];

  return useQueries({
    queries: unique.map(({ itemId, warehouseId }) => ({
      queryKey: ['item-stock-package', itemId, warehouseId],
      queryFn: async (): Promise<PackageUnit | null> => {
        const stock = await runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { itemId, warehouseId, groupBy: 'LOT', size: 1 } },
          }),
        );
        const lotId = stock.items[0]?.lotId;

        return lotId === null || lotId === undefined
          ? null
          : packageUnitOf((await runRequest(() => getLot(client, lotId))).lot.package);
      },
      retry: false,
    })),
    combine: (results) =>
      new Map(
        results.flatMap((result, index) => {
          const itemId = unique[index]?.itemId;

          return itemId === undefined || !result.data ? [] : [[itemId, result.data] as const];
        }),
      ),
  });
};
