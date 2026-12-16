import { useEffect, useMemo, useRef } from 'react';

import { usePlantsAndOaCodes, usePlantMode, plantsInScope } from './oa-access';
import { useSession } from './session';

export interface MasterDataPlantOption {
  value: string;
  label: string;
}

export interface MasterDataPlant {
  isChecking: boolean;
  plantIds: ReadonlySet<number> | null;
  plantId: string;
  picked: string;
  options: MasterDataPlantOption[] | null;
}

export const useMasterDataPlant = (requested = ''): MasterDataPlant => {
  const { session } = useSession();
  const lookup = usePlantsAndOaCodes();
  const { mixed, mode } = usePlantMode();

  const unrestricted = {
    isChecking: session !== null && session !== undefined && lookup.isPending,
    plantIds: null,
    plantId: requested,
    picked: requested,
    options: null,
  };
  if (session === null || session === undefined || lookup.data === undefined) return unrestricted;

  const { codes, plants } = lookup.data;
  const scoped = plantsInScope(session.scopes, plants).filter(
    (plant) => plant.isActive !== false && typeof plant.businessUnitId === 'number',
  );
  const mine = mixed
    ? scoped.filter((plant) => codes.has(plant.plantCode) === (mode === 'oa'))
    : scoped;
  if (mine.length === 0) return unrestricted;

  const options =
    mine.length === 1
      ? []
      : mine.map((plant) => ({ value: String(plant.plantId), label: plant.plantName }));
  const picked = options.some((option) => option.value === requested) ? requested : '';

  return {
    isChecking: false,
    plantIds: new Set(mine.map((plant) => plant.plantId)),
    plantId: picked === '' ? String(mine[0]!.plantId) : picked,
    picked,
    options,
  };
};

export const plantSelectOf = (
  plant: Pick<MasterDataPlant, 'options' | 'plantId'> | undefined,
  value: string,
  all: MasterDataPlantOption[],
): { options: MasterDataPlantOption[]; value: string } | null => {
  if (plant === undefined || plant.options === null) return { options: all, value };
  if (plant.options.length === 0) return null;
  return { options: plant.options, value: value === '' ? plant.plantId : value };
};

export const useOnMasterDataPlantChange = (plant: MasterDataPlant, onChange: () => void): void => {
  const decided = plant.plantIds === null ? null : [...plant.plantIds].join(',');
  const previous = useRef(decided);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    if (decided === null) return;
    const before = previous.current;
    previous.current = decided;
    if (before !== null && before !== decided) latest.current();
  }, [decided]);
};

export const useCurrentPlantFilter = (): ((plantId: number | null | undefined) => boolean) => {
  const { plantIds } = useMasterDataPlant();
  const key = plantIds === null ? '' : [...plantIds].join(',');

  return useMemo(() => {
    const allowed = key === '' ? null : new Set(key.split(',').map(Number));
    return (plantId) =>
      allowed === null || plantId === null || plantId === undefined || allowed.has(plantId);
  }, [key]);
};

export const inPlant =
  (plantId: number | null) =>
  (entry: { plantId?: number | null }): boolean =>
    plantId === null ||
    entry.plantId === undefined ||
    entry.plantId === null ||
    entry.plantId === plantId;

export const plantIdQuery = (plantId: string): { plantId?: number } =>
  plantId === '' ? {} : { plantId: Number(plantId) };
