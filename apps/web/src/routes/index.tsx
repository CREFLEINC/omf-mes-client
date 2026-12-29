// 화면 CSS 순서를 지키려면 이 줄을 맨 앞에서 읽어야 한다
import './screen-styles';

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
import { screen } from '../app/screen-loader';
import { LoginScreen } from '../screens/login/screen';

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
      {
        path: 'dashboard',
        lazy: screen(
          () => import('../screens/dashboard/screen'),
          (loaded) => <loaded.DashboardScreen />,
        ),
      },
      {
        path: 'master-data/warehouse-location',
        lazy: screen(
          () => import('../screens/warehouse-location/screen'),
          (loaded) => <loaded.WarehouseLocationScreen />,
        ),
      },
      {
        path: 'master-data/warehouse-layout',
        lazy: screen(
          () => import('../screens/warehouse-layout/screen'),
          (loaded) => <loaded.WarehouseLayoutScreen />,
        ),
      },
      {
        path: 'master-data/shifts',
        lazy: screen(
          () => import('../screens/shift-management/screen'),
          (loaded) => <loaded.ShiftManagementScreen />,
        ),
      },
      {
        path: 'master-data/xrf-materials',
        lazy: screen(
          () => import('../screens/xrf-material/screen'),
          (loaded) => <loaded.XrfMaterialScreen />,
        ),
      },
      {
        path: 'master-data/putaway-rule',
        element: <Navigate to="/master-data/warehouse-location" replace />,
      },
      {
        path: 'master-data/routing',
        lazy: screen(
          () => import('../screens/routing/screen'),
          (loaded) => <loaded.RoutingScreen />,
        ),
      },
      {
        path: 'master-data/processes',
        lazy: screen(
          () => import('../screens/routing/screen'),
          (loaded) => <loaded.RoutingScreen tab="processes" />,
        ),
      },
      {
        path: 'master-data/inspection-standard',
        lazy: screen(
          () => import('../screens/inspection-standard/sheet-type'),
          (loaded) => <loaded.InspectionStandardRoute />,
        ),
      },
      {
        path: 'master-data/inspection-sheet-template',
        element: <Navigate to="/master-data/inspection-standard?type=PQC" replace />,
      },
      {
        path: 'master-data/defect-cause-code',
        lazy: screen(
          () => import('../screens/defect-cause-code/screen'),
          (loaded) => <loaded.DefectCauseCodeScreen />,
        ),
      },
      {
        path: 'master-data/defect-process-mapping',
        lazy: screen(
          () => import('../screens/defect-cause-code/screen'),
          (loaded) => <loaded.DefectCauseCodeScreen tab="mapping" />,
        ),
      },
      {
        path: 'master-data/common-code',
        lazy: screen(
          () => import('../screens/common-code/screen'),
          (loaded) => <loaded.CommonCodeScreen />,
        ),
      },
      {
        path: 'master-data/integration-sync',
        lazy: screen(
          () => import('../screens/integration-sync/screen'),
          (loaded) => <loaded.IntegrationSyncScreen />,
        ),
      },
      {
        path: 'master-data/erp-inbound',
        lazy: screen(
          () => import('../screens/erp-inbound/screen'),
          (loaded) => <loaded.ErpInboundScreen />,
        ),
      },
      {
        path: 'master-data/erp-outbound',
        lazy: screen(
          () => import('../screens/erp-outbound/screen'),
          (loaded) => <loaded.ErpOutboundScreen />,
        ),
      },
      {
        path: 'system/erp-data/common-codes',
        lazy: screen(
          () => import('../screens/erp-common-code/screen'),
          (loaded) => <loaded.ErpCommonCodeScreen />,
        ),
      },
      {
        path: 'system/erp-data/employees',
        lazy: screen(
          () => import('../screens/erp-employee/screen'),
          (loaded) => <loaded.ErpEmployeeScreen />,
        ),
      },
      {
        path: 'system/erp-data/items',
        lazy: screen(
          () => import('../screens/erp-item/screen'),
          (loaded) => <loaded.ErpItemScreen />,
        ),
      },
      {
        path: 'system/erp-data/partners',
        lazy: screen(
          () => import('../screens/erp-partner/screen'),
          (loaded) => <loaded.ErpPartnerScreen />,
        ),
      },
      {
        path: 'system/erp-data/boms',
        lazy: screen(
          () => import('../screens/erp-bom/screen'),
          (loaded) => <loaded.ErpBomScreen />,
        ),
      },
      {
        path: 'system/erp-data/purchase-orders',
        lazy: screen(
          () => import('../screens/erp-purchase-order/screen'),
          (loaded) => <loaded.ErpPurchaseOrderScreen />,
        ),
      },
      {
        path: 'system/erp-data/sales-orders',
        lazy: screen(
          () => import('../screens/erp-sales-order/screen'),
          (loaded) => <loaded.ErpSalesOrderScreen />,
        ),
      },
      {
        path: 'system/erp-data/production-orders',
        lazy: screen(
          () => import('../screens/erp-production-order/screen'),
          (loaded) => <loaded.ErpProductionOrderScreen />,
        ),
      },
      {
        path: 'master-data/item-extended-attrs',
        lazy: screen(
          () => import('../screens/item-extended-attrs/screen'),
          (loaded) => <loaded.ItemExtendedAttrsScreen />,
        ),
      },
      {
        path: 'master-data/item-boms',
        lazy: screen(
          () => import('../screens/item-extended-attrs/bom-screen'),
          (loaded) => <loaded.ItemBomScreen />,
        ),
      },
      {
        path: 'master-data/master-change',
        lazy: screen(
          () => import('../screens/master-change/screen'),
          (loaded) => <loaded.MasterChangeScreen />,
        ),
      },
      {
        path: 'system/users-roles',
        lazy: screen(
          () => import('../screens/users-roles/screen'),
          (loaded) => <loaded.UsersRolesScreen />,
        ),
      },
      {
        path: 'system/approval-route',
        lazy: screen(
          () => import('../screens/approval-route/screen'),
          (loaded) => <loaded.ApprovalRouteScreen />,
        ),
      },
      {
        path: 'system/plant-working-days',
        lazy: screen(
          () => import('../screens/plant-working-days/screen'),
          (loaded) => <loaded.PlantWorkingDaysScreen />,
        ),
      },
      {
        path: 'system/auto-close-setting',
        lazy: screen(
          () => import('../screens/auto-close-setting/screen'),
          (loaded) => <loaded.AutoCloseSettingScreen />,
        ),
      },
      {
        path: 'system/terminal-process-map',
        lazy: screen(
          () => import('../screens/terminal-process-map/screen'),
          (loaded) => <loaded.TerminalProcessMapScreen />,
        ),
      },
      {
        path: 'system/password-change',
        lazy: screen(
          () => import('../screens/password-change/screen'),
          (loaded) => <loaded.PasswordChangeScreen />,
        ),
      },
      {
        path: 'logistics/inbound-schedule',
        lazy: screen(
          () => import('../screens/inbound-schedule/screen'),
          (loaded) => <loaded.InboundScheduleScreen />,
        ),
      },
      {
        path: 'logistics/inbound-excess',
        lazy: screen(
          () => import('../screens/inbound-schedule/excess-screen'),
          (loaded) => <loaded.InboundExcessScreen />,
        ),
      },
      {
        path: 'logistics/material-lot-issue',
        lazy: screen(
          () => import('../screens/material-lot-issue/screen'),
          (loaded) => <loaded.MaterialLotIssueScreen />,
        ),
      },
      {
        path: 'logistics/inbound-work-record',
        lazy: screen(
          () => import('../screens/inbound-work-record/screen'),
          (loaded) => <loaded.InboundWorkRecordScreen />,
        ),
      },
      {
        path: 'logistics/over-receipt-split',
        lazy: screen(
          () => import('../screens/inbound-schedule/register-redirect'),
          (loaded) => <loaded.OverReceiptSplitRedirect />,
        ),
      },
      {
        path: 'logistics/iqc-inspection',
        lazy: screen(
          () => import('../screens/parts-iqc-inspection/iqc-route'),
          (loaded) => <loaded.IqcInspectionRoute />,
        ),
      },
      {
        path: 'logistics/goods-receipt',
        element: <Navigate to="/logistics/inbound-schedule" replace />,
      },
      {
        path: 'logistics/stock-status',
        lazy: screen(
          () => import('../screens/stock-status/route'),
          (loaded) => <loaded.StockStatusRoute scope="material" />,
        ),
      },
      {
        path: 'logistics/stocktaking',
        lazy: screen(
          () => import('../screens/stock-status/stocktaking-redirect'),
          (loaded) => <loaded.StocktakingRedirect scope="material" />,
        ),
      },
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
        lazy: screen(
          () => import('../screens/stock-direct-registration/screen'),
          (loaded) => <loaded.StockDirectRegistrationScreen scope="material" />,
        ),
      },
      {
        path: 'logistics/supplier-return',
        lazy: screen(
          () => import('../screens/supplier-return/screen'),
          (loaded) => <loaded.SupplierReturnScreen />,
        ),
      },
      {
        path: 'logistics/disposal-issue',
        lazy: screen(
          () => import('../screens/disposal-issue/screen'),
          (loaded) => <loaded.DisposalIssueScreen />,
        ),
      },
      {
        path: 'logistics/document-progress',
        lazy: screen(
          () => import('../screens/document-progress/screen'),
          (loaded) => <loaded.DocumentProgressScreen />,
        ),
      },
      {
        path: 'production/production-orders',
        lazy: screen(
          () => import('../screens/production-order/screen'),
          (loaded) => (
            <loaded.ProductionOrderScreen permissionMenuPath={navMenuPath('/system/users-roles')} />
          ),
        ),
      },
      {
        path: 'production/production-orders/:productionOrderNo',
        lazy: screen(
          () => import('../screens/production-order/process/process-screen'),
          (loaded) => (
            <loaded.ProductionOrderProcessScreen
              permissionMenuPath={navMenuPath('/system/users-roles')}
            />
          ),
        ),
      },
      {
        path: 'production/po-change-review',
        lazy: screen(
          () => import('../screens/po-change-review/screen'),
          (loaded) => <loaded.PoChangeReviewScreen />,
        ),
      },
      {
        path: 'production/production-plans',
        lazy: screen(
          () => import('../screens/production-order/process/legacy-redirects'),
          (loaded) => <loaded.LegacyPlanRedirect />,
        ),
      },
      {
        path: 'production/work-order-assignments',
        lazy: screen(
          () => import('../screens/production-order/process/legacy-redirects'),
          (loaded) => <loaded.LegacyAssignmentRedirect />,
        ),
      },
      {
        path: 'production/work-order-release',
        lazy: screen(
          () => import('../screens/production-order/process/legacy-redirects'),
          (loaded) => <loaded.LegacyReleaseRedirect />,
        ),
      },
      {
        path: 'production/work-order-close',
        lazy: screen(
          () => import('../screens/work-order-close/screen'),
          (loaded) => <loaded.WorkOrderCloseScreen />,
        ),
      },
      {
        path: 'production/emergency-work-orders',
        lazy: screen(
          () => import('../screens/emergency-work-order/screen'),
          (loaded) => <loaded.EmergencyWorkOrderScreen />,
        ),
      },
      {
        path: 'production/material-issue-requests',
        lazy: screen(
          () => import('../screens/material-issue-status/route'),
          (loaded) => <loaded.MaterialIssueRoute />,
        ),
      },
      { path: 'production/material-issue-status', element: <MaterialIssueStatusRedirect /> },
      {
        path: 'production/warehouse-replenishment',
        lazy: screen(
          () => import('../screens/production-warehouse-replenishment/screen'),
          (loaded) => <loaded.ProductionWarehouseReplenishmentScreen />,
        ),
      },
      {
        path: 'production/warehouse-replenishment-settings',
        lazy: screen(
          () => import('../screens/production-warehouse-replenishment/auto-settings-screen'),
          (loaded) => <loaded.AutoReplenishmentSettingsScreen />,
        ),
      },
      {
        path: 'production/material-readiness',
        lazy: screen(
          () => import('../screens/material-readiness/screen'),
          (loaded) => <loaded.MaterialReadinessScreen />,
        ),
      },
      {
        path: 'production/warehouse-movements',
        lazy: screen(
          () => import('../screens/warehouse-movement/screen'),
          (loaded) => <loaded.WarehouseMovementScreen />,
        ),
      },
      {
        path: 'production/work-order-progress',
        lazy: screen(
          () => import('../screens/work-order-progress/screen'),
          (loaded) => <loaded.WorkOrderProgressScreen />,
        ),
      },
      {
        path: 'production/material-trace',
        lazy: screen(
          () => import('../screens/material-trace/screen'),
          (loaded) => <loaded.MaterialTraceScreen />,
        ),
      },
      {
        path: 'production/product-trace',
        lazy: screen(
          () => import('../screens/product-trace/screen'),
          (loaded) => <loaded.ProductTraceScreen />,
        ),
      },
      {
        path: 'production/lot-trace',
        lazy: screen(
          () => import('../screens/material-trace/legacy-redirect'),
          (loaded) => <loaded.LotTraceLegacyRedirect />,
        ),
      },
      {
        path: 'quality/lot-status',
        lazy: screen(
          () => import('../screens/lot-status-history/screen'),
          (loaded) => <loaded.LotStatusHistoryScreen />,
        ),
      },
      {
        path: 'quality/lot-status-history',
        element: <Navigate to="/quality/lot-status" replace />,
      },
      {
        path: 'quality/lot-status-transition',
        element: <Navigate to="/quality/lot-status" replace />,
      },
      {
        path: 'quality/suspicious-material-hold',
        lazy: screen(
          () => import('../screens/suspicious-material-hold/screen'),
          (loaded) => <loaded.SuspiciousMaterialHoldScreen />,
        ),
      },
      {
        path: 'quality/inspection-results',
        lazy: screen(
          () => import('../screens/inspection-result-insights/page'),
          (loaded) => <loaded.InspectionResultInsightsPage />,
        ),
      },
      {
        path: 'quality/defect-analysis',
        lazy: screen(
          () => import('../screens/inspection-result-insights/page'),
          (loaded) => <loaded.DefectAnalysisPage />,
        ),
      },
      {
        path: 'quality/dispositions',
        lazy: screen(
          () => import('../screens/disposition-decision/legacy-redirect'),
          (loaded) => <loaded.DispositionLegacyRedirect />,
        ),
      },
      {
        path: 'quality/pqc-inspections',
        lazy: screen(
          () => import('../screens/pqc-inspection-register/screen'),
          (loaded) => <loaded.PqcInspectionRegisterScreen />,
        ),
      },
      {
        path: 'quality/inspection-levels',
        element: <Navigate to="/master-data/inspection-standard?type=IQC" replace />,
      },
      {
        path: 'quality/inspection-sheets',
        lazy: screen(
          () => import('../screens/inspection-sheet/screen'),
          (loaded) => <loaded.InspectionSheetScreen />,
        ),
      },
      {
        path: 'shipment/stock-reinstatements',
        element: <Navigate to="/shipment/product-stock-status?pending=true" replace />,
      },
      {
        path: 'shipment/product-stock-status',
        lazy: screen(
          () => import('../screens/stock-status/route'),
          (loaded) => <loaded.StockStatusRoute scope="product" />,
        ),
      },
      {
        path: 'shipment/product-stock-direct-registration',
        lazy: screen(
          () => import('../screens/stock-direct-registration/screen'),
          (loaded) => <loaded.StockDirectRegistrationScreen scope="product" />,
        ),
      },
      {
        path: 'shipment/product-stocktaking',
        lazy: screen(
          () => import('../screens/stock-status/stocktaking-redirect'),
          (loaded) => <loaded.StocktakingRedirect scope="product" />,
        ),
      },
      {
        path: 'shipment/product-stock-adjust',
        element: <StockAdjustRedirect scope="product" />,
      },
      {
        path: 'equipment/master',
        lazy: screen(
          () => import('../screens/equipment-master/screen'),
          (loaded) => <loaded.EquipmentMasterScreen />,
        ),
      },
      {
        path: 'equipment/gauge-master',
        lazy: screen(
          () => import('../screens/gauge-master/screen'),
          (loaded) => <loaded.GaugeMasterScreen />,
        ),
      },
      {
        path: 'equipment/tool-master',
        lazy: screen(
          () => import('../screens/tool-master/screen'),
          (loaded) => <loaded.ToolMasterScreen />,
        ),
      },
      {
        path: 'equipment/work-calendar',
        lazy: screen(
          () => import('../screens/work-calendar/screen'),
          (loaded) => <loaded.WorkCalendarScreen />,
        ),
      },
      {
        path: 'equipment/collection-channels',
        lazy: screen(
          () => import('../screens/collection-channel/screen'),
          (loaded) => <loaded.CollectionChannelScreen />,
        ),
      },
      {
        path: 'equipment/shot-conversion',
        lazy: screen(
          () => import('../screens/shot-conversion/screen'),
          (loaded) => <loaded.ShotConversionScreen />,
        ),
      },
      {
        path: 'equipment/downtime-summary',
        lazy: screen(
          () => import('../screens/downtime-summary/screen'),
          (loaded) => <loaded.DowntimeSummaryScreen />,
        ),
      },
      {
        path: 'equipment/gauge-calibration',
        lazy: screen(
          () => import('../screens/gauge-calibration/screen'),
          (loaded) => <loaded.GaugeCalibrationScreen />,
        ),
      },
      {
        path: 'equipment/failures',
        lazy: screen(
          () => import('../screens/equipment-failure/screen'),
          (loaded) => <loaded.EquipmentFailureScreen />,
        ),
      },
      {
        path: 'equipment/maintenance-orders',
        lazy: screen(
          () => import('../screens/maintenance-order/screen'),
          (loaded) => <loaded.MaintenanceOrderScreen />,
        ),
      },
      {
        path: 'equipment/maintenance-results',
        lazy: screen(
          () => import('../screens/maintenance-result/screen'),
          (loaded) => <loaded.MaintenanceResultScreen />,
        ),
      },
      {
        path: 'equipment/tool-pm-order',
        lazy: screen(
          () => import('../screens/tool-pm-order/screen'),
          (loaded) => <loaded.ToolPmOrderScreen />,
        ),
      },
      {
        path: 'equipment/tool-pm-result',
        lazy: screen(
          () => import('../screens/tool-pm-result/screen'),
          (loaded) => <loaded.ToolPmResultScreen />,
        ),
      },
      {
        path: 'approval/inbox',
        lazy: screen(
          () => import('../screens/approval-inbox/screen'),
          (loaded) => <loaded.ApprovalInboxScreen />,
        ),
      },
      {
        path: 'notification/center',
        lazy: screen(
          () => import('../screens/notification-center/screen'),
          (loaded) => <loaded.NotificationCenterScreen />,
        ),
      },
      {
        path: 'notification/recipient-settings',
        lazy: screen(
          () => import('../screens/alarm-recipient-settings/screen'),
          (loaded) => <loaded.AlarmRecipientSettingsScreen />,
        ),
      },
      {
        path: 'notification/handover-settings',
        lazy: screen(
          () => import('../screens/handover-alert-settings/screen'),
          (loaded) => <loaded.HandoverAlertSettingsScreen />,
        ),
      },
      {
        path: 'notification/zalo-connection',
        lazy: screen(
          () => import('../screens/zalo-connection/screen'),
          (loaded) => <loaded.ZaloConnectionScreen />,
        ),
      },
      {
        path: 'notification/dispatch-history',
        lazy: screen(
          () => import('../screens/dispatch-history/screen'),
          (loaded) => <loaded.DispatchHistoryScreen />,
        ),
      },
      {
        path: 'notification/notices',
        lazy: screen(
          () => import('../screens/notice/screen'),
          (loaded) => <loaded.NoticeScreen />,
        ),
      },
      {
        path: 'shipment/shipment-request-create',
        lazy: screen(
          () => import('../screens/shipment-request-create/screen'),
          (loaded) => <loaded.ShipmentRequestCreateScreen />,
        ),
      },
      {
        path: 'shipment/shipment-schedule',
        lazy: screen(
          () => import('../screens/shipment-schedule/screen'),
          (loaded) => <loaded.ShipmentScheduleScreen />,
        ),
      },
      {
        path: 'shipment/shipment-processing',
        lazy: screen(
          () => import('../screens/shipment-processing/screen'),
          (loaded) => <loaded.ShipmentProcessingScreen />,
        ),
      },
      {
        path: 'shipment/expedited-shipment',
        lazy: screen(
          () => import('../screens/expedited-shipment/screen'),
          (loaded) => <loaded.ExpeditedShipmentScreen />,
        ),
      },
      {
        path: 'shipment/shipment-confirm',
        lazy: screen(
          () => import('../screens/shipment-schedule/shipment-confirm-redirect'),
          (loaded) => <loaded.ShipmentConfirmRedirect />,
        ),
      },
      {
        path: 'shipment/product-disposal-request',
        element: <Navigate to="/shipment/product-stock-status?disposal=open" replace />,
      },
      {
        path: 'shipment/oqc-inspection',
        lazy: screen(
          () => import('../screens/oqc-inspection/screen'),
          (loaded) => <loaded.OqcInspectionScreen />,
        ),
      },
      {
        path: 'shipment/disposition-requests',
        lazy: screen(
          () => import('../screens/disposition-request/screen'),
          (loaded) => <loaded.DispositionRequestScreen />,
        ),
      },
      {
        path: 'shipment/return-receipts',
        lazy: screen(
          () => import('../screens/return-receipt/screen'),
          (loaded) => <loaded.ReturnReceiptScreen />,
        ),
      },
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
