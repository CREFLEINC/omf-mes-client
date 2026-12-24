import { messages } from '@omf-mes/i18n';

import { listDateTimeText } from '../../patterns/pop-list-order';
import { itemText, plannedEquipmentText, qtyNumber, qtyText } from './row-view';
import type { Shift } from './shift';
import { ShiftChip } from './shift-chip';
import type { WorkOrder } from './types';
import { localName } from '../../patterns/master-name';

const t = messages.workStart.list;

export interface WorkOrderInfoProps {
  workOrder: WorkOrder;
  terminalEquipmentId?: number | null;
  uomCodeOf: (uomId: number | undefined) => string | null;
  shift?: Shift;
}

export const WorkOrderInfo = ({
  workOrder,
  uomCodeOf,
  terminalEquipmentId = null,
  shift,
}: WorkOrderInfoProps) => {
  const uom = uomCodeOf(workOrder.uomId);
  const isSameEquipment =
    terminalEquipmentId !== null && workOrder.plannedEquipmentId === terminalEquipmentId;
  const texts = [
    itemText(workOrder),
    workOrder.workOrderNo,
    (localName(workOrder.processName, workOrder.processNameVi) ?? '').trim(),
    isSameEquipment ? null : plannedEquipmentText(workOrder),
  ].filter((text): text is string => text !== null && text !== '');
  const start = listDateTimeText(workOrder.plannedStartAt);
  const good = qtyNumber(workOrder.progress?.goodQty);
  const order = qtyText(workOrder.orderQty, uom);

  return (
    <span className="ws-item-sub">
      <span className="ws-line ws-vals">
        {texts.map((text) => (
          <span key={text}>{text}</span>
        ))}
      </span>
      <span className="ws-line">
        {start !== null && <span aria-label={`${t.plannedStart} ${start}`}>{start}</span>}
        {shift !== undefined && <ShiftChip shift={shift} />}
        <b className="ws-item-qty">{good === null ? order : `${good} / ${order ?? ''}`}</b>
      </span>
    </span>
  );
};
