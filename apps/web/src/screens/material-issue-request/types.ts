import type { MaterialComponents, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatQty } from '../../patterns/package-qty';
import type { PackageFitNote } from '../../patterns/package-fit-tip';

type WorkOrderResponse = components['schemas']['WorkOrder'];
type ShortageLineResponse = MaterialComponents['schemas']['MaterialIssueShortageLine'];

export type MaterialIssueRequestCreate = components['schemas']['MaterialIssueRequestCreate'];
export type MaterialIssueRequestCreated = components['schemas']['MaterialIssueRequestCreated'];
type MaterialIssueRequestForward = components['schemas']['MaterialIssueRequest'];
export type MaterialIssueRequestCreateLine =
  components['schemas']['MaterialIssueRequestCreateLine'];

export type PageMeta = components['schemas']['PageMeta'];

export interface WorkOrderView {
  workOrderId: number;
  workOrderNo: string;
  itemId: number;
  itemCode: string | null;
  orderQty: number;
  uomId: number;
  routingOperationName: string | null;
  workOrderTypeCode: string;
}

export const toWorkOrderView = (data: WorkOrderResponse): WorkOrderView => ({
  workOrderId: data.workOrderId,
  workOrderNo: data.workOrderNo,
  itemId: data.itemId,
  itemCode: data.itemCode ?? null,
  orderQty: data.orderQty,
  uomId: data.uomId,
  routingOperationName: data.routingOperationName ?? null,
  workOrderTypeCode: data.workOrderTypeCode,
});

export interface WorkOrderListResult {
  items: WorkOrderView[];
  page: PageMeta;
}

export interface ShortageLineView {
  itemId: number;
  bomComponentId: number | null;
  uomId: number;
  requiredQty: number;
  issuedQty: number;
  shortageQty: number;
  conversionSource?: 'ITEM' | 'COMMON' | 'NONE' | null;
}

export const toShortageLineView = (data: ShortageLineResponse): ShortageLineView => ({
  itemId: data.itemId,
  bomComponentId: data.bomComponentId ?? null,
  uomId: data.uomId,
  requiredQty: data.requiredQty,
  issuedQty: data.issuedQty,
  shortageQty: data.shortageQty,
  ...(data.conversionSource == null ? {} : { conversionSource: data.conversionSource }),
});

export interface ExistingRequestView {
  materialIssueRequestId: number;
  issueRequestNo: string;
  statusCode: string;
  statusLabel: string;
  requiredAt: string | null;
}

export interface ExistingRequestListResult {
  items: ExistingRequestView[];
  total: number;
}

export const statusLabelOf = (
  data: Pick<MaterialIssueRequestForward, 'statusCode' | 'displayStatus'>,
): string =>
  (data.displayStatus === undefined
    ? undefined
    : messages.materialIssueRequest.status[data.displayStatus]) ?? data.statusCode;

export const toExistingRequestView = (
  data: Pick<
    MaterialIssueRequestForward,
    'materialIssueRequestId' | 'issueRequestNo' | 'statusCode' | 'requiredAt' | 'displayStatus'
  >,
): ExistingRequestView => ({
  materialIssueRequestId: data.materialIssueRequestId,
  issueRequestNo: data.issueRequestNo,
  statusCode: data.statusCode,
  statusLabel: statusLabelOf(data),
  requiredAt: data.requiredAt ?? null,
});

export interface CreatedRequestItem {
  issueRequestNo: string;
  statusLabel: string;
  sourceWarehouseName: string | null;
  lineCount: number | null;
}

export interface CreatedRequestView {
  requests: CreatedRequestItem[];
  overridden: boolean;
  packageNotes: PackageFitNote[];
}

export const toCreatedRequestView = (
  data: MaterialIssueRequestCreated,
  body: Pick<MaterialIssueRequestCreate, 'acceptPlannedOverride'>,
): CreatedRequestView => ({
  requests: (data.requests ?? [data.materialIssueRequest]).map((request) => ({
    issueRequestNo: request.issueRequestNo,
    statusLabel: statusLabelOf(request),
    sourceWarehouseName: request.sourceWarehouseName ?? null,
    lineCount: request.lineCount ?? null,
  })),
  overridden: body.acceptPlannedOverride === true,
  packageNotes: (data.lines ?? []).flatMap((line) =>
    line.requiredQty == null || line.packageQty == null
      ? []
      : [
          {
            item: line.itemName ?? line.itemCode ?? '',
            note: messages.packageFit.requested(
              line.itemName ?? line.itemCode ?? '',
              formatQty(line.requestedQty),
              formatQty(line.requiredQty),
              formatQty(line.packageQty),
              line.uomCode ?? '',
            ),
          },
        ],
  ),
});

export interface MaterialIssueLineDraft {
  key: string;
  origin: 'shortage' | 'manual';
  bomComponentId: number | null;
  itemId: string;
  uomId: string;
  requiredQty: number | null;
  issuedQty: number | null;
  shortageQty: number | null;
  requestedQty: string;
  conversionUnavailable?: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}
