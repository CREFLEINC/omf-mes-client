import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { useApiClient } from './api-context';
import { fetchPlantList } from './plant-list';
import { runRequest } from './request';
import { useSession } from './session';

export const OA_PLANT_GROUP = 'INSPECTION_SHEET_PLANT';

export const OA_ONLY_PATHS: ReadonlySet<string> = new Set([
  '/master-data/inspection-sheet-template',
  '/quality/inspection-sheets',
]);

export type OaAccess = 'checking' | 'unknown' | 'oa' | 'not-oa';

interface Scope {
  businessUnitId: number;
  plantId?: number;
}

export const coversOaPlant = (
  scopes: readonly Scope[],
  plants: readonly { plantId: number; plantCode: string; businessUnitId?: number | null }[],
  oaCodes: ReadonlySet<string>,
): boolean =>
  plants
    .filter((plant) => oaCodes.has(plant.plantCode))
    .some(
      (plant) =>
        scopes.length === 0 ||
        scopes.some((scope) =>
          scope.plantId === undefined
            ? scope.businessUnitId === plant.businessUnitId
            : scope.plantId === plant.plantId,
        ),
    );

interface PlantRow {
  plantId: number;
  plantCode: string;
  plantName?: string;
  businessUnitId?: number | null;
  isActive?: boolean;
}

export const plantsInScope = <T extends PlantRow>(
  scopes: readonly Scope[],
  plants: readonly T[],
): T[] =>
  plants.filter(
    (plant) =>
      scopes.length === 0 ||
      scopes.some((scope) =>
        scope.plantId === undefined
          ? scope.businessUnitId === plant.businessUnitId
          : scope.plantId === plant.plantId,
      ),
  );

export const PLANTS_AND_OA_CODES_KEY = ['oa-access', 'plants-and-codes'] as const;

export const usePlantsAndOaCodes = () => {
  const { client } = useApiClient();
  const { session } = useSession();
  return useQuery({
    queryKey: PLANTS_AND_OA_CODES_KEY,
    enabled: session !== null && session !== undefined,
    staleTime: Infinity,
    queryFn: async (context) => {
      const { signal } = context;
      const [codes, plants] = await Promise.all([
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: OA_PLANT_GROUP, size: 100 } },
            signal,
          }),
        ),
        fetchPlantList(context, client, { includeInactive: false }),
      ]);
      return { codes: new Set(codes.items.map((item) => item.code)), plants: plants.items };
    },
  });
};

export type PlantMode = 'oa' | 'parts';

const plantModeKey = (userId: number): string => `omf-mes.shell.plant-mode.${userId}`;

const plantModeListeners = new Set<() => void>();

const readPlantMode = (userId: number): PlantMode => {
  try {
    return globalThis.localStorage.getItem(plantModeKey(userId)) === 'parts' ? 'parts' : 'oa';
  } catch {
    return 'oa';
  }
};

const subscribePlantMode = (listener: () => void): (() => void) => {
  plantModeListeners.add(listener);
  return () => {
    plantModeListeners.delete(listener);
  };
};

const memoryPlantMode = new Map<number, PlantMode>();

const writePlantMode = (userId: number, mode: PlantMode): void => {
  memoryPlantMode.set(userId, mode);
  try {
    globalThis.localStorage.setItem(plantModeKey(userId), mode);
  } catch {}
  plantModeListeners.forEach((listener) => {
    listener();
  });
};

export const coversBothPlantKinds = (
  scopes: readonly Scope[],
  plants: readonly PlantRow[],
  oaCodes: ReadonlySet<string>,
): boolean => {
  const scoped = plantsInScope(scopes, plants);
  return (
    scoped.some((plant) => oaCodes.has(plant.plantCode)) &&
    scoped.some((plant) => !oaCodes.has(plant.plantCode))
  );
};

export const usePlantMode = (): {
  mixed: boolean;
  mode: PlantMode;
  setMode: (mode: PlantMode) => void;
} => {
  const { session } = useSession();
  const lookup = usePlantsAndOaCodes();
  const userId = session?.userId ?? null;
  const mode = useSyncExternalStore(subscribePlantMode, () =>
    userId === null ? 'oa' : (memoryPlantMode.get(userId) ?? readPlantMode(userId)),
  );
  const mixed =
    session !== null &&
    session !== undefined &&
    lookup.data !== undefined &&
    coversBothPlantKinds(session.scopes, lookup.data.plants, lookup.data.codes);
  return {
    mixed,
    mode: mixed ? mode : 'oa',
    setMode: (next) => {
      if (userId !== null) writePlantMode(userId, next);
    },
  };
};

export const useOaAccess = (): OaAccess => {
  const { session } = useSession();
  const lookup = usePlantsAndOaCodes();
  const plantMode = usePlantMode();
  if (session === null || session === undefined) return 'unknown';
  if (lookup.isPending) return 'checking';
  if (lookup.data === undefined) return 'unknown';
  if (plantMode.mixed && plantMode.mode === 'parts') return 'not-oa';
  return coversOaPlant(session.scopes, lookup.data.plants, lookup.data.codes) ? 'oa' : 'not-oa';
};

export interface ScopedPlant {
  plantId: number;
  plantCode: string;
  plantName: string;
}

export const useScopedPlants = ():
  | { status: 'checking' }
  | { status: 'unknown' }
  | { status: 'ready'; oa: ScopedPlant[]; parts: ScopedPlant[] } => {
  const { session } = useSession();
  const lookup = usePlantsAndOaCodes();
  if (session === null || session === undefined) return { status: 'unknown' };
  if (lookup.isPending) return { status: 'checking' };
  if (lookup.data === undefined) return { status: 'unknown' };
  const { codes } = lookup.data;
  const scoped = plantsInScope(session.scopes, lookup.data.plants).map((plant) => ({
    plantId: plant.plantId,
    plantCode: plant.plantCode,
    plantName: plant.plantName,
  }));
  return {
    status: 'ready',
    oa: scoped.filter((plant) => codes.has(plant.plantCode)),
    parts: scoped.filter((plant) => !codes.has(plant.plantCode)),
  };
};

export const scopeBusinessUnitIds = (
  scopes: readonly Scope[],
  plants: readonly { plantCode: string; businessUnitId?: number | null }[],
  oaCodes: ReadonlySet<string>,
): number[] => {
  if (scopes.length > 0) return [...new Set(scopes.map((scope) => scope.businessUnitId))];
  const ids = plants
    .filter((plant) => oaCodes.has(plant.plantCode))
    .map((plant) => plant.businessUnitId)
    .filter((id): id is number => typeof id === 'number');
  return [...new Set(ids)];
};

export const useScopeBusinessUnitIds = (): number[] => {
  const { session } = useSession();
  const lookup = usePlantsAndOaCodes();
  if (session === null || session === undefined) return [];
  if (session.scopes.length === 0 && lookup.data === undefined) return [];
  return scopeBusinessUnitIds(
    session.scopes,
    lookup.data?.plants ?? [],
    lookup.data?.codes ?? new Set<string>(),
  );
};
