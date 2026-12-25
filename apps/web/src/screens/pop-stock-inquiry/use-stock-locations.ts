import { useMemo, useState } from 'react';

import { buildZones, placesOf, type PlacedLocation } from '../pop-location-label/location-layout';
import { searchLocations } from '../pop-location-label/location-search';
import { useLocations } from '../pop-location-label/queries';
import { placesIn, scopeIn, WHOLE_WAREHOUSE } from '../pop-location-label/zone-tree';
import { useLocationStock, type Balance, type Location } from './queries';

export const LOCATION_STOCKS = ['all', 'stocked', 'empty'] as const;
export type LocationStockChoice = (typeof LOCATION_STOCKS)[number];

const ROWS_AT_ONCE = 200;

export const findLocations = (locations: readonly Location[], text: string): Location[] => {
  const exact = locations.filter(
    (each) => each.locationCode.toUpperCase() === text.trim().toUpperCase(),
  );

  return exact.length > 0 ? exact : searchLocations(locations, text);
};

export interface LocationStockRow {
  place: PlacedLocation;
  stock: Balance | null;
  isRackStart: boolean;
}

const isNotArrived = (balance: Balance): boolean =>
  balance.onHandQty === 0 && (balance.inTransitQty ?? 0) > 0;

export const locationStockRows = (
  places: readonly PlacedLocation[],
  balances: readonly Balance[],
  choice: LocationStockChoice,
): LocationStockRow[] => {
  const byLocation = new Map<number, Balance[]>();

  for (const balance of balances) {
    if (balance.locationId === null || balance.locationId === undefined) continue;
    if (isNotArrived(balance)) continue;
    const found = byLocation.get(balance.locationId);

    if (found === undefined) byLocation.set(balance.locationId, [balance]);
    else found.push(balance);
  }

  let lastRack: string | null = null;

  return places.flatMap((place) => {
    const stocks = byLocation.get(place.location.locationId) ?? [];

    if (stocks.length === 0 ? choice === 'stocked' : choice === 'empty') return [];
    const isNewRack = lastRack !== null && lastRack !== place.rack.key;
    lastRack = place.rack.key;

    return (stocks.length === 0 ? [null] : stocks).map((stock, index) => ({
      place,
      stock,
      isRackStart: isNewRack && index === 0,
    }));
  });
};

export const useStockLocations = ({
  warehouseId,
  qualityStatusCode,
  text,
}: {
  warehouseId: number | null;
  qualityStatusCode: string | null;
  text: string | null;
}) => {
  const query = useLocations(warehouseId, 'active', '');
  const stock = useLocationStock(warehouseId === null ? null : { warehouseId, qualityStatusCode });
  const [scope, setScope] = useState(WHOLE_WAREHOUSE);
  const [choice, setChoice] = useState<LocationStockChoice>('all');
  const [rowLimit, setRowLimit] = useState(ROWS_AT_ONCE);

  const zones = useMemo(() => {
    const { all = [], leaves = [] } = query.data ?? {};

    return buildZones(all, text === null ? leaves : findLocations(leaves, text));
  }, [query.data, text]);
  const places = useMemo(() => placesOf(zones), [zones]);
  const shownScope = scopeIn(places, scope);
  const rows = useMemo(
    () =>
      stock.data === undefined
        ? []
        : locationStockRows(placesIn(places, shownScope), stock.data, choice),
    [places, shownScope, choice, stock.data],
  );
  const locationCount = useMemo(
    () => new Set(rows.map(({ place }) => place.location.locationId)).size,
    [rows],
  );
  const lotCount = useMemo(
    () => new Set(rows.flatMap(({ stock }) => stock?.lotId ?? [])).size,
    [rows],
  );

  return {
    query,
    leaves: query.data?.leaves ?? [],
    zones,
    scope: shownScope,
    choice,
    rows,
    locationCount,
    lotCount,
    shownRows: rows.slice(0, rowLimit),
    isPending: query.isPending || stock.isPending,
    isError: query.isError || stock.isError,
    changeScope: (next: string): void => {
      setScope(next);
      setRowLimit(ROWS_AT_ONCE);
    },
    changeChoice: (next: LocationStockChoice): void => {
      setChoice(next);
      setRowLimit(ROWS_AT_ONCE);
    },
    restart: (): void => {
      setScope(WHOLE_WAREHOUSE);
      setRowLimit(ROWS_AT_ONCE);
    },
    loadMore: (): void => {
      if (rowLimit < rows.length) setRowLimit((limit) => limit + ROWS_AT_ONCE);
    },
    refetch: (): void => {
      void query.refetch();
      void stock.refetch();
    },
  };
};
