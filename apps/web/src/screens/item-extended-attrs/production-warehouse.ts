import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, type ApiCallResult } from '../../patterns/request';
import { itemKeys } from './item-queries';
import type { Item, SelectOption } from './types';

const t = messages.itemExtendedAttrs.productionWarehouse;

type Warehouse = components['schemas']['Warehouse'];
export type ProductionWarehouseAssign = components['schemas']['ItemProductionWarehouseAssign'];
type ProductionWarehouseAssigned = components['schemas']['ItemProductionWarehouseAssigned'];

export interface ProductionWarehouseOption {
  warehouseId: string;
  code: string;
  name: string;
  materialWarehouseCode: string | null;
}

const PRODUCTION = 'PRODUCTION';

const IN_PROCESS_ITEM_TYPES: ReadonlySet<string> = new Set(['SEMI_FINISHED', 'FINISHED']);

export const canHaveProductionWarehouse = (itemTypeCode: string): boolean =>
  !IN_PROCESS_ITEM_TYPES.has(itemTypeCode);

export const productionWarehouseOf = (
  item: Pick<Item, 'productionWarehouses'>,
  plantId: string,
): Item['productionWarehouses'][number] | undefined =>
  item.productionWarehouses?.find((entry) => String(entry.plantId) === plantId);

export const toProductionWarehouseOptions = (
  warehouses: readonly Warehouse[],
): ProductionWarehouseOption[] => {
  const codeOf = new Map(warehouses.map((entry) => [entry.warehouseId, entry.warehouseCode]));

  return warehouses
    .filter((entry) => entry.warehouseTypeCode === PRODUCTION && entry.isActive)
    .map((entry) => ({
      warehouseId: String(entry.warehouseId),
      code: entry.warehouseCode,
      name: entry.warehouseName,
      materialWarehouseCode:
        entry.replenishSourceWarehouseId === null
          ? null
          : (codeOf.get(entry.replenishSourceWarehouseId) ?? null),
    }))
    .sort((left, right) => left.code.localeCompare(right.code));
};

export const productionWarehouseSelectOptions = (
  warehouses: readonly ProductionWarehouseOption[],
  current: Item['productionWarehouses'][number] | undefined,
): SelectOption[] => {
  const options = warehouses.map((entry) => ({
    value: entry.warehouseId,
    label: t.option(entry.code, entry.materialWarehouseCode),
  }));
  return current === undefined ||
    options.some((option) => option.value === String(current.warehouseId))
    ? options
    : [...options, { value: String(current.warehouseId), label: current.warehouseCode }];
};

export const useProductionWarehouses = (
  plantId: string,
): UseQueryResult<ProductionWarehouseOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['item-extended-attrs-production-warehouses', plantId],
    enabled: plantId !== '',
    queryFn: async ({ signal }) => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/warehouses', {
            params: { query: { plantId: Number(plantId), includeInactive: false, page, size } },
            signal,
          }),
        ),
      );
      return toProductionWarehouseOptions(items);
    },
  });
};

export const assignProductionWarehouse = (
  client: ApiClient['client'],
  body: ProductionWarehouseAssign,
  idempotencyKey: string,
): Promise<ApiCallResult<ProductionWarehouseAssigned>> =>
  client.POST('/mdm/item-production-warehouses:assign', {
    params: { header: { 'Idempotency-Key': idempotencyKey } },
    body,
  });

export const useAssignProductionWarehouse = (
  onSuccess: () => void,
): MasterWriteResult<ProductionWarehouseAssign> => {
  const { client } = useApiClient();

  return useMasterWrite<ProductionWarehouseAssign, ProductionWarehouseAssigned>({
    request: (body, headers) => assignProductionWarehouse(client, body, headers['Idempotency-Key']),
    etagPath: null,
    invalidateKeys: [itemKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
