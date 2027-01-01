import { codeValueNames } from './code-value-names';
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
import { codeGroupNames } from './code-group-names';
import { erpInbound } from './erp-inbound';
import { notificationEventNames } from './notification-event-names';
import { roleNames } from './role-names';
import { uomNames } from './uom-names';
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
import { stockShortage } from './stock-shortage';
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
import { autoCloseSetting } from './auto-close-setting';
import { plantWorkingDays } from './plant-working-days';
import { materialIssueStatus } from './material-issue-status';
import { packageFit } from './package-fit';
import { productionWarehouseReplenishment } from './production-warehouse-replenishment';
import { materialReadiness } from './material-readiness';
import { warehouseMovement } from './warehouse-movement';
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
import { xrfMaterial } from './xrf-material';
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
import { inoutHistory } from './inout-history';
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
import { incomingRejection } from './incoming-rejection';
import { iqcInboundLot } from './iqc-inbound-lot';
import { materialUnit } from './material-unit';
import { putaway } from './putaway';
import { recycleEntry } from './recycle-entry';
import { inboundVariance } from './inbound-variance';
import { temporaryPutaway } from './temporary-putaway';
import { putawayHistory } from './putaway-history';
import { shellHome } from './shell-home';
import { taskFlow } from './task-flow';
import { shellNav } from './shell-nav';
import { workResult } from './work-result';
import { workerAssignment } from './worker-assignment';
import { popLocationLabel } from './pop-location-label';
import { popLabelHistory } from './pop-label-history';
import { popIssueRequests } from './pop-issue-requests';
import { popLabelPrint } from './pop-label-print';
import { popScanIssue } from './pop-scan-issue';
import { popInspectionHistory } from './pop-inspection-history';
import { popLotOqc } from './pop-lot-oqc';
import { popShipmentHistory } from './pop-shipment-history';
import { popStockInquiry } from './pop-stock-inquiry';
import { popWorkHistory } from './pop-work-history';
import { inspectionDocuments } from './inspection-documents';
import { inspectionHistory } from './inspection-history';
import { fourMInputs } from './four-m-inputs';
import { lotGenealogy } from './lot-genealogy';
import { pqcInspectionRegister } from './pqc-inspection-register';
import { manualInspection } from './manual-inspection';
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
import { materialInput } from './material-input';
import { fieldReturn } from './field-return';
import { popMaterialLotLabel } from './pop-material-lot-label';
import { reworkResultRegister } from './rework-result-register';
import { runningChange } from './running-change';
import { workHoldRegister } from './work-hold-register';
import { shopfloorReceipt } from './shopfloor-receipt';
import { stockTransfer } from './stock-transfer';
import { physicalCount } from './physical-count';
import { lotStatusHistory } from './lot-status-history';
import { inspectionResultInsights } from './inspection-result-insights';
import { productDisposalRequest } from './product-disposal-request';
import { productionPlan } from './production-plan';
import { screenPatterns } from './screen-patterns';
import { erpWorkOrderFlow } from './erp-work-order-flow';
import { erpWoMaster } from './erp-wo-master';
import { erpWoPlanning } from './erp-wo-planning';
import { erpWoDistribution } from './erp-wo-distribution';
import { erpWoAssign } from './erp-wo-assign';
import { appUpdate } from './app-update';

export const ko = {
  codeValueNames,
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
  codeGroupNames,
  notificationEventNames,
  roleNames,
  uomNames,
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
  stockShortage,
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
  autoCloseSetting,
  plantWorkingDays,
  materialIssueStatus,
  packageFit,
  productionWarehouseReplenishment,
  materialReadiness,
  warehouseMovement,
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
  xrfMaterial,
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
  inoutHistory,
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
  incomingRejection,
  iqcInboundLot,
  materialUnit,
  putaway,
  recycleEntry,
  inboundVariance,
  temporaryPutaway,
  putawayHistory,
  poChangeReview,
  shellHome,
  taskFlow,
  shellNav,
  workResult,
  workerAssignment,
  popLocationLabel,
  popLabelHistory,
  popIssueRequests,
  popLabelPrint,
  popScanIssue,
  popInspectionHistory,
  popLotOqc,
  popShipmentHistory,
  popStockInquiry,
  popWorkHistory,
  inspectionDocuments,
  inspectionHistory,
  fourMInputs,
  lotGenealogy,
  pqcInspectionRegister,
  manualInspection,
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
  materialInput,
  fieldReturn,
  popMaterialLotLabel,
  workStart,
  workPrecheckGate,
  reworkResultRegister,
  runningChange,
  workHoldRegister,
  shopfloorReceipt,
  stockTransfer,
  physicalCount,
  productDisposalRequest,
  productionPlan,
  screenPatterns,
  erpWorkOrderFlow,
  erpWoMaster,
  erpWoPlanning,
  erpWoDistribution,
  erpWoAssign,
  lotStatusHistory,
  inspectionResultInsights,
  appUpdate,
} as const;

export type Messages = typeof ko;
