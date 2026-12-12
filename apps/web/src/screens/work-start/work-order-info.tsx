import { messages } from '@omf-mes/i18n';

import { listDateTimeText } from '../../patterns/pop-list-order';
import { itemText, plannedEquipmentText, qtyNumber, qtyText } from './row-view';
import type { WorkOrder } from './types';
import { localName } from '../../patterns/master-name';

const t = messages.workStart.list;

export const WorkOrderProgress = ({
  workOrder,
  uom,
}: {
  workOrder: WorkOrder;
  uom: string | null;
}) => {
  const good = workOrder.progress?.goodQty;
  const order = workOrder.orderQty;
  const goodText = qtyNumber(good);
  const orderText = qtyNumber(order);
  if (good === undefined || goodText === null || orderText === null) return null;

  const text = t.progress(goodText, orderText, uom);
  const ratio = order > 0 ? Math.min(1, good / order) : 1;

  return (
    <span className="ws-prog">
      <b>{text}</b>
      <span
        className={good > order ? 'pu-progress ws-over' : 'pu-progress'}
        role="progressbar"
        aria-label={t.goodLabel}
        aria-valuemin={0}
        aria-valuemax={order > 0 ? order : 1}
        aria-valuenow={Math.min(good, order > 0 ? order : 1)}
        aria-valuetext={text}
      >
        <i style={{ width: `${String(Math.round(ratio * 100))}%` }} />
      </span>
    </span>
  );
};

export interface WorkOrderInfoProps {
  workOrder: WorkOrder;
  terminalEquipmentId?: number | null;
  uomCodeOf: (uomId: number | undefined) => string | null;
}

export const WorkOrderInfo = ({
  workOrder,
  uomCodeOf,
  terminalEquipmentId = null,
}: WorkOrderInfoProps) => {
  const uom = uomCodeOf(workOrder.uomId);
  const isSameEquipment =
    terminalEquipmentId !== null && workOrder.plannedEquipmentId === terminalEquipmentId;
  const equipment = isSameEquipment ? null : plannedEquipmentText(workOrder);
  const processName = (localName(workOrder.processName, workOrder.processNameVi) ?? '').trim();
  const start = listDateTimeText(workOrder.plannedStartAt);
  const progress = <WorkOrderProgress workOrder={workOrder} uom={uom} />;
  const hasProgress = workOrder.progress?.goodQty !== undefined;

  return (
    <span className="pu-item-sub ws-item-sub">
      <span className="ws-line ws-vals">
        <b>{itemText(workOrder)}</b>
        {processName !== '' && <b>{processName}</b>}
        {equipment !== null && <b title={equipment}>{equipment}</b>}
      </span>
      <span className="ws-line">
        {start !== null && (
          <>
            <span>{t.plannedStart}</span> <b>{start}</b>
          </>
        )}
        {hasProgress ? (
          <>
            <span>{t.goodLabel}</span> {progress}
          </>
        ) : (
          <>
            <span>{t.orderLabel}</span> <b>{qtyText(workOrder.orderQty, uom)}</b>
          </>
        )}
      </span>
    </span>
  );
};
