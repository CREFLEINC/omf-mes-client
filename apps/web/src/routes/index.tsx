import {
  Navigate,
  Outlet,
  createBrowserRouter,
  useSearchParams,
  type RouteObject,
} from 'react-router';

import { AppLayout } from '../app/layout';
import { AppCrash, ScreenError } from '../app/screen-error';
import { navMenuPath } from '../app/nav-tree';
import { GuestOnly, RequireSession } from '../patterns/session';
import { STOCK_SCOPE_PATHS, type StockScope } from '../patterns/stock-scope';
import { ApprovalInboxScreen } from '../screens/approval-inbox/screen';
import { ApprovalRouteScreen } from '../screens/approval-route/screen';
import { AlarmRecipientSettingsScreen } from '../screens/alarm-recipient-settings/screen';
import { HandoverAlertSettingsScreen } from '../screens/handover-alert-settings/screen';
import { PlantWorkingDaysScreen } from '../screens/plant-working-days/screen';
import { ZaloConnectionScreen } from '../screens/zalo-connection/screen';
import { DispatchHistoryScreen } from '../screens/dispatch-history/screen';
import { CommonCodeScreen } from '../screens/common-code/screen';
import { DefectCauseCodeScreen } from '../screens/defect-cause-code/screen';
import { DisposalIssueScreen } from '../screens/disposal-issue/screen';
import { DocumentProgressScreen } from '../screens/document-progress/screen';
import { GaugeMasterScreen } from '../screens/gauge-master/screen';
import { ToolMasterScreen } from '../screens/tool-master/screen';
import { WorkCalendarScreen } from '../screens/work-calendar/screen';
import { WorkOrderCloseScreen } from '../screens/work-order-close/screen';
import { EmergencyWorkOrderScreen } from '../screens/emergency-work-order/screen';
import { MaterialIssueRoute } from '../screens/material-issue-status/route';
import { MaterialReadinessScreen } from '../screens/material-readiness/screen';
import { WarehouseMovementScreen } from '../screens/warehouse-movement/screen';
import { ProductionWarehouseReplenishmentScreen } from '../screens/production-warehouse-replenishment/screen';
import { AutoReplenishmentSettingsScreen } from '../screens/production-warehouse-replenishment/auto-settings-screen';
import { WorkOrderProgressScreen } from '../screens/work-order-progress/screen';
import { LotTraceLegacyRedirect } from '../screens/material-trace/legacy-redirect';
import { MaterialTraceScreen } from '../screens/material-trace/screen';
import { ProductTraceScreen } from '../screens/product-trace/screen';
import { OverReceiptSplitRedirect } from '../screens/inbound-schedule/register-redirect';
import { InboundExcessScreen } from '../screens/inbound-schedule/excess-screen';
import { InboundScheduleScreen } from '../screens/inbound-schedule/screen';
import { MaterialLotIssueScreen } from '../screens/material-lot-issue/screen';
import { InboundWorkRecordScreen } from '../screens/inbound-work-record/screen';
import { ShiftManagementScreen } from '../screens/shift-management/screen';
import { XrfMaterialScreen } from '../screens/xrf-material/screen';
import { InspectionSheetScreen } from '../screens/inspection-sheet/screen';
import { InspectionStandardRoute } from '../screens/inspection-standard/sheet-type';
import { ErpInboundScreen } from '../screens/erp-inbound/screen';
import { ErpOutboundScreen } from '../screens/erp-outbound/screen';
import { IntegrationSyncScreen } from '../screens/integration-sync/screen';
import { ErpBomScreen } from '../screens/erp-bom/screen';
import { ErpCommonCodeScreen } from '../screens/erp-common-code/screen';
import { ErpEmployeeScreen } from '../screens/erp-employee/screen';
import { ErpItemScreen } from '../screens/erp-item/screen';
import { ErpPartnerScreen } from '../screens/erp-partner/screen';
import { ErpProductionOrderScreen } from '../screens/erp-production-order/screen';
import { ErpPurchaseOrderScreen } from '../screens/erp-purchase-order/screen';
import { ErpSalesOrderScreen } from '../screens/erp-sales-order/screen';
import {
  DefectAnalysisPage,
  InspectionResultInsightsPage,
} from '../screens/inspection-result-insights/page';
import { CollectionChannelScreen } from '../screens/collection-channel/screen';
import { DashboardScreen } from '../screens/dashboard/screen';
import { DowntimeSummaryScreen } from '../screens/downtime-summary/screen';
import { EquipmentFailureScreen } from '../screens/equipment-failure/screen';
import { GaugeCalibrationScreen } from '../screens/gauge-calibration/screen';
import { MaintenanceOrderScreen } from '../screens/maintenance-order/screen';
import { MaintenanceResultScreen } from '../screens/maintenance-result/screen';
import { ToolPmOrderScreen } from '../screens/tool-pm-order/screen';
import { TerminalProcessMapScreen } from '../screens/terminal-process-map/screen';
import { ToolPmResultScreen } from '../screens/tool-pm-result/screen';
import { EquipmentMasterScreen } from '../screens/equipment-master/screen';
import { ShotConversionScreen } from '../screens/shot-conversion/screen';
import { IqcInspectionRoute } from '../screens/parts-iqc-inspection/iqc-route';
import { ItemBomScreen } from '../screens/item-extended-attrs/bom-screen';
import { ItemExtendedAttrsScreen } from '../screens/item-extended-attrs/screen';
import { LoginScreen } from '../screens/login/screen';
import { LotStatusHistoryScreen } from '../screens/lot-status-history/screen';
import { MasterChangeScreen } from '../screens/master-change/screen';
import { NoticeScreen } from '../screens/notice/screen';
import { NotificationCenterScreen } from '../screens/notification-center/screen';
import { DispositionRequestScreen } from '../screens/disposition-request/screen';
import { ReturnReceiptScreen } from '../screens/return-receipt/screen';
import { OqcInspectionScreen } from '../screens/oqc-inspection/screen';
import { PasswordChangeScreen } from '../screens/password-change/screen';
import { PoChangeReviewScreen } from '../screens/po-change-review/screen';
import { ProductionOrderScreen } from '../screens/production-order/screen';
import {
  LegacyAssignmentRedirect,
  LegacyPlanRedirect,
  LegacyReleaseRedirect,
} from '../screens/production-order/process/legacy-redirects';
import { ProductionOrderProcessScreen } from '../screens/production-order/process/process-screen';
import { DispositionLegacyRedirect } from '../screens/disposition-decision/legacy-redirect';
import { PqcInspectionRegisterScreen } from '../screens/pqc-inspection-register/screen';
import { RoutingScreen } from '../screens/routing/screen';
import { ExpeditedShipmentScreen } from '../screens/expedited-shipment/screen';
import { ShipmentConfirmRedirect } from '../screens/shipment-schedule/shipment-confirm-redirect';
import { ShipmentProcessingScreen } from '../screens/shipment-processing/screen';
import { ShipmentRequestCreateScreen } from '../screens/shipment-request-create/screen';
import { ShipmentScheduleScreen } from '../screens/shipment-schedule/screen';
import { StockDirectRegistrationScreen } from '../screens/stock-direct-registration/screen';
import { StockStatusRoute } from '../screens/stock-status/route';
import { StocktakingRedirect } from '../screens/stock-status/stocktaking-redirect';
import { SuspiciousMaterialHoldScreen } from '../screens/suspicious-material-hold/screen';
import { SupplierReturnScreen } from '../screens/supplier-return/screen';
import { UsersRolesScreen } from '../screens/users-roles/screen';
import { WarehouseLayoutScreen } from '../screens/warehouse-layout/screen';
import { WarehouseLocationScreen } from '../screens/warehouse-location/screen';

