import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

export type ReceiptResponse = components['schemas']['GoodsReceipt'];
export type ReceiptLineResponse = components['schemas']['GoodsReceiptLine'];
export type BalanceResponse = components['schemas']['InventoryBalance'];
export type IssueResponse = components['schemas']['GoodsIssue'];
export type IssueLineResponse = components['schemas']['GoodsIssueLine'];

export type PageMeta = components['schemas']['PageMeta'];

export interface ReceiptView {
  goodsReceiptId: number;
  goodsReceiptNo: string;
  receiptTypeCode: string;
  warehouseId: number;
  receiptDatetime: string;
  statusCode: string;
}

export const toReceiptView = (data: ReceiptResponse): ReceiptView => ({
  goodsReceiptId: data.goodsReceiptId,
  goodsReceiptNo: data.goodsReceiptNo,
  receiptTypeCode: data.receiptTypeCode,
  warehouseId: data.warehouseId,
  receiptDatetime: data.receiptDatetime,
  statusCode: data.statusCode,
});

export interface ReceiptLineView {
  goodsReceiptLineId: number;
  itemId: number;
  lotId: number;
  receiptQty: number;
  uomId: number;
  destinationLocationId: number;
}

export const toReceiptLineView = (data: ReceiptLineResponse): ReceiptLineView => ({
  goodsReceiptLineId: data.goodsReceiptLineId,
  itemId: data.itemId,
  lotId: data.lotId,
  receiptQty: data.receiptQty,
  uomId: data.uomId,
  destinationLocationId: data.destinationLocationId,
});

export interface BalanceView {
  lotId: number | null;
  locationId: number | null;
  onHandQty: number;
  uomId: number;
}

export const toBalanceView = (data: BalanceResponse): BalanceView => ({
  lotId: data.lotId ?? null,
  locationId: data.locationId ?? null,
  onHandQty: data.onHandQty,
  uomId: data.uomId,
});

export interface ReceiptListResult {
  items: ReceiptView[];
  page: PageMeta;
}

export interface ReceiptDetailResult {
  receipt: ReceiptView;
  lines: ReceiptLineView[];
  inboundReceiptId: number | null;
}

export interface ReturnIssueView {
  goodsIssueId: number;
  goodsIssueNo: string;
  sourceDocumentTypeCode: string;
  sourceDocumentId: number;
  sourceWarehouseId: number;
  supplierName: string | null;
  statusCode: string;
  reasonCode: string | null;
  issuedAt: string;
  remarks: string;
  leadItemId: number | null;
  leadItemCode: string;
  itemCount: number;
  postedAt: string | null;
  postedByName: string | null;
  versionNo: number | null;
}

export const toReturnIssueView = (data: IssueResponse): ReturnIssueView => ({
  goodsIssueId: data.goodsIssueId,
  goodsIssueNo: data.goodsIssueNo,
  sourceDocumentTypeCode: data.sourceDocumentTypeCode,
  sourceDocumentId: data.sourceDocumentId,
  sourceWarehouseId: data.sourceWarehouseId,
  supplierName: data.destinationPartnerName ?? null,
  statusCode: data.statusCode,
  reasonCode: data.reasonCode ?? null,
  issuedAt: data.issuedAt,
  remarks: data.remarks ?? '',
  leadItemId: data.leadItem?.itemId ?? null,
  leadItemCode: data.leadItem?.itemCode ?? '',
  itemCount: data.itemCount,
  postedAt: data.postedAt ?? null,
  postedByName: data.postedByName ?? null,
  versionNo: data.versionNo ?? null,
});

export interface ReturnIssueLineView {
  goodsIssueLineId: number;
  itemId: number;
  lotId: number;
  lotNo: string;
  issueQty: number;
  uomId: number;
  sourceLocationId: number;
}

export const toReturnIssueLineView = (data: IssueLineResponse): ReturnIssueLineView => ({
  goodsIssueLineId: data.goodsIssueLineId,
  itemId: data.itemId,
  lotId: data.lotId,
  lotNo: data.lotNo,
  issueQty: data.issueQty,
  uomId: data.uomId,
  sourceLocationId: data.sourceLocationId,
});

export interface ReturnIssueListResult {
  items: ReturnIssueView[];
  page: PageMeta;
}

export interface ReturnIssueDetailResult {
  issue: ReturnIssueView;
  lines: ReturnIssueLineView[];
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  plantId?: number;
}

export interface LotEntry extends LookupEntry {
  held: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export type ReturnCodeKey = 'issueType' | 'sourceDocumentType' | 'destinationType' | 'reason';

export interface ReturnDraft {
  readonly supplier: string;
  readonly codes: Readonly<Record<ReturnCodeKey, string>>;
  readonly issuedDate: string;
  readonly issuedTime: string;
  readonly replacementExpected: boolean;
  readonly sendToErp: boolean;
  readonly remarks: string;
}

export const EMPTY_RETURN_DRAFT: ReturnDraft = {
  supplier: '',
  codes: { issueType: '', sourceDocumentType: '', destinationType: '', reason: '' },
  issuedDate: '',
  issuedTime: '',
  replacementExpected: false,
  sendToErp: true,
  remarks: '',
};

export const hasAnyReturnDraftValue = (draft: ReturnDraft): boolean =>
  draft.supplier !== '' ||
  Object.values(draft.codes).some((code) => code !== '') ||
  draft.issuedDate !== '' ||
  draft.issuedTime !== '' ||
  draft.replacementExpected ||
  !draft.sendToErp ||
  draft.remarks !== '';

export interface ReturnResultLineView {
  itemId: number;
  lotId: number;
  issueQty: number;
  uomId: number;
}

export interface ReturnResultView {
  goodsIssueId: number;
  goodsIssueNo: string;
  statusCode: string;
  lines: ReturnResultLineView[];
}

export const toReturnResultView = (
  issue: IssueResponse,
  lines: readonly IssueLineResponse[],
): ReturnResultView => ({
  goodsIssueId: issue.goodsIssueId,
  goodsIssueNo: issue.goodsIssueNo,
  statusCode: issue.statusCode,
  lines: lines.map((line) => ({
    itemId: line.itemId,
    lotId: line.lotId,
    issueQty: line.issueQty,
    uomId: line.uomId,
  })),
});

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
