import { useWorkerSession } from '../patterns/worker-session';
import { usePickingOrders } from '../screens/material-picking/queries';
import { WORK_COUNT_INTERVAL_MS } from './work-counts';

export const useWaitingIssueCount = (shown: boolean): number | undefined => {
  const { worker } = useWorkerSession();
  const orders = usePickingOrders(true, {
    enabled: shown && worker !== null,
    refetchInterval: WORK_COUNT_INTERVAL_MS,
  });

  return orders.isError ? undefined : orders.data?.length;
};
