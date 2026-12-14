import type { components } from '@omf-mes/api-client';

type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];
type ShipmentRequestLineResponse = components['schemas']['ShipmentRequestLine'];
type CompletionBlocker = components['schemas']['ShipmentCompletionBlocker'];

export type BlockerCode = CompletionBlocker['code'];

export type BlockerKind = 'issue' | 'inProgress' | 'status';

const BLOCKER_KIND: Record<BlockerCode, BlockerKind> = {
  REJECTED: 'issue',
  HELD: 'issue',
  LOT_ON_HOLD: 'issue',
  SALES_ORDER_LINE_CANCELLED: 'issue',
  PICKING_SHORT: 'inProgress',
  NOT_INSPECTED: 'inProgress',
  ALREADY_COMPLETED: 'status',
};

export const blockerKind = (code: BlockerCode): BlockerKind =>
  (BLOCKER_KIND as Partial<Record<string, BlockerKind>>)[code] ?? 'issue';

export interface BlockerTally {
  issueCount: number;
  inProgressCount: number;
  pickingShort: boolean;
  completed: boolean;
}

export const tallyBlockers = (blockers: readonly { code: BlockerCode }[]): BlockerTally =>
  blockers.reduce<BlockerTally>(
    (tally, { code }) => {
      const kind = blockerKind(code);
      return {
        issueCount: tally.issueCount + (kind === 'issue' ? 1 : 0),
        inProgressCount: tally.inProgressCount + (kind === 'inProgress' ? 1 : 0),
        pickingShort: tally.pickingShort || code === 'PICKING_SHORT',
        completed: tally.completed || kind === 'status',
      };
    },
    { issueCount: 0, inProgressCount: 0, pickingShort: false, completed: false },
  );

export const remainingBlockers = <T extends { code: BlockerCode }>(blockers: readonly T[]): T[] => [
  ...blockers.filter((blocker) => blockerKind(blocker.code) === 'issue'),
  ...blockers.filter((blocker) => blockerKind(blocker.code) === 'inProgress'),
];

