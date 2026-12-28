import type { DirectRegistrationLot } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { locationMarkerLabel } from '../../patterns/location-label';
import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { ProductionSheetFields } from '../../patterns/label/production-sheet';
import type { MaterialLotLabelLot } from '../../patterns/material-lot-label-print';
import { runRequest } from '../../patterns/request';

export type { DirectRegistrationLot };

export type LabelState = 'UNPRINTED' | 'PRINTED';

export const PRINT_FAILED = 'FAILED';

export interface DirectLotFilter {
  warehouseId: number | null;
  locationId: number | null;
  batchNo: string | null;
}

export const NO_DIRECT_LOT_FILTER: DirectLotFilter = {
  warehouseId: null,
  locationId: null,
  batchNo: null,
};

export const directLotKeys = {
  all: ['stock-direct-registration-lots'] as const,
  list: (plantId: number | null, state: LabelState, filter: DirectLotFilter, isAll: boolean) =>
    [
      'stock-direct-registration-lots',
      plantId,
      state,
      filter.warehouseId,
      filter.locationId,
      filter.batchNo,
      isAll,
    ] as const,
};

export interface DirectLotList {
  items: DirectRegistrationLot[];
  unprintedCount: number;
  truncated: boolean;
}

export const PRINTED_RECENT = 200;

type Client = ReturnType<typeof useApiClient>['client'];

interface PageQuery {
  lotNo?: string;
  filter?: DirectLotFilter;
}

const filterQuery = (filter: DirectLotFilter | undefined) => ({
  ...(filter?.warehouseId == null ? {} : { warehouseId: filter.warehouseId }),
  ...(filter?.locationId == null ? {} : { locationId: filter.locationId }),
  ...(filter?.batchNo == null ? {} : { batchNo: filter.batchNo }),
});

const fetchPage = (
  client: Client,
  plantId: number,
  state: LabelState,
  page: number,
  size: number,
  { lotNo, filter }: PageQuery = {},
  signal?: AbortSignal,
) =>
  runRequest(() =>
    client.GET('/inventory/stock-direct-registration-lots', {
      params: {
        query: {
          plantId,
          labelState: state,
          page,
          size,
          ...(lotNo === undefined ? {} : { lotNo }),
          ...filterQuery(filter),
        },
      },
      signal,
    }),
  );

export const useDirectRegistrationLots = (
  plantId: number | null,
  state: LabelState,
  filter: DirectLotFilter,
  isAll = state === 'UNPRINTED',
): UseQueryResult<DirectLotList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: directLotKeys.list(plantId, state, filter, isAll),
    enabled: plantId !== null,
    queryFn: async () => {
      if (!isAll) {
        const data = await fetchPage(client, plantId ?? 0, state, 1, PRINTED_RECENT, { filter });

        return {
          items: data.items,
          unprintedCount: data.unprintedCount,
          truncated: data.page.total > data.items.length,
        };
      }

      let unprintedCount = 0;
      const all = await fetchAllPages(async (page, size) => {
        const data = await fetchPage(client, plantId ?? 0, state, page, size, { filter });

        if (page === 1) unprintedCount = data.unprintedCount;

        return data;
      });

      return { items: all.items, unprintedCount, truncated: all.truncated };
    },
  });
};

export interface FoundLot {
  state: LabelState;
  lot: DirectRegistrationLot;
}

export const findDirectLot = async (
  client: Client,
  plantId: number,
  code: string,
  signal?: AbortSignal,
): Promise<FoundLot | null> => {
  const [unprinted, printed] = await Promise.all(
    (['UNPRINTED', 'PRINTED'] as const).map(async (state) => {
      const data = await fetchPage(client, plantId, state, 1, 50, { lotNo: code }, signal);

      return data.items.map((lot): FoundLot => ({ state, lot }));
    }),
  );
  const all = [...(unprinted ?? []), ...(printed ?? [])];
  const exact = all.find((each) => each.lot.lotNo === code);

  if (exact !== undefined) return exact;

  return all.length === 1 ? (all[0] ?? null) : null;
};

