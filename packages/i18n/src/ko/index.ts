/**
 * 한국어 화면 문구. 화면에 보이는 텍스트의 정본이다.
 *
 * 작성 규칙
 * - 비활성 컨트롤의 사유는 「무엇이 막혔는지 + 어떻게 풀 수 있는지」를 함께 담는다. 감추지 않는다.
 * - 비활성 사유는 그 컨트롤의 이름으로 시작한다. 주어가 없으면 사유가 붙은 대상이
 *   시각적으로 끊겼을 때 복원할 단서가 없다. 여러 컨트롤이 공유하는 안내는 예외다.
 * - 구현 사정을 드러내는 말(내부 절차·기술 스택·시스템 구성)과 내부 이슈 번호를 넣지 않는다.
 *   사용자가 쓰지 않는 말은 화면에 내지 않는다.
 *
 * 파일 배치
 * - 문구는 화면마다 파일 하나다. 새 화면은 `ko/<화면>.ts`를 만들고 아래 목록에 한 줄을 더한다.
 * - 한 파일에 모아 두던 것을 쪼갠 이유는 팀이 여럿이어서다 — 모두가 같은 파일 끝에
 *   블록을 덧붙이면 서로 다른 화면을 만들면서도 매번 같은 자리에서 만난다.
 */

