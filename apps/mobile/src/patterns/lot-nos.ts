import { getLot } from '@omf-mes/api-client';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { packageUnitOf, type PackageUnit } from './package-qty';
import type { ReferenceResolver } from './reference';
import { runRequest } from './request';

type Client = ReturnType<typeof useApiClient>['client'];

const lotNoKey = (lotId: number) => ['lot-no', lotId] as const;

interface LotFacts {
  lotNo: string;
  unit: PackageUnit | null;
}

const fetchLotFacts = async (client: Client, lotId: number): Promise<LotFacts> => {
  const { lot } = await runRequest(() => getLot(client, lotId));

  return { lotNo: lot.lotNo, unit: packageUnitOf(lot.package) };
};

const useLotFacts = (lotIds: readonly number[]) => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: lotNoKey(lotId),
      queryFn: () => fetchLotFacts(client, lotId),
    })),
  });
};

export const useLotPackages = (lots: readonly number[]): ReadonlyMap<number, PackageUnit> => {
  const lotIds = [...new Set(lots)];
  const results = useLotFacts(lotIds);

  return new Map(
    lotIds.flatMap((lotId, index) => {
      const unit = results[index]?.data?.unit ?? null;

      return unit === null ? [] : [[lotId, unit] as const];
    }),
  );
};

export const useLotNos = (lots: readonly number[]): ReferenceResolver => {
  const lotIds = [...new Set(lots)];
  const results = useLotFacts(lotIds);

  const byId = new Map(lotIds.map((lotId, index) => [lotId, results[index]] as const));

  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const result = byId.get(id);

    if (result === undefined) {
      return { kind: 'unknown' };
    }

    if (result.isError) {
      return { kind: 'failed' };
    }

    return result.data === undefined
      ? { kind: 'loading' }
      : { kind: 'named', label: result.data.lotNo };
  };
};
