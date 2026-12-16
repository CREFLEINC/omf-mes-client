import { messages } from '@omf-mes/i18n';

import {
  dateTimeText,
  hasNoAssignment,
  isOtherEquipment,
  itemText,
  plannedEquipmentText,
  qtyText,
} from './row-view';
import type { Shift } from './shift';
import type { WorkOrder } from './types';
import { WorkOrderProgress } from './work-order-info';
import { WorkOrderChips } from './work-order-list';
import { isEmergency } from './work-order-type';

import { PuChip, PuEmpty, PuKv, PuNote } from '../../patterns/pop-uniform';
import {
  PopWorkStateValue,
  popWorkStateLabel,
  type PopWorkState,
} from '../../patterns/pop-work-state';
import { localName } from '../../patterns/master-name';

const t = messages.workStart.selection;
const list = messages.workStart.list;

export interface SelectionCardProps {
  workOrder: WorkOrder | null;
  equipmentId: number | null;
  equipmentText: string | null;
  isEquipmentUnassigned?: boolean;
  uomCodeOf: (uomId: number | undefined) => string | null;
  /** 지시 수량을 채운 W/O 의 마감 안내(막지 않는 주의 한 줄, omf-all-around#45). */
  closeNotice?: string | null;
  closeNoticeId?: string;
  shift?: Shift;
  workState?: PopWorkState | null;
}

export const SelectionCard = ({
  workOrder,
  equipmentId,
  equipmentText,
  isEquipmentUnassigned = false,
  uomCodeOf,
  closeNotice = null,
  closeNoticeId,
  shift,
  workState = null,
}: SelectionCardProps) => {
  if (workOrder === null) {
    return (
      <div className="ws-group" role="group" aria-label={t.title}>
        <h3 className="ws-group-title">{t.title}</h3>
        <PuEmpty icon="list" title={t.emptyTitle} hint={t.emptyHint} />
      </div>
    );
  }

  const planned = plannedEquipmentText(workOrder);
  const uom = uomCodeOf(workOrder.uomId);
  const start = dateTimeText(workOrder.plannedStartAt);
  const hasProgress = workOrder.progress?.goodQty !== undefined;
  const shownEquipment = isEquipmentUnassigned ? null : equipmentText;
  const emergency = isEmergency(workOrder);
  const released = emergency ? dateTimeText(workOrder.releasedAt ?? undefined) : null;
  const items = [
    { label: t.item, value: itemText(workOrder) },
    {
      label: t.process,
      value: (localName(workOrder.processName, workOrder.processNameVi) ?? '').trim(),
    },
    ...(workState === null
      ? []
      : [{ label: popWorkStateLabel, value: <PopWorkStateValue state={workState} /> }]),
    ...(shownEquipment === null
      ? []
      : [
          {
            label: t.equipment,
            value: (
              <>
                {shownEquipment}{' '}
                {equipmentId === null ? (
                  <PuChip tone="info">{t.assignedEquipment}</PuChip>
                ) : (
                  <PuChip>{t.terminalEquipment}</PuChip>
                )}
              </>
            ),
          },
        ]),
    ...(start === null ? [] : [{ label: t.plannedStart, value: start }]),
    ...(released === null ? [] : [{ label: t.releasedAt, value: released }]),
    hasProgress
      ? { label: list.goodLabel, value: <WorkOrderProgress workOrder={workOrder} uom={uom} /> }
      : { label: list.orderLabel, value: qtyText(workOrder.orderQty, uom) },
  ];

  return (
    <div
      className={emergency ? 'ws-group ws-sel-emergency' : 'ws-group'}
      role="group"
      aria-label={t.title}
    >
      <h3 className="ws-group-title">{t.title}</h3>
      <div className="ws-sel-top">
        <span className="no">{workOrder.workOrderNo}</span>
        <WorkOrderChips
          workOrder={workOrder}
          isEquipmentUnassigned={workOrder.plannedEquipmentId == null}
          shift={shift}
        />
      </div>
      <PuKv items={items} />

      {isOtherEquipment(workOrder, equipmentId) && planned !== null && (
        <PuNote>{t.otherEquipment(planned)}</PuNote>
      )}
      {emergency && (
        <PuNote tone="warn">
          <span className="ws-bypass" title={t.bypassBody}>
            <b>{hasNoAssignment(workOrder) ? t.bypassTitle : t.bypassTitleAssigned}</b>{' '}
            {t.bypassBody}
          </span>
        </PuNote>
      )}
      {closeNotice !== null && (
        <PuNote tone="warn" id={closeNoticeId}>
          {closeNotice}
        </PuNote>
      )}
    </div>
  );
};
