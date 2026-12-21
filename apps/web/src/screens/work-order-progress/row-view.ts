import { messages } from '@omf-mes/i18n';

import { type DelayState, resolveDelay } from './delay';
import type { WorkOrder } from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';

export interface WorkOrderRow {
  workOrderId: number;
  workOrderNo: string;
  itemIdText: string;
  productionLineIdText: string | null;
  plannedEquipmentIdText: string | null;
  processKey: string;
  workOrderTypeCode: string;
  processText: string;
  shiftIdText?: string | null;
  orderQty: number;
  goodQty: number | null;
  defectQty: number | null;
  orderQtyText: string;
  goodQtyText: string;
  defectQtyText: string;
  holdQtyText: string;
  scrapQtyText: string;
  reworkQtyText: string;
  hasHoldQty: boolean;
  hasScrapQty: boolean;
  hasReworkQty: boolean;
  defectRateText: string;
  achievementRateText: string;
  achievementPercent: number | null;
  statusCode: string;
  plannedStartAt: string | undefined;
  plannedEndAt: string | undefined;
  plannedStartAtText: string;
  plannedEndAtText: string;
  closedAt: string | undefined;
  isReleased: boolean;
  isFinished: boolean;
  delay: DelayState;
}

const t = messages.workOrderProgress.list;

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const RATE_FORMAT = new Intl.NumberFormat('ko-KR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

export const qtyText = (value: number | undefined): string =>
  value === undefined ? t.blank : QTY_FORMAT.format(value);

export const rateText = (value: number | undefined): string =>
  value === undefined || !Number.isFinite(value) ? t.blank : RATE_FORMAT.format(value);

const ratePercent = (value: number | undefined): number | null =>
  value === undefined || !Number.isFinite(value) ? null : Math.min(100, Math.max(0, value * 100));

interface ProducedQty {
  goodQty?: number;
  defectQty?: number;
  holdQty?: number;
  scrapQty?: number;
  reworkQty?: number;
}

export const defectRateOf = (qty: ProducedQty | undefined): number | undefined => {
  if (qty?.defectQty === undefined) return undefined;

  const producedQty =
    (qty.goodQty ?? 0) +
    qty.defectQty +
    (qty.holdQty ?? 0) +
    (qty.scrapQty ?? 0) +
    (qty.reworkQty ?? 0);
  return producedQty > 0 ? qty.defectQty / producedQty : undefined;
};

const hasQty = (value: number | undefined): boolean => value !== undefined && value !== 0;

const nameText = (value: string | undefined): string =>
  value === undefined || value.trim() === '' ? t.blank : value;

const dateTimeText = (value: string | undefined): string => {
  if (value === undefined || value === '') return t.blank;

  return formatPlantDateTime(value) ?? value;
};

export const toWorkOrderRow = (workOrder: WorkOrder, basisAt: Date): WorkOrderRow => {
  const progress = workOrder.progress;

  return {
    workOrderId: workOrder.workOrderId,
    workOrderNo: workOrder.workOrderNo,
    itemIdText: String(workOrder.itemId),
    productionLineIdText:
      workOrder.productionLineId === undefined ? null : String(workOrder.productionLineId),
    plannedEquipmentIdText:
      workOrder.plannedEquipmentId === undefined ? null : String(workOrder.plannedEquipmentId),
    processKey:
      workOrder.processId === undefined
        ? `operation:${String(workOrder.routingOperationId)}`
        : `process:${String(workOrder.processId)}`,
    workOrderTypeCode: workOrder.workOrderTypeCode,
    processText: nameText(workOrder.processName ?? workOrder.routingOperationName),
    shiftIdText: workOrder.plannedShiftId == null ? null : String(workOrder.plannedShiftId),
    orderQty: workOrder.orderQty,
    goodQty: progress?.goodQty ?? null,
    defectQty: progress?.defectQty ?? null,
    orderQtyText: qtyText(workOrder.orderQty),
    goodQtyText: qtyText(progress?.goodQty),
    defectQtyText: qtyText(progress?.defectQty),
    holdQtyText: qtyText(progress?.holdQty),
    scrapQtyText: qtyText(progress?.scrapQty),
    reworkQtyText: qtyText(progress?.reworkQty),
    hasHoldQty: hasQty(progress?.holdQty),
    hasScrapQty: hasQty(progress?.scrapQty),
    hasReworkQty: hasQty(progress?.reworkQty),
    defectRateText: rateText(defectRateOf(progress)),
    achievementRateText: rateText(progress?.achievementRate),
    achievementPercent: ratePercent(progress?.achievementRate),
    statusCode: workOrder.statusCode,
    plannedStartAt: workOrder.plannedStartAt,
    plannedEndAt: workOrder.plannedEndAt,
    plannedStartAtText: dateTimeText(workOrder.plannedStartAt),
    plannedEndAtText: dateTimeText(workOrder.plannedEndAt),
    isReleased: workOrder.releasedAt !== undefined,
    closedAt: workOrder.closedAt,
    isFinished: workOrder.completedAt !== undefined || workOrder.closedAt !== undefined,
    delay: resolveDelay(workOrder, basisAt),
  };
};
