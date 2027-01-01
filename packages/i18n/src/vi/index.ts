import type { Messages } from '../ko';

import type { Translated } from './translated';

import { alarmRecipientSettings } from './alarm-recipient-settings';
import { appUpdate } from './app-update';
import { approvalInbox } from './approval-inbox';
import { approvalRoute } from './approval-route';
import { codeValueNames } from './code-value-names';
import { collectionChannel } from './collection-channel';
import { common } from './common';
import { commonCode } from './common-code';
import { conflict } from './conflict';
import { dashboard } from './dashboard';
import { defectCauseCode } from './defect-cause-code';
import { defectReason } from './defect-reason';
import { deviceRegistration } from './device-registration';
import { disposalIssue } from './disposal-issue';
import { dispositionDecision } from './disposition-decision';
import { dispositionRequest } from './disposition-request';
import { documentProgress } from './document-progress';
import { downtimeRegister } from './downtime-register';
import { downtimeSummary } from './downtime-summary';
import { editability } from './editability';
import { emergencyWorkOrder } from './emergency-work-order';
import { equipmentFailure } from './equipment-failure';
import { equipmentFailureReport } from './equipment-failure-report';
import { equipmentInspection } from './equipment-inspection';
import { equipmentMaster } from './equipment-master';
import { expeditedShipment } from './expedited-shipment';
import { gaugeCalibration } from './gauge-calibration';
import { gaugeMaster } from './gauge-master';
import { goodsIssueQr } from './goods-issue-qr';
import { popDirectLotLabel } from './pop-direct-lot-label';
import { popToolLabel } from './pop-tool-label';
import { stockDirectRegistration } from './stock-direct-registration';
import { goodsReceipt } from './goods-receipt';
import { httpError } from './http-error';
import { inboundReceipt } from './inbound-receipt';
import { incomingRejection } from './incoming-rejection';
import { iqcInboundLot } from './iqc-inbound-lot';
import { inboundSchedule } from './inbound-schedule';
import { inboundVariance } from './inbound-variance';
import { inspectionResultInsights } from './inspection-result-insights';
import { inspectionStandard } from './inspection-standard';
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
import { iqcInspection } from './iqc-inspection';
import { partsIqcInspection } from './parts-iqc-inspection';
import { itemExtendedAttrs } from './item-extended-attrs';
import { itemPicker } from './item-picker';
import { resourcePicker } from './resource-picker';
import { login } from './login';
import { lotStatusHistory } from './lot-status-history';
import { lotStatusTransition } from './lot-status-transition';
import { maintenanceOrder } from './maintenance-order';
import { maintenanceResult } from './maintenance-result';
import { masterChange } from './master-change';
import { materialInputScan } from './material-input-scan';
import { materialIssueRequest } from './material-issue-request';
import { inoutHistory } from './inout-history';
import { stockInquiry } from './stock-inquiry';
import { materialPicking } from './material-picking';
import { notice } from './notice';
import { notificationCenter } from './notification-center';
import { oqcInspection } from './oqc-inspection';
import { judgmentConfirm } from './judgment-confirm';
import { outboxPending } from './outbox-pending';
import { outboxRejections } from './outbox-rejections';
import { passwordChange } from './password-change';
import { pendingCode } from './pending-code';
import { physicalCount } from './physical-count';
import { poChangeReview } from './po-change-review';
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
import { lotTrace } from './lot-trace';
import { traceTree } from './trace-tree';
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
import { popChrome } from './pop-chrome';
import { popUniform } from './pop-uniform';
import { pqcInspection } from './pqc-inspection';
import { productDisposalRequest } from './product-disposal-request';
import { productPicking } from './product-picking';
import { productReceipt } from './product-receipt';
import { productionOrder } from './production-order';
import { erpPurchaseOrder } from './erp-purchase-order';
import { erpSalesOrder } from './erp-sales-order';
import { erpPartner } from './erp-partner';
import { erpCommonCode } from './erp-common-code';
import { productionPlan } from './production-plan';
import { productionResult } from './production-result';
import { materialUnit } from './material-unit';
import { putaway } from './putaway';
import { recycleEntry } from './recycle-entry';
import { repairRoundtrip } from './repair-roundtrip';
import { returnReceipt } from './return-receipt';
import { reworkResultRegister } from './rework-result-register';
import { routing } from './routing';
import { runningChange } from './running-change';
import { save } from './save';
import { session } from './session';
import { shellHome } from './shell-home';
import { taskFlow } from './task-flow';
import { shellNav } from './shell-nav';
import { shipmentConfirm } from './shipment-confirm';
import { shipmentProcessing } from './shipment-processing';
import { shipmentRequestCreate } from './shipment-request-create';
import { shipmentSchedule } from './shipment-schedule';
import { shopfloorReceipt } from './shopfloor-receipt';
import { shotConversion } from './shot-conversion';
import { stateLocked } from './state-locked';
import { stockAdjust } from './stock-adjust';
import { stockReinstatement } from './stock-reinstatement';
import { stockShortage } from './stock-shortage';
import { stockStatus } from './stock-status';
import { stockTransfer } from './stock-transfer';
import { stocktaking } from './stocktaking';
import { supplierReturn } from './supplier-return';
import { suspiciousMaterialHold } from './suspicious-material-hold';
import { temporaryPutaway } from './temporary-putaway';
import { putawayHistory } from './putaway-history';
import { terminalProcessMap } from './terminal-process-map';
import { toolMaster } from './tool-master';
import { xrfMaterial } from './xrf-material';
import { toolPmOrder } from './tool-pm-order';
import { toolPmResult } from './tool-pm-result';
import { toolUsage } from './tool-usage';
import { usersRoles } from './users-roles';
import { warehouseLayout } from './warehouse-layout';
import { warehouseLocation } from './warehouse-location';
import { workCalendar } from './work-calendar';
import { workHoldRegister } from './work-hold-register';
import { workOrder } from './work-order';
import { workOrderClose } from './work-order-close';
import { workOrderProgress } from './work-order-progress';
import { workOrderRelease } from './work-order-release';
import { workPrecheckGate } from './work-precheck-gate';
import { workStart } from './work-start';
import { workResult } from './work-result';
import { workerAssignment } from './worker-assignment';
import { zaloConnection } from './zalo-connection';
import { dispatchHistory } from './dispatch-history';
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
import { screenPatterns } from './screen-patterns';
import { erpWorkOrderFlow } from './erp-work-order-flow';
import { erpWoMaster } from './erp-wo-master';
import { erpWoPlanning } from './erp-wo-planning';
import { erpWoDistribution } from './erp-wo-distribution';
import { erpWoAssign } from './erp-wo-assign';

