import type { components, paths } from './generated/api';

type Schemas = components['schemas'];
type QueryOf<P extends keyof paths> = NonNullable<
  NonNullable<paths[P]['get']>['parameters']['query']
>;

export type MaterialPackage = Schemas['MaterialPackage'];
export type MaterialPackageInput = Schemas['MaterialPackageInput'];
export type MaterialLotSummary = Schemas['MaterialLotSummary'];
export type MaterialLotLifecycleCode = MaterialLotSummary['lifecycleStatusCode'];
export type WaitingMaterialLotGroup = Schemas['WaitingMaterialLotGroup'];
export type MaterialLotBatchCreate = Schemas['MaterialLotBatchCreate'];
export type MaterialLotBatchCreated = Schemas['MaterialLotBatchCreated'];
export type MaterialLotVoidResult = Schemas['MaterialLotVoidResult'];

export type MaterialLotPair = Schemas['MaterialLotPair'];
export type MaterialLotPairSupplier = Schemas['MaterialLotPairSupplier'];
export type MaterialLotPairItem = Schemas['MaterialLotPairItem'];
export type MaterialLotPairDefaultsStatus = MaterialLotPair['defaultsStatus'];
export type MaterialLotSupplier = Schemas['MaterialLotSupplier'];
export type MaterialLotTabRow = Schemas['MaterialLotTabRow'];
export type MaterialLotTab = QueryOf<'/logistics/material-lots'>['tab'];
export type MaterialLotGeneration = Schemas['MaterialLotGeneration'];
export type MaterialLotGenerationStatus = MaterialLotGeneration['status'];
export type MaterialLotRevise = Schemas['MaterialLotRevise'];
export type MaterialLotDivide = Schemas['MaterialLotDivide'];
export type MaterialLotDivided = Schemas['MaterialLotDivided'];
export type MaterialLotPurchaseOrder = Schemas['MaterialLotPurchaseOrder'];
export type MaterialLotPurchaseOrderLine = Schemas['MaterialLotPurchaseOrderLine'];

export type InboundLot = Schemas['InboundLot'];
export type InboundLotDetail = Schemas['InboundLotDetail'];
export type InboundLotMaterialLot = Schemas['InboundLotMaterialLot'];
export type InboundLotBulkCloseItem = Schemas['InboundLotBulkCloseItem'];
export type InboundLotClosed = Schemas['InboundLotClosed'];
export type InboundLotListQuery = QueryOf<'/logistics/inbound-lots'>;
export type InboundLotReopenReasonCode = NonNullable<InboundLot['reopenReasonCode']>;
export type InboundLotPoAllocation = Schemas['InboundLotPoAllocation'];
export type InboundLotReceive = Schemas['InboundLotReceive'];
export type InboundLotReceiveResult = Schemas['InboundLotReceiveResult'];
export type InboundLotReceiveRejectionCode =
  Schemas['InboundLotReceiveRejection']['rejectedLots'][number]['reasonCode'];
export type InboundLotSplitPreview = Schemas['InboundLotSplitPreview'];
export type InboundLotSplitResult = Schemas['InboundLotSplitResult'];

export type InboundLotFinalizeBlocker = Schemas['InboundLotFinalizeBlocker'];
export type InboundLotFinalizeBlockerCode = InboundLotFinalizeBlocker['code'];
export type InboundLotAllocationCandidate = Schemas['InboundLotAllocationCandidate'];
export type InboundLotReplacement = Schemas['InboundLotReplacement'];
export type InboundLotReplacementCandidate = Schemas['InboundLotReplacementCandidate'];
export type InboundLotCustomsMissing = Schemas['InboundLotCustomsMissing'];
export type InboundLotCustomsMissingLine = Schemas['InboundLotCustomsMissingLine'];
export type InboundLotWorkRecordErrorDetails = NonNullable<
  Schemas['InboundLotWorkRecordError']['details']
>;

export type InspectionRequestForward = Schemas['InspectionRequest'];
export type InspectionLotForward = Schemas['InspectionRequestLot'];
export type InspectionResultSummaryForward = Schemas['InspectionRequestResultSummary'];
export type InspectionLotJudgmentForward = Schemas['InspectionRequestLotJudgment'];
export type InspectionRequestEventForward = Schemas['InspectionRequestEvent'];
export type InspectionConfirmBlockerCode = Schemas['InspectionConfirmCancelBlocker']['code'];
export type InspectionAqlPlanForward = Schemas['InspectionAqlPlan'];

export const isInboundLotInspection = (request: { targetTypeCode: string }): boolean =>
  request.targetTypeCode === 'INBOUND_LOT';

export const isTransferArrivalInspection = (request: { targetTypeCode: string }): boolean =>
  request.targetTypeCode === 'TRANSFER_ARRIVAL';

export const isLotGroupInspection = (request: { targetTypeCode: string }): boolean =>
  isInboundLotInspection(request) || isTransferArrivalInspection(request);

export type InspectionResultForward005 = Schemas['InspectionResult'];
export type NonconformanceForward005 = Schemas['Nonconformance'];
export type NonconformanceLotForward005 = Schemas['NonconformanceLot'];
export type NonconformanceIqcResultRefForward005 = Schemas['NonconformanceIqcResultRef'];
export type DispositionDecisionCreateForward005 = Schemas['DispositionDecisionCreate'];
export type DispositionDecisionCreatedForward005 = Schemas['DispositionDecision'];
export type ConcessionCreateForward005 = Schemas['ConcessionCreate'];
export type ConcessionCreatedForward005 = Schemas['Concession'];

export type LotForward = Schemas['Lot'];
export type ApprovalTargetForward = Schemas['ApprovalTarget'];
export type ApprovalRequestDetailForward = Schemas['ApprovalRequestDetail'];

export type ReceivingInboundLot = Schemas['ReceivingInboundLot'];
export type PurchaseOrderLineListItemForward = Schemas['PurchaseOrderLineListItem'];
export type InboundLotProgressForward = Schemas['InboundLotProgress'];
export type InventoryBalanceForward = Schemas['InventoryBalance'];
export type LotQualityStatusForward = Schemas['LotQualityStatus'];

export type InboundReceiptLineMaterialLot = NonNullable<
  Schemas['InboundReceiptLine']['materialLots']
>[number];
type ReceiptDefaultIssueCode = Schemas['ReceiptDefaults']['issues'][number]['code'];
export const GOODS_RECEIPT_INBOUND_LOT_RECEIVING_CODE =
  'INBOUND_LOT_RECEIVING' satisfies ReceiptDefaultIssueCode;
