import type { DirectRegistrationLot } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { MaterialLotLabelLot } from '../../patterns/material-lot-label-print';
import { runRequest } from '../../patterns/request';

export type { DirectRegistrationLot };

export type LabelState = 'UNPRINTED' | 'PRINTED';

export const PRINT_FAILED = 'FAILED';

export const directLotKeys = {
  all: ['stock-direct-registration-lots'] as const,
  list: (plantId: number | null, state: LabelState) =>
    ['stock-direct-registration-lots', plantId, state] as const,
};

export interface DirectLotList {
  items: DirectRegistrationLot[];
  unprintedCount: number;
  truncated: boolean;
}

export const PRINTED_RECENT = 200;

type Client = ReturnType<typeof useApiClient>['client'];

const fetchPage = (
  client: Client,
  plantId: number,
  state: LabelState,
  page: number,
  size: number,
  lotNo?: string,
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
        },
      },
    }),
  );

export const useDirectRegistrationLots = (
  plantId: number | null,
  state: LabelState,
): UseQueryResult<DirectLotList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: directLotKeys.list(plantId, state),
    enabled: plantId !== null,
    queryFn: async () => {
      if (state === 'PRINTED') {
        const data = await fetchPage(client, plantId ?? 0, state, 1, PRINTED_RECENT);

        return {
          items: data.items,
          unprintedCount: data.unprintedCount,
          truncated: data.page.total > data.items.length,
        };
      }

      let unprintedCount = 0;
      const all = await fetchAllPages(async (page, size) => {
        const data = await fetchPage(client, plantId ?? 0, state, page, size);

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
): Promise<FoundLot | null> => {
  const [unprinted, printed] = await Promise.all(
    (['UNPRINTED', 'PRINTED'] as const).map(async (state) => {
      const data = await fetchPage(client, plantId, state, 1, 50, code);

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

  return [lot.lotNo, lot.item.itemCode, lot.item.itemName].some((value) =>
    value.toLocaleLowerCase('en-US').includes(needle),
  );
};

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