import { common } from './common';
import { popChrome } from './pop-chrome';
import { popUniform } from './pop-uniform';
import { conflict } from './conflict';
import { stateLocked } from './state-locked';
import { httpError } from './http-error';
import { save } from './save';
import { editability } from './editability';
import { pendingCode } from './pending-code';
import { warehouseLocation } from './warehouse-location';
import { routing } from './routing';
import { defectCauseCode } from './defect-cause-code';
import { defectReason } from './defect-reason';
import { erpInbound } from './erp-inbound';
import { erpRefresh } from './erp-refresh';
import { erpOutbound } from './erp-outbound';
import { integrationSync } from './integration-sync';
import { erpBom } from './erp-bom';
import { erpEmployee } from './erp-employee';
import { erpItem } from './erp-item';
import { erpProductionOrder } from './erp-production-order';
import { inspectionStandard } from './inspection-standard';
import { commonCode } from './common-code';
import { itemExtendedAttrs } from './item-extended-attrs';
import { itemPicker } from './item-picker';
import { resourcePicker } from './resource-picker';
import { masterChange } from './master-change';
import { usersRoles } from './users-roles';
import { inboundSchedule } from './inbound-schedule';
import { stockStatus } from './stock-status';
import { goodsIssueQr } from './goods-issue-qr';
import { popDirectLotLabel } from './pop-direct-lot-label';
import { popToolLabel } from './pop-tool-label';
import { stockDirectRegistration } from './stock-direct-registration';
import { goodsReceipt } from './goods-receipt';
import { stocktaking } from './stocktaking';
import { supplierReturn } from './supplier-return';
import { disposalIssue } from './disposal-issue';
import { approvalRoute } from './approval-route';
import { approvalInbox } from './approval-inbox';
import { login } from './login';
import { session } from './session';
import { stockAdjust } from './stock-adjust';
import { passwordChange } from './password-change';
import { documentProgress } from './document-progress';
import { notificationCenter } from './notification-center';
import { alarmRecipientSettings } from './alarm-recipient-settings';
import { handoverAlertSettings } from './handover-alert-settings';
import { plantWorkingDays } from './plant-working-days';
import { materialIssueStatus } from './material-issue-status';
import { packageFit } from './package-fit';
import { productionWarehouseReplenishment } from './production-warehouse-replenishment';
import { materialLotIssue } from './material-lot-issue';
import { inboundWorkRecord } from './inbound-work-record';
import { shiftManagement } from './shift-management';
import { zaloConnection } from './zalo-connection';
import { dispatchHistory } from './dispatch-history';
import { iqcInspection } from './iqc-inspection';
import { partsIqcInspection } from './parts-iqc-inspection';
import { pqcInspection } from './pqc-inspection';
import { productionResult } from './production-result';
import { equipmentMaster } from './equipment-master';
import { productionOrder } from './production-order';
import { erpPurchaseOrder } from './erp-purchase-order';
import { erpSalesOrder } from './erp-sales-order';
import { erpPartner } from './erp-partner';
import { erpCommonCode } from './erp-common-code';
import { gaugeMaster } from './gauge-master';
import { toolMaster } from './tool-master';
import { workCalendar } from './work-calendar';
import { collectionChannel } from './collection-channel';
import { shotConversion } from './shot-conversion';
import { lotStatusTransition } from './lot-status-transition';
import { workOrder } from './work-order';
import { workOrderClose } from './work-order-close';
import { workOrderRelease } from './work-order-release';
import { suspiciousMaterialHold } from './suspicious-material-hold';
import { shipmentSchedule } from './shipment-schedule';
import { materialInputScan } from './material-input-scan';
import { dispositionDecision } from './disposition-decision';
import { dispositionRequest } from './disposition-request';
import { stockReinstatement } from './stock-reinstatement';
import { returnReceipt } from './return-receipt';
import { emergencyWorkOrder } from './emergency-work-order';
import { workStart } from './work-start';
import { workPrecheckGate } from './work-precheck-gate';
import { workOrderProgress } from './work-order-progress';
import { lotTrace } from './lot-trace';
import { traceTree } from './trace-tree';
import { materialLocation } from './material-location';
import { stockInquiry } from './stock-inquiry';
import { materialPicking } from './material-picking';
import { toolUsage } from './tool-usage';
import { shipmentRequestCreate } from './shipment-request-create';
import { shipmentProcessing } from './shipment-processing';
import { dashboard } from './dashboard';
import { downtimeRegister } from './downtime-register';
import { downtimeSummary } from './downtime-summary';
import { gaugeCalibration } from './gauge-calibration';
import { equipmentFailure } from './equipment-failure';
import { maintenanceOrder } from './maintenance-order';
import { maintenanceResult } from './maintenance-result';
import { toolPmOrder } from './tool-pm-order';
import { notice } from './notice';
import { warehouseLayout } from './warehouse-layout';
import { terminalProcessMap } from './terminal-process-map';
import { toolPmResult } from './tool-pm-result';
import { materialIssueRequest } from './material-issue-request';
import { deviceRegistration } from './device-registration';
import { equipmentFailureReport } from './equipment-failure-report';
import { outboxPending } from './outbox-pending';
import { outboxRejections } from './outbox-rejections';
import { equipmentInspection } from './equipment-inspection';
import { oqcInspection } from './oqc-inspection';
import { judgmentConfirm } from './judgment-confirm';
import { expeditedShipment } from './expedited-shipment';
import { shipmentConfirm } from './shipment-confirm';
import { poChangeReview } from './po-change-review';
import { repairRoundtrip } from './repair-roundtrip';
import { productPicking } from './product-picking';
import { productReceipt } from './product-receipt';
import { inboundReceipt } from './inbound-receipt';
import { inboundClose } from './inbound-close';
import { iqcInboundLot } from './iqc-inbound-lot';
import { putaway } from './putaway';
import { recycleEntry } from './recycle-entry';
import { inboundVariance } from './inbound-variance';
import { temporaryPutaway } from './temporary-putaway';
import { putawayHistory } from './putaway-history';
import { shellHome } from './shell-home';
import { taskFlow } from './task-flow';
import { shellNav } from './shell-nav';
import { workerAssignment } from './worker-assignment';
import { popLocationLabel } from './pop-location-label';
import { popLabelHistory } from './pop-label-history';
import { popInspectionHistory } from './pop-inspection-history';
import { popShipmentHistory } from './pop-shipment-history';
import { popStockInquiry } from './pop-stock-inquiry';
import { popWorkHistory } from './pop-work-history';
import { inspectionDocuments } from './inspection-documents';
import { inspectionHistory } from './inspection-history';
import { fourMInputs } from './four-m-inputs';
import { lotGenealogy } from './lot-genealogy';
import { pqcInspectionRegister } from './pqc-inspection-register';
import { inspectionLevel } from './inspection-level';
import { inspectionSheet } from './inspection-sheet';
import { inspectionSheetPrint } from './inspection-sheet-print';
import { inspectionSheetTemplate } from './inspection-sheet-template';
import { inspectionSheetEntry } from './inspection-sheet-entry';
import { materialDefect } from './material-defect';
import { popOqcInspection } from './pop-oqc-inspection';
import { popShipmentComplete } from './pop-shipment-complete';
import { productLotSplit } from './product-lot-split';
import { productLotSplitConfirm } from './product-lot-split-confirm';
import { materialReturn } from './material-return';
import { productionIssue } from './production-issue';
import { fieldReturn } from './field-return';
import { popMaterialLotLabel } from './pop-material-lot-label';
import { reworkResultRegister } from './rework-result-register';
import { runningChange } from './running-change';
import { workHoldRegister } from './work-hold-register';
import { shopfloorReceipt } from './shopfloor-receipt';
import { stockTransfer } from './stock-transfer';
import { locationMove } from './location-move';
import { physicalCount } from './physical-count';
import { lotStatusHistory } from './lot-status-history';
import { inspectionResultInsights } from './inspection-result-insights';
import { productDisposalRequest } from './product-disposal-request';
import { productionPlan } from './production-plan';
import { screenPatterns } from './screen-patterns';
import { erpWorkOrderFlow } from './erp-work-order-flow';

