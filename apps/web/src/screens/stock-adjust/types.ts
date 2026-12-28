import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type InventoryCountResponse = components['schemas']['InventoryCount'];
type InventoryCountLineResponse = components['schemas']['InventoryCountLine'];
type InventoryAdjustmentDetailResponse = components['schemas']['InventoryAdjustmentDetailResponse'];
type InventoryAdjustmentResponse = components['schemas']['InventoryAdjustment'];
type InventoryAdjustmentLineResponse = components['schemas']['InventoryAdjustmentLine'];

export type ApprovalRequestDetailResponse = components['schemas']['ApprovalRequestDetail'];
export type ApprovalStepResponse = components['schemas']['ApprovalStep'];

export type PageMeta = components['schemas']['PageMeta'];

export interface CountOptionView {
  inventoryCountId: number;
  inventoryCountNo: string;
  warehouseId: number;
  plannedDate: string;
}

export const toCountOptionView = (data: InventoryCountResponse): CountOptionView => ({
  inventoryCountId: data.inventoryCountId,
  inventoryCountNo: data.inventoryCountNo,
  warehouseId: data.warehouseId,
  plannedDate: data.plannedDate,
});

export interface CountVarianceLineView {
  inventoryCountLineId: number;
  locationId: number;
  itemId: number;
  lotId: number | null;
  uomId: number;
  systemQty: number | null;
  varianceQty: number;
  isFoundStock: boolean;
  varianceReasonCode: string | null;
}

export const toCountVarianceLineView = (
  data: InventoryCountLineResponse,
): CountVarianceLineView => ({
  inventoryCountLineId: data.inventoryCountLineId,
  locationId: data.locationId,
  itemId: data.itemId,
  lotId: data.lotId ?? null,
  uomId: data.uomId,
  systemQty: data.systemQty ?? null,
  varianceQty: data.varianceQty,
  isFoundStock: data.countedQty > 0 && data.varianceQty === data.countedQty,
  varianceReasonCode: data.varianceReasonCode ?? null,
});

export interface AdjustLineDraft {
  key: string;
  countLineId: number | null;
  countSystemQty: number | null;
  countReasonCode: string | null;
  locationId: string;
  itemId: string;
  lotId: string;
  uomId: string;
  adjustmentQtyText: string;
}

export interface AdjustHeaderDraft {
  reasonCode: string;
  sendToErp: boolean;
}

export const emptyHeaderDraft = (): AdjustHeaderDraft => ({ reasonCode: '', sendToErp: true });

export const isHeaderEdited = (draft: AdjustHeaderDraft): boolean => {
  const seeded = emptyHeaderDraft();

  return draft.reasonCode !== seeded.reasonCode || draft.sendToErp !== seeded.sendToErp;
};

export interface CreatedAdjustmentView {
  inventoryAdjustmentNo: string;
  statusCode: string;
  erpMessageQueued: boolean | null;
  lineCount: number;
}

export const toCreatedAdjustmentView = (
  data: InventoryAdjustmentDetailResponse,
): CreatedAdjustmentView => ({
  inventoryAdjustmentNo: data.inventoryAdjustment.inventoryAdjustmentNo,
  statusCode: data.inventoryAdjustment.statusCode,
  erpMessageQueued: data.inventoryAdjustment.erpMessageQueued ?? null,
  lineCount: data.lines.length,
});

export interface CreatedAdjustmentResult {
  inventoryAdjustmentId: number;
  created: CreatedAdjustmentView;
}

export const toCreatedAdjustmentResult = (
  data: InventoryAdjustmentDetailResponse,
): CreatedAdjustmentResult => ({
  inventoryAdjustmentId: data.inventoryAdjustment.inventoryAdjustmentId,
  created: toCreatedAdjustmentView(data),
});

export interface PostedAdjustmentView {
  adjustedAt: string | null;
  statusCode: string;
}

export interface AdjustmentSummaryView {
  inventoryAdjustmentId: number;
  inventoryAdjustmentNo: string;
  inventoryCountId: number | null;
  reasonCode: string;
  statusCode: string;
  adjustedAt: string | null;
  erpMessageQueued: boolean | null;
}

export const toAdjustmentSummaryView = (
  data: InventoryAdjustmentResponse,
): AdjustmentSummaryView => ({
  inventoryAdjustmentId: data.inventoryAdjustmentId,
  inventoryAdjustmentNo: data.inventoryAdjustmentNo,
  inventoryCountId: data.inventoryCountId ?? null,
  reasonCode: data.reasonCode,
  statusCode: data.statusCode,
  adjustedAt: data.adjustedAt ?? null,
  erpMessageQueued: data.erpMessageQueued ?? null,
});

export interface AdjustmentLineView {
  inventoryAdjustmentLineId: number;
  lineNo: number;
  itemId: number;
  lotId: number | null;
  uomId: number;
  adjustmentQty: number;
}

export const toAdjustmentLineView = (
  data: InventoryAdjustmentLineResponse,
): AdjustmentLineView => ({
  inventoryAdjustmentLineId: data.inventoryAdjustmentLineId,
  lineNo: data.lineNo,
  itemId: data.itemId,
  lotId: data.lotId ?? null,
  uomId: data.uomId,
  adjustmentQty: data.adjustmentQty,
});

export interface AdjustmentDetailView {
  summary: AdjustmentSummaryView;
  lines: AdjustmentLineView[];
}

export const toAdjustmentDetailView = (
  data: InventoryAdjustmentDetailResponse,
): AdjustmentDetailView => ({
  summary: toAdjustmentSummaryView(data.inventoryAdjustment),
  lines: data.lines.map(toAdjustmentLineView),
});

export const toPostedAdjustmentView = (
  data: components['schemas']['InventoryAdjustment'],
): PostedAdjustmentView => ({
  adjustedAt: data.adjustedAt ?? null,
  statusCode: data.statusCode,
});

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface LotLookupEntry extends LookupEntry {
  itemId: string;
}

export interface SelectOption {
  value: string;
  label: string;
}

export const readableName = (value: string, whenMissing: string): string =>
  value.trim() === '' ? whenMissing : value;

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
