import type { components } from '@omf-mes/api-client';
import { readEveryPage } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';

type Location = components['schemas']['Location'];
export type ArrivalLocation = Pick<
  Location,
  'locationId' | 'warehouseId' | 'locationCode' | 'locationName' | 'isActive' | 'systemRoleCode'
>;
export const warehouseArrival = (items: readonly ArrivalLocation[]) => {
  const divided = items.some((item) => item.isActive && item.systemRoleCode === null);
  const role = divided ? 'PUTAWAY_STAGING' : 'WAREHOUSE_WHOLE';
  const location = items.find((item) => item.isActive && item.systemRoleCode === role);
  return { divided, location };
};

export const useWarehouseArrival = (warehouseId: number | undefined) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['production-order', 'warehouse-arrival', warehouseId],
    enabled: warehouseId !== undefined,
    queryFn: async ({ signal }) => {
      const { rows, complete } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: {
              query: { warehouseId: warehouseId!, includeInactive: true, page, size: 200 },
            },
            signal,
          }),
        ),
      );
      if (!complete) throw new Error(messages.erpWoAssign.arrival.incomplete);

      const items: Location[] = rows.filter((item) => item.warehouseId === warehouseId);
      return { ...warehouseArrival(items), items };
    },
  });
};

export const arrivalLocationNeedsCorrection = (items: readonly ArrivalLocation[], value: string) =>
  !items.some((item) => item.isActive && String(item.locationId) === value);