export const vi: Translated<Messages> = {
  codeValueNames,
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
  screenPatterns,
  erpWorkOrderFlow,
  erpWoMaster,
  erpWoPlanning,
  erpWoDistribution,
  erpWoAssign,
  approvalInbox,
  approvalRoute,
  collectionChannel,
  common,
  commonCode,
  conflict,
  dashboard,
  defectCauseCode,
  defectReason,
  deviceRegistration,
  disposalIssue,
  dispositionDecision,
  dispositionRequest,
  documentProgress,
  downtimeRegister,
  downtimeSummary,
  editability,
  emergencyWorkOrder,
  equipmentFailure,
  equipmentFailureReport,
  equipmentInspection,
  equipmentMaster,
  expeditedShipment,
  gaugeCalibration,
  gaugeMaster,
  goodsIssueQr,
  popDirectLotLabel,
  popToolLabel,
  stockDirectRegistration,
  goodsReceipt,
  httpError,
  inboundReceipt,
  incomingRejection,
  iqcInboundLot,
  inboundSchedule,
  inboundVariance,
  inspectionResultInsights,
  inspectionStandard,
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
  iqcInspection,
  partsIqcInspection,
  itemExtendedAttrs,
  itemPicker,
  resourcePicker,
  login,
  lotStatusHistory,
  lotStatusTransition,
  maintenanceOrder,
  maintenanceResult,
  masterChange,
  materialInputScan,
  materialIssueRequest,
  inoutHistory,
  stockInquiry,
  materialPicking,
  notice,
  notificationCenter,
  oqcInspection,
  judgmentConfirm,
  outboxPending,
  outboxRejections,
  passwordChange,
  pendingCode,
  physicalCount,
  poChangeReview,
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
  lotTrace,
  traceTree,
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
  popChrome,
  popUniform,
  pqcInspection,
  productDisposalRequest,
  productionOrder,
  erpPurchaseOrder,
  erpSalesOrder,
  erpPartner,
  erpCommonCode,
  productionPlan,
  productionResult,
  productPicking,
  productReceipt,
  materialUnit,
  putaway,
  recycleEntry,
  repairRoundtrip,
  returnReceipt,
  reworkResultRegister,
  routing,
  runningChange,
  save,
  session,
  shellHome,
  taskFlow,
  shellNav,
  shipmentConfirm,
  shipmentProcessing,
  shipmentRequestCreate,
  shipmentSchedule,
  shopfloorReceipt,
  shotConversion,
  stateLocked,
  stockAdjust,
  stockReinstatement,
  stockShortage,
  stockStatus,
  stocktaking,
  stockTransfer,
  supplierReturn,
  suspiciousMaterialHold,
  temporaryPutaway,
  putawayHistory,
  terminalProcessMap,
  toolMaster,
  xrfMaterial,
  toolPmOrder,
  toolPmResult,
  toolUsage,
  usersRoles,
  warehouseLayout,
  warehouseLocation,
  workCalendar,
  workResult,
  workerAssignment,
  workHoldRegister,
  workOrder,
  workOrderClose,
  workOrderProgress,
  workOrderRelease,
  workPrecheckGate,
  workStart,
  zaloConnection,
  dispatchHistory,
  appUpdate,
};