const ProductionOrderRoute = () => (
  <ProductionOrderScreen permissionMenuPath={navMenuPath('/system/users-roles')} />
);
const ProductionOrderProcessRoute = () => (
  <ProductionOrderProcessScreen permissionMenuPath={navMenuPath('/system/users-roles')} />
);

const StockAdjustRedirect = ({ scope }: { scope: StockScope }) => {
  const [params] = useSearchParams();
  const count = params.get('count');

  return (
    <Navigate
      replace
      to={
        count === null
          ? STOCK_SCOPE_PATHS[scope].status
          : `${STOCK_SCOPE_PATHS[scope].stocktaking}?ct=${encodeURIComponent(count)}`
      }
    />
  );
};

const MaterialIssueStatusRedirect = () => {
  const [params] = useSearchParams();
  const query = params.toString();

  return (
    <Navigate
      replace
      to={`/production/material-issue-requests${query === '' ? '' : `?${query}`}`}
    />
  );
};

const keepingMenuOnError = (screens: RouteObject[]): RouteObject[] =>
  screens.map((screen) => ({ ...screen, errorElement: <ScreenError /> }));

export const appRouter = createBrowserRouter([
  {
    path: '/',
    element: (
      <RequireSession>
        <AppLayout>
          <Outlet />
        </AppLayout>
      </RequireSession>
    ),
    errorElement: <AppCrash />,
    children: keepingMenuOnError([
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardScreen /> },
      { path: 'master-data/warehouse-location', element: <WarehouseLocationScreen /> },
      { path: 'master-data/warehouse-layout', element: <WarehouseLayoutScreen /> },
      { path: 'master-data/shifts', element: <ShiftManagementScreen /> },
      { path: 'master-data/xrf-materials', element: <XrfMaterialScreen /> },
      {
        path: 'master-data/putaway-rule',
        element: <Navigate to="/master-data/warehouse-location" replace />,
      },
      { path: 'master-data/routing', element: <RoutingScreen /> },
      { path: 'master-data/processes', element: <RoutingScreen tab="processes" /> },
      { path: 'master-data/inspection-standard', element: <InspectionStandardRoute /> },
      {
        path: 'master-data/inspection-sheet-template',
        element: <Navigate to="/master-data/inspection-standard?type=PQC" replace />,
      },
      { path: 'master-data/defect-cause-code', element: <DefectCauseCodeScreen /> },
      {
        path: 'master-data/defect-process-mapping',
        element: <DefectCauseCodeScreen tab="mapping" />,
      },
      { path: 'master-data/common-code', element: <CommonCodeScreen /> },
      { path: 'master-data/integration-sync', element: <IntegrationSyncScreen /> },
      { path: 'master-data/erp-inbound', element: <ErpInboundScreen /> },
      { path: 'master-data/erp-outbound', element: <ErpOutboundScreen /> },
      { path: 'system/erp-data/common-codes', element: <ErpCommonCodeScreen /> },
      { path: 'system/erp-data/employees', element: <ErpEmployeeScreen /> },
      { path: 'system/erp-data/items', element: <ErpItemScreen /> },
      { path: 'system/erp-data/partners', element: <ErpPartnerScreen /> },
      { path: 'system/erp-data/boms', element: <ErpBomScreen /> },
      { path: 'system/erp-data/purchase-orders', element: <ErpPurchaseOrderScreen /> },
      { path: 'system/erp-data/sales-orders', element: <ErpSalesOrderScreen /> },
      { path: 'system/erp-data/production-orders', element: <ErpProductionOrderScreen /> },
      { path: 'master-data/item-extended-attrs', element: <ItemExtendedAttrsScreen /> },
      { path: 'master-data/item-boms', element: <ItemBomScreen /> },
      { path: 'master-data/master-change', element: <MasterChangeScreen /> },
      { path: 'system/users-roles', element: <UsersRolesScreen /> },
      { path: 'system/approval-route', element: <ApprovalRouteScreen /> },
      { path: 'system/plant-working-days', element: <PlantWorkingDaysScreen /> },
      { path: 'system/terminal-process-map', element: <TerminalProcessMapScreen /> },
      { path: 'system/password-change', element: <PasswordChangeScreen /> },
      { path: 'logistics/inbound-schedule', element: <InboundScheduleScreen /> },
      { path: 'logistics/inbound-excess', element: <InboundExcessScreen /> },
      { path: 'logistics/material-lot-issue', element: <MaterialLotIssueScreen /> },
      { path: 'logistics/inbound-work-record', element: <InboundWorkRecordScreen /> },
      { path: 'logistics/over-receipt-split', element: <OverReceiptSplitRedirect /> },
      { path: 'logistics/iqc-inspection', element: <IqcInspectionRoute /> },
      {
        path: 'logistics/goods-receipt',
        element: <Navigate to="/logistics/inbound-schedule" replace />,
      },
      { path: 'logistics/stock-status', element: <StockStatusRoute scope="material" /> },
      { path: 'logistics/stocktaking', element: <StocktakingRedirect scope="material" /> },
      {
        path: 'logistics/stock-adjust',
        element: <StockAdjustRedirect scope="material" />,
      },
      {
        path: 'logistics/material-disposal',
        element: <Navigate to="/logistics/stock-status?disposal=open" replace />,
      },
      {
        path: 'logistics/stock-direct-registration',
        element: <StockDirectRegistrationScreen scope="material" />,
      },
      { path: 'logistics/supplier-return', element: <SupplierReturnScreen /> },
      { path: 'logistics/disposal-issue', element: <DisposalIssueScreen /> },
      { path: 'logistics/document-progress', element: <DocumentProgressScreen /> },
      {
        path: 'production/production-orders',
        element: <ProductionOrderRoute />,
      },
      {
        path: 'production/production-orders/:productionOrderNo',
        element: <ProductionOrderProcessRoute />,
      },
      { path: 'production/po-change-review', element: <PoChangeReviewScreen /> },
      { path: 'production/production-plans', element: <LegacyPlanRedirect /> },
      { path: 'production/work-order-assignments', element: <LegacyAssignmentRedirect /> },
      { path: 'production/work-order-release', element: <LegacyReleaseRedirect /> },
      { path: 'production/work-order-close', element: <WorkOrderCloseScreen /> },
      { path: 'production/emergency-work-orders', element: <EmergencyWorkOrderScreen /> },
      { path: 'production/material-issue-requests', element: <MaterialIssueRoute /> },
      { path: 'production/material-issue-status', element: <MaterialIssueStatusRedirect /> },
      {
        path: 'production/warehouse-replenishment',
        element: <ProductionWarehouseReplenishmentScreen />,
      },
      {
        path: 'production/warehouse-replenishment-settings',
        element: <AutoReplenishmentSettingsScreen />,
      },
      { path: 'production/material-readiness', element: <MaterialReadinessScreen /> },
      { path: 'production/warehouse-movements', element: <WarehouseMovementScreen /> },
      { path: 'production/work-order-progress', element: <WorkOrderProgressScreen /> },
      { path: 'production/material-trace', element: <MaterialTraceScreen /> },
      { path: 'production/product-trace', element: <ProductTraceScreen /> },
      { path: 'production/lot-trace', element: <LotTraceLegacyRedirect /> },
      { path: 'quality/lot-status', element: <LotStatusHistoryScreen /> },
      {
        path: 'quality/lot-status-history',
        element: <Navigate to="/quality/lot-status" replace />,
      },
      {
        path: 'quality/lot-status-transition',
        element: <Navigate to="/quality/lot-status" replace />,
      },
      { path: 'quality/suspicious-material-hold', element: <SuspiciousMaterialHoldScreen /> },
      { path: 'quality/inspection-results', element: <InspectionResultInsightsPage /> },
      { path: 'quality/defect-analysis', element: <DefectAnalysisPage /> },
      { path: 'quality/dispositions', element: <DispositionLegacyRedirect /> },
      { path: 'quality/pqc-inspections', element: <PqcInspectionRegisterScreen /> },
      {
        path: 'quality/inspection-levels',
        element: <Navigate to="/master-data/inspection-standard?type=IQC" replace />,
      },
      { path: 'quality/inspection-sheets', element: <InspectionSheetScreen /> },
      {
        path: 'shipment/stock-reinstatements',
        element: <Navigate to="/shipment/product-stock-status?pending=true" replace />,
      },
      { path: 'shipment/product-stock-status', element: <StockStatusRoute scope="product" /> },
      {
        path: 'shipment/product-stock-direct-registration',
        element: <StockDirectRegistrationScreen scope="product" />,
      },
      { path: 'shipment/product-stocktaking', element: <StocktakingRedirect scope="product" /> },
      {
        path: 'shipment/product-stock-adjust',
        element: <StockAdjustRedirect scope="product" />,
      },
      { path: 'equipment/master', element: <EquipmentMasterScreen /> },
      { path: 'equipment/gauge-master', element: <GaugeMasterScreen /> },
      { path: 'equipment/tool-master', element: <ToolMasterScreen /> },
      { path: 'equipment/work-calendar', element: <WorkCalendarScreen /> },
      { path: 'equipment/collection-channels', element: <CollectionChannelScreen /> },
      { path: 'equipment/shot-conversion', element: <ShotConversionScreen /> },
      { path: 'equipment/downtime-summary', element: <DowntimeSummaryScreen /> },
      { path: 'equipment/gauge-calibration', element: <GaugeCalibrationScreen /> },
      { path: 'equipment/failures', element: <EquipmentFailureScreen /> },
      { path: 'equipment/maintenance-orders', element: <MaintenanceOrderScreen /> },
      { path: 'equipment/maintenance-results', element: <MaintenanceResultScreen /> },
      { path: 'equipment/tool-pm-order', element: <ToolPmOrderScreen /> },
      { path: 'equipment/tool-pm-result', element: <ToolPmResultScreen /> },
      { path: 'approval/inbox', element: <ApprovalInboxScreen /> },
      { path: 'notification/center', element: <NotificationCenterScreen /> },
      { path: 'notification/recipient-settings', element: <AlarmRecipientSettingsScreen /> },
      { path: 'notification/handover-settings', element: <HandoverAlertSettingsScreen /> },
      { path: 'notification/zalo-connection', element: <ZaloConnectionScreen /> },
      { path: 'notification/dispatch-history', element: <DispatchHistoryScreen /> },
      { path: 'notification/notices', element: <NoticeScreen /> },
      { path: 'shipment/shipment-request-create', element: <ShipmentRequestCreateScreen /> },
      { path: 'shipment/shipment-schedule', element: <ShipmentScheduleScreen /> },
      { path: 'shipment/shipment-processing', element: <ShipmentProcessingScreen /> },
      { path: 'shipment/expedited-shipment', element: <ExpeditedShipmentScreen /> },
      { path: 'shipment/shipment-confirm', element: <ShipmentConfirmRedirect /> },
      {
        path: 'shipment/product-disposal-request',
        element: <Navigate to="/shipment/product-stock-status?disposal=open" replace />,
      },
      { path: 'shipment/oqc-inspection', element: <OqcInspectionScreen /> },
      { path: 'shipment/disposition-requests', element: <DispositionRequestScreen /> },
      { path: 'shipment/return-receipts', element: <ReturnReceiptScreen /> },
    ]),
  },
  {
    path: '/login',
    element: (
      <GuestOnly>
        <LoginScreen />
      </GuestOnly>
    ),
    errorElement: <AppCrash />,
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
