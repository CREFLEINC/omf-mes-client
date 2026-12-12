import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type InventoryCountResponse = components['schemas']['InventoryCount'];
type InventoryCountSummaryResponse = components['schemas']['InventoryCountSummary'];
type InventoryCountLineResponse = components['schemas']['InventoryCountLine'];
type InventoryCountDetailResponse = components['schemas']['InventoryCountDetailResponse'];

export type PageMeta = components['schemas']['PageMeta'];

const t = messages.stocktaking;

export interface CountView {
  inventoryCountId: number;
  inventoryCountNo: string;
  countTypeCode: string;
  warehouseId: number;
  plannedDate: string;
  blindCount: boolean;
  statusCode: string;
}

export const toCountView = (data: InventoryCountResponse): CountView => ({
  inventoryCountId: data.inventoryCountId,
  inventoryCountNo: data.inventoryCountNo,
  countTypeCode: data.countTypeCode,
  warehouseId: data.warehouseId,
  plannedDate: data.plannedDate,
  blindCount: data.blindCount,
  statusCode: data.statusCode,
});

export interface CountSummaryView {
  plannedCount: number;
  countedCount: number;
  uncountedCount: number;
  varianceCount: number;
  closable?: boolean;
  closeBlockedReasonCode?: string | null;
}

export const toCountSummaryView = (data: InventoryCountSummaryResponse): CountSummaryView => ({
  plannedCount: data.plannedCount,
  countedCount: data.countedCount,
  uncountedCount: data.uncountedCount,
  varianceCount: data.varianceCount,
  closable: data.closable,
  closeBlockedReasonCode: data.closeBlockedReasonCode ?? null,
});

export interface CountDetailView {
  count: CountView;
  summary: CountSummaryView;
}

export const toCountDetailView = (data: InventoryCountDetailResponse): CountDetailView => ({
  count: toCountView(data.inventoryCount),
  summary: toCountSummaryView(data.summary),
});

const readOptionalQty = (value: number | undefined): number | null =>
  typeof value === 'number' ? value : null;

export interface CountLineView {
  inventoryCountLineId: number;
  lineNo: number;
  locationId: number;
  itemId: number;
  lotId: number | null;
  systemQty: number | null;
  counted: boolean;
  countedQty: number;
  varianceQty: number | null;
  uomId: number;
  varianceReasonCode: string | null;
}

export const toCountLineView = (data: InventoryCountLineResponse): CountLineView => ({
  inventoryCountLineId: data.inventoryCountLineId,
  lineNo: data.lineNo,
  locationId: data.locationId,
  itemId: data.itemId,
  lotId: data.lotId ?? null,
  systemQty: readOptionalQty(data.systemQty),
  counted: data.counted,
  countedQty: data.countedQty,
  varianceQty: data.counted ? readOptionalQty(data.varianceQty) : null,
  uomId: data.uomId,
  varianceReasonCode: data.varianceReasonCode ?? null,
});

export interface CountListResult {
  items: CountView[];
  page: PageMeta;
}

export interface CountLineListResult {
  items: CountLineView[];
  page: PageMeta;
}

export type ResultView =
  | { kind: 'opened'; countNo: string }
  | {
      kind: 'closed';
      inventoryCountId: number;
      warehouseId: number;
      countNo: string;
      statusCode: string;
      summary: CountSummaryView;
    };

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export type StocktakingCodeKey = 'countType' | 'varianceReason';

export const describeBlindCount = (blindCount: boolean): string =>
  blindCount ? t.values.blindYes : t.values.blindNo;
