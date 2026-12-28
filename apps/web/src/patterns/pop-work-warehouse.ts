import { createWorkWarehouseStore } from '@omf-mes/api-client';
import { useSyncExternalStore } from 'react';

export const popWorkWarehouse = createWorkWarehouseStore('omf-mes.pop.work-warehouse');

export const usePopWorkWarehouseId = (): number | null =>
  useSyncExternalStore(popWorkWarehouse.subscribe, popWorkWarehouse.current);
