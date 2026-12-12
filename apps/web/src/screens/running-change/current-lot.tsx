import { messages } from '@omf-mes/i18n';

import { usePopWorkOrder } from '../../patterns/pop-process-gate';
import { PuBand, type PuBandItem } from '../../patterns/pop-uniform';
import type { CurrentLotView } from './queries';

const t = messages.runningChange;

export interface WorkOrderBandProps {
  workOrderId: number;
  processName: string | null;
  lot: CurrentLotView | null;
}

export const WorkOrderBand = ({ workOrderId, processName, lot }: WorkOrderBandProps) => {
  const workOrder = usePopWorkOrder(workOrderId).data;
  const dash = '—';
  const items: PuBandItem[] = [
    { label: t.band.process, value: processName ?? workOrder?.processName ?? dash },
    { label: t.band.item, value: workOrder?.itemCode ?? dash },
    { label: t.band.currentLot, value: <span className="pu-mono">{lot?.lotNo ?? dash}</span> },
  ];

  if (lot !== null) {
    items.push({
      label: t.band.progress,
      value:
        lot.goodQty === null
          ? t.currentLot.progressUnknown(lot.targetQty)
          : t.band.progressValue(lot.goodQty, lot.targetQty),
    });
  }

  return (
    <PuBand
      title={t.band.title}
      label={t.band.title}
      no={workOrder?.workOrderNo ?? dash}
      items={items}
    />
  );
};
