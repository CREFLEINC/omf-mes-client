import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.disposalIssue;

export type ReceiptResponse = components['schemas']['GoodsReceipt'];
export type ReceiptLineResponse = components['schemas']['GoodsReceiptLine'];
export type BalanceResponse = components['schemas']['InventoryBalance'];
export type WarehouseResponse = components['schemas']['Warehouse'];

export type IssueResponse = components['schemas']['GoodsIssue'];
export type IssueLineResponse = components['schemas']['GoodsIssueLine'];

export type ApprovalRequestDetailResponse = components['schemas']['ApprovalRequestDetail'];
export type ApprovalStepResponse = components['schemas']['ApprovalStep'];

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

export type BalanceGroupBy = BalanceResponse['groupBy'];

export interface BalanceView {
  groupBy: BalanceGroupBy;
  lotId: number | null;
  onHandQty: number;
  uomId: number;
}

export const toBalanceView = (data: BalanceResponse): BalanceView => ({
  groupBy: data.groupBy,
  lotId: data.lotId ?? null,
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
}

export interface IssueView {
  goodsIssueId: number;
  goodsIssueNo: string;
  issueTypeCode: string;
  sourceWarehouseId: number;
  issuedAt: string;
  statusCode: string;
  reasonCode: string | null;
  destinationTypeCode: string | null;
  destinationId: number | null;
  approvalRequestId: number | null;
  erpMessageQueued: boolean | null;
}

export const toIssueView = (data: IssueResponse): IssueView => ({
  goodsIssueId: data.goodsIssueId,
  goodsIssueNo: data.goodsIssueNo,
  issueTypeCode: data.issueTypeCode,
  sourceWarehouseId: data.sourceWarehouseId,
  issuedAt: data.issuedAt,
  statusCode: data.statusCode,
  reasonCode: data.reasonCode ?? null,
  destinationTypeCode: data.destinationTypeCode ?? null,
  destinationId: data.destinationId ?? null,
  approvalRequestId: data.approvalRequestId ?? null,
  erpMessageQueued: data.erpMessageQueued ?? null,
});

export interface IssueLineView {
  goodsIssueLineId: number;
  itemId: number;
  lotId: number;
  issueQty: number;
  uomId: number;
  sourceLocationId: number;
  inventoryTransactionLineId: number | null;
}

export const toIssueLineView = (data: IssueLineResponse): IssueLineView => ({
  goodsIssueLineId: data.goodsIssueLineId,
  itemId: data.itemId,
  lotId: data.lotId,
  issueQty: data.issueQty,
  uomId: data.uomId,
  sourceLocationId: data.sourceLocationId,
  inventoryTransactionLineId: data.inventoryTransactionLineId ?? null,
});

export interface IssueListResult {
  items: IssueView[];
  page: PageMeta;
}

export interface IssueDetailResult {
  issue: IssueView;
  lines: IssueLineView[];
}

export const toIssueDetailResult = (data: {
  goodsIssue: IssueResponse;
  lines: IssueLineResponse[];
}): IssueDetailResult => ({
  issue: toIssueView(data.goodsIssue),
  lines: data.lines.map(toIssueLineView),
});

export type DisposalCodeKey = 'issueType' | 'sourceDocumentType' | 'reason';

export interface DisposalDraft {
  readonly codes: Readonly<Record<DisposalCodeKey, string>>;
  readonly issuedDate: string;
  readonly issuedTime: string;
  readonly remarks: string;
  readonly isSelfDisposal: boolean;
  readonly disposalPartnerId: string;
  readonly reason: string;
}

export const EMPTY_DISPOSAL_DRAFT: DisposalDraft = {
  codes: {
    issueType: '',
    sourceDocumentType: '',
    reason: '',
  },
  issuedDate: '',
  issuedTime: '',
  remarks: '',
  isSelfDisposal: false,
  disposalPartnerId: '',
  reason: '',
};

export const withSelfDisposal = (draft: DisposalDraft, isSelfDisposal: boolean): DisposalDraft =>
  isSelfDisposal
    ? { ...draft, isSelfDisposal: true, disposalPartnerId: '' }
    : { ...draft, isSelfDisposal: false };

export const hasAnyDisposalDraftValue = (draft: DisposalDraft): boolean =>
  Object.values(draft.codes).some((code) => code !== '') ||
  draft.issuedDate !== '' ||
  draft.issuedTime !== '' ||
  draft.remarks !== '' ||
  draft.isSelfDisposal ||
  draft.disposalPartnerId !== '' ||
  draft.reason !== '';

export const readableName = (value: string, whenMissing: string): string =>
  value.trim() === '' ? whenMissing : value;

export const toReasonLines = (reason: string): string[] =>
  reason.trim() === '' ? [t.values.emptyReason] : reason.split(/\r?\n/);

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface WarehouseEntry extends LookupEntry {
  warehouseTypeCode: string;
  plantId?: number;
}

export interface LotEntry extends LookupEntry {
  held: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
