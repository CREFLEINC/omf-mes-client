import type { ProductionOrderImport, ProductionOrderImportResult } from '@omf-mes/api-client';
import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { productionOrderKeys } from './queries';

const NOT_FOR_PRODUCTS: readonly string[] = ['MATERIAL', 'PRODUCTION', 'IN_PROCESS'];

export interface WarehouseOption {
  value: string;
  label: string;
}

export const useImportWarehouses = (
  plantId: number | undefined,
): UseQueryResult<WarehouseOption[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['production-order-import', 'warehouses', plantId],
    enabled: plantId !== undefined,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { plantId, size: 100 } }, signal }),
      ),
    select: (data) =>
      data.items
        .filter(
          (row) =>
            row.isActive &&
            !row.isDefect &&
            !row.isExternal &&
            !NOT_FOR_PRODUCTS.includes(row.warehouseTypeCode),
        )
        .map((row) => ({
          value: row.warehouseCode,
          label: `${row.warehouseCode} ${row.warehouseName}`,
        })),
  });
};

export const useValidateImport = () => {
  const { client } = useApiClient();
  return useMutation({
    mutationFn: (body: ProductionOrderImport) =>
      runRequest(() => client.POST('/planning/production-order-imports:validate', { body })),
  });
};

export const useRegisterImport = (
  onSuccess: (result: ProductionOrderImportResult) => void,
): MasterWriteResult<ProductionOrderImport> => {
  const { client } = useApiClient();
  return useMasterWrite<ProductionOrderImport, ProductionOrderImportResult>({
    request: (body, headers) =>
      client.POST('/planning/production-order-imports', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [productionOrderKeys.all],
    knownFields: [],
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
