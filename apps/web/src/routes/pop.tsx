import { Navigate, type RouteObject } from 'react-router';

import { DowntimeRegisterScreen } from '../screens/downtime-register/screen';
import { GoodsIssueQrScreen } from '../screens/goods-issue-qr/screen';
import { MaterialInputScanScreen } from '../screens/material-input-scan/screen';
import { PopLocationLabelScreen } from '../screens/pop-location-label/screen';
import { PopDirectLotLabelScreen } from '../screens/pop-direct-lot-label/screen';
import { PopInspectionHistoryScreen } from '../screens/pop-inspection-history/screen';
import { PopIssueRequestsScreen } from '../screens/pop-issue-requests/screen';
import { PopLabelHistoryScreen } from '../screens/pop-label-history/screen';
import { PopShipmentHistoryScreen } from '../screens/pop-shipment-history/screen';
import { PopStockInquiryScreen } from '../screens/pop-stock-inquiry/screen';
import { PopToolLabelScreen } from '../screens/pop-tool-label/screen';
import { PopWorkHistoryScreen } from '../screens/pop-work-history/screen';
import { PopMaterialLotLabelScreen } from '../screens/pop-material-lot-label/screen';
import { PopFieldReturnScreen } from '../screens/pop-field-return/screen';
import { PopMaterialReturnScreen } from '../screens/pop-material-return/screen';
import { PopMaterialDefectScreen } from '../screens/pop-material-defect/screen';
import { PopOqcInspectionScreen } from '../screens/pop-oqc-inspection/screen';
import { PopShipmentCompleteScreen } from '../screens/pop-shipment-complete/screen';
import { ProductLotSplitScreen } from '../screens/product-lot-split/screen';
import { ProductionFlowScreen } from '../screens/production-result/screen';
import { ReworkResultRegisterScreen } from '../screens/rework-result-register/screen';
import { RunningChangeScreen } from '../screens/running-change/screen';
import { PopHomeScreen } from '../screens/pop-home/screen';
import { PopSettingsScreen } from '../screens/pop-settings/screen';
import { ToolUsageScreen } from '../screens/tool-usage/screen';
import { WorkHoldRegisterScreen } from '../screens/work-hold-register/screen';
import { WorkStartScreen } from '../screens/work-start/screen';

export const POP_LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  '/pop/emergency-work-orders': '/pop/work-start?type=emergency',
  '/pop/worker-assignment': '/pop/home',
};

export const popRoutes: RouteObject[] = [
  { path: '/pop/home', element: <PopHomeScreen /> },
  { path: '/pop/settings', element: <PopSettingsScreen /> },
  { path: '/pop/material-input', element: <MaterialInputScanScreen /> },
  { path: '/pop/tool-usage', element: <ToolUsageScreen /> },
  { path: '/pop/tool-label', element: <PopToolLabelScreen /> },
  ...Object.entries(POP_LEGACY_REDIRECTS).map(([path, to]) => ({
    path,
    element: <Navigate to={to} replace />,
  })),
  { path: '/pop/downtime', element: <DowntimeRegisterScreen /> },
  { path: '/pop/material-lot-label', element: <PopMaterialLotLabelScreen /> },
  { path: '/pop/material-defect', element: <PopMaterialDefectScreen /> },
  { path: '/pop/goods-issue-qr', element: <GoodsIssueQrScreen /> },
  { path: '/pop/material-return', element: <PopMaterialReturnScreen /> },
  { path: '/pop/product-lot-split', element: <ProductLotSplitScreen /> },
  { path: '/pop/work-start', element: <WorkStartScreen /> },
  { path: '/pop/rework-results', element: <ReworkResultRegisterScreen /> },
  { path: '/pop/field-return', element: <PopFieldReturnScreen /> },
  { path: '/pop/work-history', element: <PopWorkHistoryScreen /> },
  { path: '/pop/production-result', element: <ProductionFlowScreen /> },
  { path: '/pop/running-change', element: <RunningChangeScreen /> },
  { path: '/pop/work-hold', element: <WorkHoldRegisterScreen /> },
  { path: '/pop/location-label', element: <PopLocationLabelScreen /> },
  { path: '/pop/issue-requests', element: <PopIssueRequestsScreen /> },
  { path: '/pop/stock', element: <PopStockInquiryScreen /> },
  { path: '/pop/direct-lot-label', element: <PopDirectLotLabelScreen /> },
  { path: '/pop/label-history', element: <PopLabelHistoryScreen /> },
  { path: '/pop/shipment-history', element: <PopShipmentHistoryScreen /> },
  { path: '/pop/inspection-history', element: <PopInspectionHistoryScreen /> },
  { path: '/pop/oqc-inspection', element: <PopOqcInspectionScreen /> },
  { path: '/pop/shipment-complete', element: <PopShipmentCompleteScreen /> },
];
