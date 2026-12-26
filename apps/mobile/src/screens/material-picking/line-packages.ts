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