export const needsReissueReason = (lot: DirectRegistrationLot): boolean => lot.labelIssue !== null;

export const matchesDirectLot = (lot: DirectRegistrationLot, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [
    lot.lotNo,
    lot.item.itemCode,
    lot.item.itemName,
    lot.registrationNo,
    lot.locationCode,
    lot.locationAliasName,
  ].some((value) => value?.toLocaleLowerCase('en-US').includes(needle) === true);
};

export const locationNameOf = (lot: DirectRegistrationLot): string | null =>
  lot.locationCode === null
    ? null
    : locationMarkerLabel({ locationCode: lot.locationCode, aliasName: lot.locationAliasName });

export const currentPlaceOf = (lot: DirectRegistrationLot): string | null => {
  if (lot.warehouseCode === null) return lot.place;

  const location = locationNameOf(lot);

  return location === null ? lot.warehouseCode : `${lot.warehouseCode} / ${location}`;
};

export const placeNameOf = (lot: DirectRegistrationLot): string | null => {
  if (lot.warehouseCode === null) return lot.place;
  if (lot.locationCode === null) return lot.warehouseCode;
  if (lot.locationAliasName !== null) return lot.locationAliasName;

  const location = locationNameOf(lot) ?? lot.locationCode;

  return location.startsWith(lot.warehouseCode) ? location : `${lot.warehouseCode} ${location}`;
};

export const byLocation = (left: DirectRegistrationLot, right: DirectRegistrationLot): number => {
  if (left.locationCode !== right.locationCode) {
    if (left.locationCode === null) return 1;
    if (right.locationCode === null) return -1;

    return left.locationCode.localeCompare(right.locationCode, 'en-US', { numeric: true });
  }

  return left.lotNo.localeCompare(right.lotNo, 'en-US', { numeric: true });
};

export interface FoundLocation {
  locationId: number;
  label: string;
}

export const findLocation = async (
  client: Client,
  code: string,
  warehouseId: number | null,
  signal?: AbortSignal,
): Promise<FoundLocation | null> => {
  const data = await runRequest(() =>
    client.GET('/mdm/locations', {
      params: {
        query: { locationCode: code, ...(warehouseId === null ? {} : { warehouseId }) },
      },
      signal,
    }),
  );
  const location = data.items.find(
    (each) => each.locationCode.toUpperCase() === code.toUpperCase(),
  );

  if (location === undefined) return null;

  return {
    locationId: location.locationId,
    label: locationMarkerLabel(location),
  };
};

export const hasBatch = async (
  client: Client,
  plantId: number,
  batchNo: string,
  warehouseId: number | null,
  signal?: AbortSignal,
): Promise<boolean> => {
  const filter = { ...NO_DIRECT_LOT_FILTER, warehouseId, batchNo };
  const pages = await Promise.all(
    (['UNPRINTED', 'PRINTED'] as const).map((state) =>
      fetchPage(client, plantId, state, 1, 1, { filter }, signal),
    ),
  );

  return pages.some((data) => data.page.total > 0);
};

export const toProductionFields = (
  lot: DirectRegistrationLot,
  issueSeq: number,
  lotNo: string = lot.lotNo,
): ProductionSheetFields => ({
  itemCode: lot.item.itemCode,
  itemName: lot.item.itemName,
  lotNo,
  qty: lot.qty,
  uomCode: lot.uomCode,
  issueSeq,
  producedOn: null,
  wip: lot.lotTypeCode === 'WIP' ? { operationSeq: null } : null,
});

export const toMaterialLabelLot = (lot: DirectRegistrationLot): MaterialLotLabelLot => ({
  itemCode: lot.item.itemCode,
  itemName: lot.item.itemName,
  lotNo: lot.lotNo,
  lotQty: lot.labelQty,
  uomCode: lot.uomCode,
  supplierCode: null,
  supplierName: null,
  package: null,
});
