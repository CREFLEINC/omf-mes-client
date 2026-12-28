import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import { activeEquipmentAllocations, type EquipmentAllocation } from './equipment-occupancy-model';

export const OCCUPANCY_SPLITS = [{ released: false }, { open: true }] as const;

export const useEquipmentOccupancy = (equipmentId: number | null, selfId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['work-orders', 'equipment-occupancy', equipmentId, selfId],
    enabled: equipmentId !== null,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      if (equipmentId === null) throw new Error(messages.erpWoAssign.occupancy.queryNoEquipment);
      const parts = await Promise.all(
        OCCUPANCY_SPLITS.map((split) =>
          fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/production/work-orders', {
                params: { query: { plannedEquipmentId: equipmentId, ...split, page, size } },
                signal,
              }),
            ),
          ),
        ),
      );
      if (
        parts.some(
          (result) =>
            result.truncated ||
            new Set(result.items.map((row) => row.workOrderId)).size !== result.page.total,
        )
      ) {
        throw new Error(messages.erpWoAssign.occupancy.queryIncomplete);
      }
      const byId = new Map<number, EquipmentAllocation>();
      for (const result of parts) for (const row of result.items) byId.set(row.workOrderId, row);
      return activeEquipmentAllocations([...byId.values()], selfId);
    },
  });
};
