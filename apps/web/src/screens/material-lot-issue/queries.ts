import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { Group } from './types';

type Plant = components['schemas']['Plant'];
type SessionScope = components['schemas']['SessionScope'];
export type PoLine = components['schemas']['PurchaseOrderLineListItem'];

export const materialLotIssueKeys = {
  all: ['material-lot-issue'] as const,
  plants: ['material-lot-issue', 'plants'] as const,
  poLines: (plantId: number, supplierId: number, itemId: number) =>
    ['material-lot-issue', 'po-lines', plantId, supplierId, itemId] as const,
};

const inDataScope = (plant: Plant, scopes: readonly SessionScope[]): boolean =>
  scopes.length === 0 ||
  scopes.some((scope) =>
    scope.plantId !== undefined
      ? scope.plantId === plant.plantId
      : scope.businessUnitId === plant.businessUnitId,
  );

const byFillOrder = (left: PoLine, right: PoLine): number => {
  if (left.orderDate !== right.orderDate) return left.orderDate < right.orderDate ? -1 : 1;
  if (left.purchaseOrderNo !== right.purchaseOrderNo) {
    return left.purchaseOrderNo < right.purchaseOrderNo ? -1 : 1;
  }
  return left.lineNo - right.lineNo;
};

export const useOpenPoLines = (
  plantId: number,
  group: Pick<Group, 'supplierId' | 'itemId'>,
  uomId: number | null,
): UseQueryResult<PoLine[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: materialLotIssueKeys.poLines(plantId, group.supplierId, group.itemId),
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/purchase-order-lines', {
              params: {
                query: {
                  plantId,
                  supplierId: group.supplierId,
                  itemId: group.itemId,
                  openOnly: true,
                  page,
                  size,
                },
              },
              signal,
            }),
          ),
        )
      ).items,
    select: (lines) =>
      lines.filter((line) => uomId === null || line.uomId === uomId).sort(byFillOrder),
  });
};

export const usePlants = (scopes: readonly SessionScope[]): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: materialLotIssueKeys.plants,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/plants', { params: { query: { page, size } }, signal }),
          ),
        )
      ).items,
    select: (plants) =>
      plants
        .filter((plant) => plant.isActive && inDataScope(plant, scopes))
        .sort((left, right) => left.plantCode.localeCompare(right.plantCode)),
  });
};