export const ko = {
  popChrome,
  popUniform,
  common,
  conflict,
  stateLocked,
  httpError,
  save,
  editability,
  pendingCode,
  warehouseLocation,
  routing,
  defectCauseCode,
  defectReason,
  erpInbound,
  erpRefresh,
  erpOutbound,
  integrationSync,
  erpBom,
  erpEmployee,
  erpItem,
  erpProductionOrder,
  inspectionStandard,
  commonCode,
  itemExtendedAttrs,
  itemPicker,
  resourcePicker,
  masterChange,
  usersRoles,
  inboundSchedule,
  stockStatus,
  goodsIssueQr,
  popDirectLotLabel,
  popToolLabel,
  stockDirectRegistration,
  goodsReceipt,
  stocktaking,
  supplierReturn,
  disposalIssue,
  approvalRoute,
  approvalInbox,
  login,
  session,
  stockAdjust,
  passwordChange,
  documentProgress,
  notificationCenter,
  alarmRecipientSettings,
  handoverAlertSettings,
  plantWorkingDays,
  materialIssueStatus,
  packageFit,
  productionWarehouseReplenishment,
  materialLotIssue,
  inboundWorkRecord,
  shiftManagement,
  zaloConnection,
  dispatchHistory,
  iqcInspection,
  partsIqcInspection,
  pqcInspection,
  productionResult,
  equipmentMaster,
  productionOrder,
  erpPurchaseOrder,
  erpSalesOrder,
  erpPartner,
  erpCommonCode,
  gaugeMaster,
  toolMaster,
  workCalendar,
  collectionChannel,
  shotConversion,
  lotStatusTransition,
  workOrder,
  workOrderClose,
  workOrderRelease,
  suspiciousMaterialHold,
  shipmentSchedule,
  materialInputScan,
  dispositionDecision,
  dispositionRequest,
  stockReinstatement,
  returnReceipt,
  emergencyWorkOrder,
  workOrderProgress,
  lotTrace,
  traceTree,
  materialLocation,
  stockInquiry,
  materialPicking,
  shipmentRequestCreate,
  shipmentProcessing,
  dashboard,
  downtimeRegister,
  downtimeSummary,
  gaugeCalibration,
  equipmentFailure,
  maintenanceOrder,
  maintenanceResult,
  toolPmOrder,
  notice,
  warehouseLayout,
  terminalProcessMap,
  toolPmResult,
  materialIssueRequest,
  deviceRegistration,
  equipmentFailureReport,
  outboxPending,
  outboxRejections,
  equipmentInspection,
  oqcInspection,
  judgmentConfirm,
  expeditedShipment,
  shipmentConfirm,
  toolUsage,
  repairRoundtrip,
  productPicking,
  productReceipt,
  inboundReceipt,
  inboundClose,
  iqcInboundLot,
  putaway,
  recycleEntry,
  inboundVariance,
  temporaryPutaway,
  putawayHistory,
  poChangeReview,
  shellHome,
  taskFlow,
  shellNav,
  workerAssignment,
  popLocationLabel,
  popLabelHistory,
  popInspectionHistory,
  popShipmentHistory,
  popStockInquiry,
  popWorkHistory,
  inspectionDocuments,
  inspectionHistory,
  fourMInputs,
  lotGenealogy,
  pqcInspectionRegister,
  inspectionLevel,
  inspectionSheet,
  inspectionSheetPrint,
  inspectionSheetTemplate,
  inspectionSheetEntry,
  materialDefect,
  popOqcInspection,
  popShipmentComplete,
  productLotSplit,
  productLotSplitConfirm,
  materialReturn,
  productionIssue,
  fieldReturn,
  popMaterialLotLabel,
  workStart,
  workPrecheckGate,
  reworkResultRegister,
  runningChange,
  workHoldRegister,
  shopfloorReceipt,
  stockTransfer,
  locationMove,
  physicalCount,
  productDisposalRequest,
  productionPlan,
  screenPatterns,
  erpWorkOrderFlow,
  lotStatusHistory,
  inspectionResultInsights,
} as const;

export type Messages = typeof ko;
