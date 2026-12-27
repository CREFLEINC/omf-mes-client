import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { ItemRow } from './recycle';

export const recycleKeys = {
  items: (code: string | null) => ['recycle-items', code] as const,
  warehouses: () => ['recycle-warehouses'] as const,
};

export interface WarehouseRow {
  warehouseId: number;
  warehouseName: string;
}

export const useItemsByCode = (code: string | null): UseQueryResult<ItemRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: recycleKeys.items(code),
    enabled: code !== null && code !== '',
    queryFn: async ({ signal }) => {
      if (code === null || code === '') {
        throw new Error('품목코드를 적기 전에는 품목을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/items', { params: { query: { q: code, size: 50 } }, signal }),
      );

      return data.items.map((item) => ({
        itemId: item.itemId,
        itemCode: item.itemCode,
        itemName: item.itemName,
        baseUomId: item.baseUomId,
      }));
    },
  });
};

export const useWarehouses = (): UseQueryResult<WarehouseRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: recycleKeys.warehouses(),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } }, signal }),
      );

      return data.items.map((warehouse) => ({
        warehouseId: warehouse.warehouseId,
        warehouseName: warehouse.warehouseName,
      }));
    },
  });
};
