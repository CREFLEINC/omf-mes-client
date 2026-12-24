import { messages } from '@omf-mes/i18n';

import {
  dateTimeText,
  hasNoAssignment,
  isOtherEquipment,
  itemNameText,
  itemText,
  plannedEquipmentText,
  qtyNumber,
} from './row-view';
import type { Shift } from './shift';
import type { WorkOrder } from './types';
import { WorkOrderChips } from './work-order-list';
import { isEmergency } from './work-order-type';

import { useItemText } from '../../patterns/item-text';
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
  const spec = useItemText({ itemId: workOrder?.itemId })?.spec ?? null;
  if (workOrder === null) {
    return (
      <div className="ws-group" role="group" aria-label={t.title}>
        <PuEmpty icon="list" title={t.emptyTitle} hint={t.emptyHint} />
      </div>
    );
  }

  const planned = plannedEquipmentText(workOrder);
  const uom = uomCodeOf(workOrder.uomId);
  const start = dateTimeText(workOrder.plannedStartAt);
  const orderQty = workOrder.orderQty;
  const good = workOrder.progress?.goodQty;
  const quantities = [
    { label: list.orderLabel, qty: orderQty, tone: undefined },
    ...(good === undefined
      ? []
      : [
          { label: list.goodLabel, qty: good, tone: undefined },
          { label: t.remaining, qty: Math.max(0, orderQty - good), tone: 'info' },
        ]),
  ];
  const shownEquipment = isEquipmentUnassigned ? null : equipmentText;
  const emergency = isEmergency(workOrder);
  const released = emergency ? dateTimeText(workOrder.releasedAt ?? undefined) : null;
  const items = [
    { label: t.workOrder, value: workOrder.workOrderNo },
    ...(start === null ? [] : [{ label: t.plannedStart, value: start }]),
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
    ...(released === null ? [] : [{ label: t.releasedAt, value: released }]),
  ];

  return (
    <div
      className={emergency ? 'ws-group ws-sel-emergency' : 'ws-group'}
      role="group"
      aria-label={t.title}
    >
      <div className="ws-sel-top">
        <h3 className="ws-sel-item">{itemNameText(workOrder)}</h3>
        <WorkOrderChips
          workOrder={workOrder}
          isEquipmentUnassigned={workOrder.plannedEquipmentId == null}
          shift={shift}
        />
      </div>
      <p className="ws-sel-code">
        {[itemText(workOrder), spec]
          .filter((text) => text !== null)
          .map((text) => (
            <span key={text}>{text}</span>
          ))}
      </p>
      <dl className="ws-sel-qty">
        {quantities.map(({ label, qty, tone }) => (
          <div key={label} data-tone={tone}>
            <dt>{label}</dt>
            <dd>
              {qtyNumber(qty)}
              {uom !== null && <small>{uom}</small>}
            </dd>
          </div>
        ))}
      </dl>
      <PuKv items={items} cols2 />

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
