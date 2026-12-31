import { Navigate, Outlet, createBrowserRouter, type RouteObject } from 'react-router';

import { AppLayout } from '../app/layout';
import { AppCrash, ScreenError } from '../app/screen-error';
import { ShellGate } from '../app/shell-gate';
import { ShellHome } from '../app/shell-home';
import { WorkWarehouseWatch } from '../patterns/warehouse-choice';
import { WorkerSignInScreen } from '../screens/device-registration/sign-in';
import { EquipmentFailureScreen } from '../screens/equipment-failure/screen';
import { EquipmentInspectionScreen } from '../screens/equipment-inspection/screen';
import { InboundReceiptScreen } from '../screens/inbound-receipt/screen';
import { InboundVarianceScreen } from '../screens/inbound-variance/screen';
import { InOutHistoryScreen } from '../screens/inout-history/screen';
import { MaterialReturnScreen } from '../screens/material-return/screen';
import { MaterialIssueScreen } from '../screens/material-picking/issue-screen';
import { MaterialPickingScreen } from '../screens/material-picking/screen';
import { OutboxPendingScreen } from '../screens/outbox-pending/screen';
import { OutboxRejectionsScreen } from '../screens/outbox-rejections/screen';
import { MaterialInputScreen } from '../screens/material-input/screen';
import { ProductionIssueScreen } from '../screens/production-issue/screen';
import { PhysicalCountScreen } from '../screens/physical-count/screen';
import { ShopfloorReceiptScreen } from '../screens/shopfloor-receipt/screen';
import { StockInquiryScreen } from '../screens/stock-inquiry/screen';
import { StockTransferScreen } from '../screens/stock-transfer/screen';
import { ProductPickingScreen } from '../screens/product-picking/screen';
import { ProductLotSplitConfirmScreen } from '../screens/product-lot-split-confirm/screen';
import { ProductReceiptScreen } from '../screens/product-receipt/screen';
import { PutawayScreen } from '../screens/putaway/screen';
import { PutawayHistoryScreen } from '../screens/putaway-history/screen';
import { RecycleEntryScreen } from '../screens/recycle-entry/screen';
import { TemporaryPutawayScreen } from '../screens/temporary-putaway/screen';
import { RepairRoundtripScreen } from '../screens/repair-roundtrip/screen';
import { SettingsScreen } from '../screens/settings/screen';

const keepingShellOnError = (screens: RouteObject[]): RouteObject[] =>
  screens.map((screen) => ({ ...screen, errorElement: <ScreenError /> }));

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: (
      <AppLayout>
        <WorkWarehouseWatch />
        <ShellGate>
          <Outlet />
        </ShellGate>
      </AppLayout>
    ),
    errorElement: <AppCrash />,
    children: keepingShellOnError([
      { index: true, element: <WorkerSignInScreen /> },
      { path: 'screens', element: <ShellHome /> },
      { path: 'inbound-receipt', element: <InboundReceiptScreen /> },
      { path: 'inbound-variance', element: <InboundVarianceScreen /> },
      { path: 'putaway', element: <PutawayScreen /> },
      { path: 'material-return', element: <MaterialReturnScreen /> },
      { path: 'temporary-putaway', element: <TemporaryPutawayScreen /> },
      { path: 'putaway-history', element: <PutawayHistoryScreen /> },
      { path: 'recycle-entry', element: <RecycleEntryScreen /> },
      { path: 'inout-history', element: <InOutHistoryScreen /> },
      { path: 'stock-inquiry', element: <StockInquiryScreen /> },
      { path: 'material-picking', element: <MaterialPickingScreen /> },
      { path: 'material-issue', element: <MaterialIssueScreen /> },
      { path: 'production-issue', element: <ProductionIssueScreen /> },
      { path: 'material-input', element: <MaterialInputScreen /> },
      { path: 'shopfloor-receipt', element: <ShopfloorReceiptScreen /> },
      { path: 'stock-transfer', element: <StockTransferScreen /> },
      { path: 'location-move', element: <Navigate to="/stock-transfer" replace /> },
      { path: 'physical-count', element: <PhysicalCountScreen /> },
      { path: 'equipment-failure', element: <EquipmentFailureScreen /> },
      { path: 'equipment-inspection', element: <EquipmentInspectionScreen /> },
      { path: 'wip-handover', element: <Navigate to="/screens" replace /> },
      { path: 'repair-roundtrip', element: <RepairRoundtripScreen /> },
      { path: 'product-picking', element: <ProductPickingScreen /> },
      { path: 'product-lot-split-confirm', element: <ProductLotSplitConfirmScreen /> },
      { path: 'product-receipt', element: <ProductReceiptScreen /> },
      { path: 'outbox', element: <OutboxPendingScreen /> },
      { path: 'rejections', element: <OutboxRejectionsScreen /> },
      { path: 'settings', element: <SettingsScreen /> },
    ]),
  },
];

export const appRouter = createBrowserRouter(appRoutes);
