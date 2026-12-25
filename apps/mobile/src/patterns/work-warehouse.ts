import { createWorkWarehouseStore } from '@omf-mes/api-client';
import { useSyncExternalStore } from 'react';

export const workWarehouse = createWorkWarehouseStore('omf-mes:work-warehouse');

export const useWorkWarehouseId = (): number | null =>
  useSyncExternalStore(workWarehouse.subscribe, workWarehouse.current);