export const localToday = (now: Date = new Date()): string =>
  [
    String(now.getFullYear()).padStart(4, '0'),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

export type CompletionMark =
  { kind: 'blocked'; count: number } | { kind: 'delayed' } | { kind: 'ready' } | null;

export const completionMarkOf = (
  row: Pick<ShipmentRequestView, 'blockers' | 'shipmentProgressCode' | 'requestedShipDate'>,
  today: string,
): CompletionMark => {
  const { blockers } = row;
  if (blockers === null || blockers.completed) return null;
  if (row.shipmentProgressCode === 'NOT_ALLOCATED' || row.shipmentProgressCode === 'SHIPPED') {
    return null;
  }
  if (blockers.issueCount > 0) return { kind: 'blocked', count: blockers.issueCount };
  if (blockers.pickingShort && row.requestedShipDate < today) return { kind: 'delayed' };
  if (blockers.inProgressCount === 0) return { kind: 'ready' };
  return null;
};

export type Readiness =
  | { kind: 'blocked'; count: number }
  | { kind: 'delayed' }
  | { kind: 'notInspected'; count: number }
  | { kind: 'ready' }
  | null;

export const readinessOf = (
  row: Pick<
    ShipmentRequestView,
    'blockers' | 'shipmentProgressCode' | 'requestedShipDate' | 'lotJudgmentSummary'
  >,
  today: string,
): Readiness => {
  const mark = completionMarkOf(row, today);
  if (mark !== null && mark.kind !== 'ready') return mark;
  const notInspected = row.lotJudgmentSummary?.notInspected ?? 0;
  const open =
    row.blockers?.completed !== true &&
    row.shipmentProgressCode !== 'NOT_ALLOCATED' &&
    row.shipmentProgressCode !== 'SHIPPED';
  if (open && notInspected > 0) return { kind: 'notInspected', count: notInspected };
  return mark;
};

export type ShipmentProgressCode = ShipmentRequestResponse['shipmentProgressCode'];

export type PageMeta = components['schemas']['PageMeta'];

export interface LineQtyTotals {
  requestedQty: number | null;
  allocatedQty: number | null;
  pickedQty: number | null;
  shippedQty: number | null;
}

const addQty = (total: number | null, value: number | undefined): number | null =>
  total === null || typeof value !== 'number' || !Number.isFinite(value) ? null : total + value;

export const toLineQtyTotals = (
  lines: ShipmentRequestLineResponse[] | undefined,
): LineQtyTotals | null => {
  if (lines === undefined || lines.length === 0) return null;

  return lines.reduce<LineQtyTotals>(
    (totals, line) => ({
      requestedQty: addQty(totals.requestedQty, line.requestedQty),
      allocatedQty: addQty(totals.allocatedQty, line.allocatedQty),
      pickedQty: addQty(totals.pickedQty, line.pickedQty),
      shippedQty: addQty(totals.shippedQty, line.shippedQty),
    }),
    { requestedQty: 0, allocatedQty: 0, pickedQty: 0, shippedQty: 0 },
  );
};

export interface ShipmentRequestView {
  shipmentRequestId: number;
  shipmentRequestNo: string;
  customerId: number;
  customerName: string | null;
  shipToPartnerId: number;
  requestedShipDate: string;
  fulfillmentPlantId: number | null | undefined;
  shipmentProgressCode: ShipmentProgressCode;
  inspectionStatus: ShipmentRequestResponse['shippingInspectionStatusCode'];
  lineTotals: LineQtyTotals | null;
  overQty: number;
  lotJudgmentSummary: ShipmentRequestResponse['lotJudgmentSummary'] | null;
  blockers: BlockerTally | null;
  pickingWarehouseNames: string[];
  replacementCount: number;
  businessUnitName: string | null;
  lineWarehouses: { warehouseId: number; warehouseName: string; plantName: string }[];
  erpSendStatus: ShipmentRequestResponse['erpSendStatus'];
}

export const toShipmentRequestView = (data: ShipmentRequestResponse): ShipmentRequestView => ({
  shipmentRequestId: data.shipmentRequestId,
  shipmentRequestNo: data.shipmentRequestNo,
  customerId: data.customerId,
  customerName: data.customer?.partnerName ?? null,
  shipToPartnerId: data.shipToPartnerId,
  requestedShipDate: data.requestedShipDate,
  fulfillmentPlantId: data.fulfillmentPlantId,
  shipmentProgressCode: data.shipmentProgressCode,
  inspectionStatus: data.shippingInspectionStatusCode,
  lineTotals: toLineQtyTotals(data.lines),
  overQty: (data.lines ?? []).reduce(
    (sum, line) => sum + (typeof line.overQty === 'number' ? line.overQty : 0),
    0,
  ),
  lotJudgmentSummary: data.lotJudgmentSummary ?? null,
  blockers: data.completionBlockers === undefined ? null : tallyBlockers(data.completionBlockers),
  pickingWarehouseNames: (data.pickingWarehouses ?? []).map((warehouse) => warehouse.warehouseName),
  replacementCount: data.replacementCount ?? 0,
  businessUnitName: data.businessUnit?.businessUnitName ?? null,
  lineWarehouses: (data.warehouses ?? []).map((warehouse) => ({
    warehouseId: warehouse.warehouseId,
    warehouseName: warehouse.warehouseName,
    plantName: warehouse.plantName,
  })),
  erpSendStatus: data.erpSendStatus ?? null,
});

export interface ShipmentScheduleListResult {
  items: ShipmentRequestView[];
  page: PageMeta;
  erpSendStatusCounts: Readonly<Record<string, number>>;
}

export type ErpChipValue = NonNullable<ShipmentRequestResponse['erpSendStatus']>;

export const ERP_CHIP_VALUES: readonly ErpChipValue[] = [
  'NOT_QUEUED',
  'PENDING',
  'SENT',
  'SEND_ERROR',
  'NOT_SENT_NO_SALES_ORDER',
  'CANCELLED',
];

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}
