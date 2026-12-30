import { currentPlantId } from '../patterns/plant';
import { plantToday } from '../patterns/plant-time';
import { useWorkerSession } from '../patterns/worker-session';
import { useExpectedSuppliers } from '../screens/inbound-receipt/queries';
import { WORK_COUNT_INTERVAL_MS } from './work-counts';

export const useExpectedInboundCount = (shown: boolean): number | undefined => {
  const { worker } = useWorkerSession();
  const plantId = currentPlantId();
  const today = plantToday();
  const options = {
    enabled: shown && worker !== null,
    refetchInterval: WORK_COUNT_INTERVAL_MS,
  };
  const dueToday = useExpectedSuppliers(plantId, 'today', today, options);
  const overdue = useExpectedSuppliers(plantId, 'overdue', today, options);

  if (dueToday.isError || overdue.isError) return undefined;
  if (dueToday.data === undefined || overdue.data === undefined) return undefined;

  return dueToday.data.length + overdue.data.length;
};
