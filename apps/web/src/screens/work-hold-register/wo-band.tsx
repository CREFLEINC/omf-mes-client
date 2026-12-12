import { messages } from '@omf-mes/i18n';

import { useUomOptions } from '../../patterns/material-lot-batch';
import { usePopWorkOrder } from '../../patterns/pop-process-gate';
import { PuBand } from '../../patterns/pop-uniform';

const t = messages.workHoldRegister.band;

const QTY_FORMAT = new Intl.NumberFormat('ko-KR');

export const WorkOrderBand = ({ workOrderId }: { workOrderId: number }) => {
  const workOrder = usePopWorkOrder(workOrderId).data;
  const uoms = useUomOptions().data;
  const uomCode = uoms?.find((uom) => uom.uomId === workOrder?.uomId)?.uomCode ?? '';
  const dash = '—';

  return (
    <PuBand
      title={t.title}
      label={t.title}
      no={workOrder?.workOrderNo ?? dash}
      items={[
        { label: t.process, value: workOrder?.processName ?? dash },
        { label: t.item, value: workOrder?.itemCode ?? dash },
        {
          label: t.planQty,
          value:
            workOrder === undefined
              ? dash
              : `${QTY_FORMAT.format(workOrder.orderQty)} ${uomCode}`.trim(),
        },
      ]}
    />
  );
};
