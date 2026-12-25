import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { staleEquipmentNoticeOf } from '../../patterns/pop-terminal-revoked';
import {
  HOME_LIST_SIZE,
  HOME_STATUS_CODES,
  useEarlierWorkOrderCount,
  useHomeWorkOrders,
  useHomeWorkStatus,
  type HomeStatusCode,
  type WorkOrder,
} from './queries';

const stale = messages.popChrome.staleEquipment;

const EMERGENCY_WORK_ORDER_TYPE_CODE = 'EMERGENCY';
const isEmergencyOrder = (typeCode: string | null | undefined): boolean =>
  (typeCode ?? '').trim() === EMERGENCY_WORK_ORDER_TYPE_CODE;

export type OpenWorkOrder = (workOrder: WorkOrder) => void;

export type OpenHomeWork =
  ((workOrderId: number, allEquipment: boolean, isEmergency: boolean) => void) | null;

export type WorkView = keyof typeof HOME_STATUS_CODES;

export const itemNameOf = (order: WorkOrder): string =>
  (order.itemName ?? '').trim() || (order.itemCode ?? '').trim() || `#${String(order.itemId)}`;

export const itemCodeOf = (order: WorkOrder): string =>
  order.itemCode ?? `#${String(order.itemId)}`;

export const useAnchoredWorkOrders = (
  equipmentId: number | null,
  statusCode: HomeStatusCode,
  earlierCount: number,
) => {
  const [firstToday] = useState(earlierCount);
  const [pageCount, setPageCount] = useState(Math.floor(firstToday / HOME_LIST_SIZE) + 1);
  const list = useHomeWorkOrders(equipmentId, statusCode, pageCount, true);

  const [anchorId, setAnchorId] = useState<number | null>(null);
  const anchor = list.isPending
    ? undefined
    : list.items[Math.min(firstToday, list.items.length - 1)];
  if (firstToday > 0 && anchorId === null && anchor !== undefined) setAnchorId(anchor.workOrderId);

  return {
    list,
    anchorId,
    loadMore: (): void => {
      if (!list.isFetching && pageCount * HOME_LIST_SIZE < list.total) setPageCount(pageCount + 1);
    },
  };
};

export const useWorkStatus = (onNext: OpenHomeWork) => {
  const { equipment, terminalId } = usePopIdentity();
  const [allEquipment, setAllEquipment] = useState(false);
  const scopeEquipmentId = equipment === null || allEquipment ? null : equipment.equipmentId;
  const isAsked = equipment !== null || terminalId !== null;
  const status = useHomeWorkStatus(scopeEquipmentId, isAsked);
  const data = status.data;
  const [view, setView] = useState<WorkView>('run');
  const earlier = useEarlierWorkOrderCount(
    scopeEquipmentId,
    HOME_STATUS_CODES[view],
    isAsked && data !== undefined,
  );
  const earlierCount = earlier.isError ? 0 : earlier.data;
  const open: OpenWorkOrder | null =
    onNext === null
      ? null
      : (order) => {
          onNext(
            order.workOrderId,
            equipment === null || allEquipment,
            isEmergencyOrder(order.workOrderTypeCode),
          );
        };
  const next = data?.next ?? null;
  const staleNotice = status.isError ? staleEquipmentNoticeOf(status.error, stale.fallback) : null;

  return {
    allEquipment,
    chooseScope: setAllEquipment,
    data,
    earlierCount,
    equipment,
    hasTerminal: terminalId !== null,
    isError: status.isError,
    next,
    open,
    scopeEquipmentId,
    setView,
    staleNotice,
    view,
  };
};
