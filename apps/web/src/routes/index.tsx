import { Navigate, Outlet, createBrowserRouter, useSearchParams } from 'react-router';

import { AppLayout } from '../app/layout';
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
import { StockStatusRoute } from '../screens/stock-status/route';
import { StocktakingRedirect } from '../screens/stock-status/stocktaking-redirect';
import { SuspiciousMaterialHoldScreen } from '../screens/suspicious-material-hold/screen';
import { SupplierReturnScreen } from '../screens/supplier-return/screen';
import { UsersRolesScreen } from '../screens/users-roles/screen';
import { WarehouseLayoutScreen } from '../screens/warehouse-layout/screen';
import { WarehouseLocationScreen } from '../screens/warehouse-location/screen';

/** 작업지시 목록(W-02-01)의 권한 안내도 같은 메뉴를 가리킨다. */
const ProductionOrderRoute = () => (
  <ProductionOrderScreen permissionMenuPath={navMenuPath('/system/users-roles')} />
);
const ProductionOrderProcessRoute = () => (
  <ProductionOrderProcessScreen permissionMenuPath={navMenuPath('/system/users-roles')} />
);

/**
 * 옛 재고조정 주소(omf-all-around#394) — 재고조정 탭을 없애고 조정은 현황 관리에서 한다. 북마크 · 옛 링크가 그 메뉴의
 * 현황 관리로 간다. 실사 번호(`?count=`)를 단 옛 「조정 등록」 링크는 그 실사를 고른 재고실사로 간다(거기서 [조정 등록]).
 */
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

/**
 * 옛 「출고 요청 현황」 주소 — 「추가 출고 요청」과 한 탭 「출고 요청」으로 합쳤다(사용자 결정 2026-12-09). 북마크 · 옛 링크의
 * 조건 · 고른 요청(`?short=1` · `?id=` 등)은 그대로 싣고 간다. 옛 「부족」 보기(`?view=shortage`)는 없어져 요청 목록이 열린다.
 */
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

export const appRouter = createBrowserRouter([
  {
    path: '/',
    /*
     * ⭐ **가드는 셸 «바깥»이다.** 안에 두면 사이드바와 상단 바가 먼저 그려진 뒤 판정이 끝나,
     * 막으려던 사람에게 메뉴 구조가 그대로 보인다. 업무 자료는 서버가 401로 막지만 화면
     * 구성은 서버가 막아 주지 않는다.
     */
    element: (
      <RequireSession>
        <AppLayout>
          <Outlet />
        </AppLayout>
      </RequireSession>
    ),
    children: [
      /*
       * W-CO-05 — **로그인 직후 첫 화면이다**(IA). 그래서 루트가 여기로 보낸다. 그전까지 루트는
       * 「그때 있던 첫 화면」(창고·Location)을 가리키고 있었다 — 첫 화면이 없어서지 그 화면이
       * 시작점이어서가 아니었다.
       *
       * 계약 경로는 `/app/dashboard-summary`인데 주소 앞머리는 `dashboard/`를 쓰지 않고 이
       * 화면 하나로 선다 — 이 화면은 어느 섹션에도 속하지 않고 **모든 섹션 위에** 있다.
       */
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardScreen /> },
      { path: 'master-data/warehouse-location', element: <WarehouseLocationScreen /> },
      /* W-CO-08 — 창고·Location 바로 뒤다. 그 화면이 만든 위치를 여기서 도면에 얹는다. */
      { path: 'master-data/warehouse-layout', element: <WarehouseLayoutScreen /> },
      { path: 'master-data/shifts', element: <ShiftManagementScreen /> },
      /* 없어진 적치 규칙(omf-mes-server #907)의 옛 주소 — 즐겨찾기 · 알림 링크가 끊기지 않게 넘긴다. */
      {
        path: 'master-data/putaway-rule',
        element: <Navigate to="/master-data/warehouse-location" replace />,
      },
      { path: 'master-data/routing', element: <RoutingScreen /> },
      /* 공정 경로 관리의 「공정 관리」 탭을 탭 막대로 뗀 주소(#231) — 같은 화면이 보일 탭만 받는다. */
      { path: 'master-data/processes', element: <RoutingScreen tab="processes" /> },
      /* 검사 기준 — OA 공장 계정이 검사 유형 PQC 를 고르면 검사표 기준(W-06-24)을 연다(omf-all-around#255). */
      { path: 'master-data/inspection-standard', element: <InspectionStandardRoute /> },
      /* W-06-24 검사표 기준의 옛 주소 — 검사 기준 탭에 합쳤다(omf-all-around#255). 권한 판단은 이 주소로 남긴다. */
      {
        path: 'master-data/inspection-sheet-template',
        element: <Navigate to="/master-data/inspection-standard?type=PQC" replace />,
      },
      { path: 'master-data/defect-cause-code', element: <DefectCauseCodeScreen /> },
      /* 불량·원인코드 화면의 하위 탭을 탭 막대로 뗀 주소(#208) — 같은 화면이 보일 탭만 받는다. */
      {
        path: 'master-data/defect-process-mapping',
        element: <DefectCauseCodeScreen tab="mapping" />,
      },
      { path: 'master-data/common-code', element: <CommonCodeScreen /> },
      /* W-06-04 — 전용 자원이 아니라 공통코드의 코드값 편집기를 한 그룹으로 고정해 여는 진입점이다. */
      { path: 'master-data/integration-sync', element: <IntegrationSyncScreen /> },
      /* W-06-12 — 「ERP 연동 현황·이력」 묶음의 「ERP 송신」 탭. 송신 항목과 고른 항목의 송신 예정 목록이다. */
      { path: 'master-data/erp-inbound', element: <ErpInboundScreen /> },
      { path: 'master-data/erp-outbound', element: <ErpOutboundScreen /> },
      /*
       * ERP 에서 받은 데이터 조회(W-06-16~23) — 「ERP 연동 현황·이력」 묶음의 탭이다
       * (`app/nav-tree.ts`). 앞머리는 그 묶음이 선 「시스템 관리」를 따른다.
       */
      { path: 'system/erp-data/common-codes', element: <ErpCommonCodeScreen /> },
      { path: 'system/erp-data/employees', element: <ErpEmployeeScreen /> },
      { path: 'system/erp-data/items', element: <ErpItemScreen /> },
      { path: 'system/erp-data/partners', element: <ErpPartnerScreen /> },
      { path: 'system/erp-data/boms', element: <ErpBomScreen /> },
      { path: 'system/erp-data/purchase-orders', element: <ErpPurchaseOrderScreen /> },
      { path: 'system/erp-data/sales-orders', element: <ErpSalesOrderScreen /> },
      { path: 'system/erp-data/production-orders', element: <ErpProductionOrderScreen /> },
      { path: 'master-data/item-extended-attrs', element: <ItemExtendedAttrsScreen /> },
      /* 「품목·BOM 정보」 묶음의 BOM 탭(사용자 지시 2026-10-28). 코드는 W-06-05 를 따른다. */
      { path: 'master-data/item-boms', element: <ItemBomScreen /> },
      { path: 'master-data/master-change', element: <MasterChangeScreen /> },
      /* W-CO-02 — 기준정보가 아니라 시스템 운영이라 경로 앞머리를 가른다. */
      { path: 'system/users-roles', element: <UsersRolesScreen /> },
      /*
       * W-06-15 — 같은 규칙(사이드바 섹션)이다. 결재선은 마스터이지만 창고·품목 같은 업무
       * 기준정보가 아니라 **운영 설정**이고, 그 승인자가 곧 사용자·역할·권한의 사용자다.
       *
       * **네 PR이 함께 여는 자리다.** 단계를 세울 수 없는 상태에서는 이 줄을 두지 않았다 —
       * 단계가 0인 결재선만 만들 수 있는 화면을 노출하면 그 유형의 상신이 전부 거부된다
       * (정책 §5.2 — 접근 불가능한 경계).
       */
      { path: 'system/approval-route', element: <ApprovalRouteScreen /> },
      /* W-CO-15 — 공장별 주간 근무일(피처 003). 출고 작업일 계산에 쓴다. */
      { path: 'system/plant-working-days', element: <PlantWorkingDaysScreen /> },
      /*
       * W-CO-10 — 앞머리는 옛 사이드바 섹션(시스템 관리)을 따른다. **누구나 자기 것을 바꾸는
       * 자리**라 사이드바가 아니라 **상단 바의 사용자 자리**에서 연다(`app/layout.tsx`
       * `SessionActions` · 사용자 2026-10-20). 상단 바는 권한 판정 없이 늘 서므로, 관리자가 아닌
       * 사용자도 바꿀 길이 있어야 한다는 원칙(`docs/decisions.md` #9)이 그대로 지켜진다.
       *
       * **세 PR이 함께 여는 자리다.** 세 칸과 규칙(①)·요청과 성공(②)이 다 선 뒤에 이 줄을 둔다 —
       * 보낼 수 없는 비밀번호 변경 화면을 노출하면 사용자는 바꿨다고 믿고 떠난다
       * (정책 §5.2 — 접근 불가능한 경계).
       */
      /* W-CO-06 — 단말은 시스템 관리의 자원이다. 결재선 정의 뒤에 둔다. */
      { path: 'system/terminal-process-map', element: <TerminalProcessMapScreen /> },
      { path: 'system/password-change', element: <PasswordChangeScreen /> },
      /*
       * W-01-09 — 자재창고(도메인 01)의 첫 화면. 앞머리를 계약 경로(`/logistics/**`)와 같은
       * 낱말로 두어 화면과 계약의 대응이 주소에서 읽히게 한다. 뒤따르는 W-01 화면들이 그대로 쓴다.
       */
      { path: 'logistics/inbound-schedule', element: <InboundScheduleScreen /> },
      /* 입고 관리 묶음의 둘째 탭 — 초과분 발주 연결(오른쪽 창이던 것 · 사용자 지시 2026-10-28). 코드는 W-01-09 를 따른다. */
      { path: 'logistics/inbound-excess', element: <InboundExcessScreen /> },
      /* 입고 관리 묶음의 셋째 탭 — W-01-14 자재 관리 LOT 발행(005 · omf-all-around#254). */
      { path: 'logistics/material-lot-issue', element: <MaterialLotIssueScreen /> },
      /* 입고 관리 묶음의 마지막 탭 — W-01-16 입하/입고 작업 기록(005 · omf-all-around#254). */
      { path: 'logistics/inbound-work-record', element: <InboundWorkRecordScreen /> },
      /*
       * W-01-03 「입하 등록」 — **화면이 아니라 입고 관리의 라인 표에서 바로 한다**(사용자 지시 2026-10-24 · 옛 창은
       * 걷었다). 옛 「초과 입하 분리」 주소는 즐겨찾기가 죽지 않게 입고 관리로 옮겨 준다(고른 발주 `po` 는 그대로).
       */
      { path: 'logistics/over-receipt-split', element: <OverReceiptSplitRedirect /> },
      /*
       * W-01-11 — **이 저장소에서 처음으로 사이드바에 두지 않는 화면이다.**
       *
       * 근거: 이 화면은 **일반 구매 발주를 만드는 곳이 아니다**(착수 이슈 §6 ① · 스펙 §5-2).
       * 초과 입하분을 사후에 정산하는 자리이고, 무엇을 정산하는지가 주소의 질의값으로 실려야
       * 화면이 성립한다. 메뉴에 「신규 P/O 등록」이 서면 맥락 없는 진입이 기본 경로가 되고,
       * 그때 사용자가 하는 일이 곧 일반 구매 발주 등록이다 — 그 오인이 요구사항 위반이다.
       *
       * 대안 둘을 버린 이유. **상단 배너로 범위를 밝히고 메뉴에 올리는 것**은 배너가 읽히지
       * 않는 것을 전제로 설계해야 하므로 진입 자체를 줄이는 편이 싸다(배너는 화면에 그대로
       * 두었다). **항상 비활성인 메뉴 항목**은 죽은 항목을 남긴다.
       *
       * 그래서 **라우트만 연다.** 입하 등록(W-01-03)의 결과는 더 이상 이리로 오지 않는다(서버 장부 P-100 —
       * 초과분은 입하 예정 조회의 초과분 연결로 간다). 맥락(`receipt`)을 실은 주소로만 화면이 선다.
       *
       * 주소 앞머리는 다른 자재창고 화면과 같은 규칙(사이드바 섹션)을 따른다 — 메뉴에 서지
       * 않아도 이 화면이 속한 업무 묶음은 자재창고이고, 주소가 그 사실을 말해야 한다.
       * **차례는 옛 진입 경로를 따른다** — 옛 초과 입하 분리 주소 바로 뒤다. 메뉴가 없어 아래 화면들의
       * 업무 순서 사슬(예정 · 입하 등록 → 입고 → 재고 → 실사 → 반품 → 폐기)에 들지 않으므로,
       * 이 화면을 여는 화면 옆이 읽히는 자리다.
       */
      /*
       * W-01-01 — **차례가 업무 순서다.** 도착을 처리한 뒤(입하 등록) **받아들여도
       * 되는지를 먼저 판정하고**(IQC 수입검사·판정) 그 다음 창고로 받아들인다.
       *
       * 합격이 곧 Release 이고 그 LOT 이 정상품 입하 처리로 넘어간다(스펙 §5-1) — 두 화면이
       * 이 순서로 이어져 있어 사이에 다른 것을 끼우지 않는다.
       *
       * ⛔ **「품질」 섹션을 새로 만들지 않는다.** 통합 IA 가 이 화면을 **「자재/창고 >
       * 입하·검사」**에 두었다. 품질 섹션은 Lot Status 계열(W-03-xx)이 들어올 때 그 화면들이 연다.
       */
      /* 계정 공장에 따라 OA·부품 화면을 고른다(omf-all-around#211). */
      { path: 'logistics/iqc-inspection', element: <IqcInspectionRoute /> },
      /*
       * W-01-10 「입고 처리」 — **화면이 아니라 입고 관리의 LOT 줄에서 여는 창이다**(사용자 지시 2026-10-23 탭 합치기).
       * 옛 「자재 입고 처리」 주소는 즐겨찾기가 죽지 않게 입고 관리로 옮겨 준다. 옛 주소는 입하 전표를 골랐지만
       * 창은 LOT 하나로 서므로 조건은 옮기지 않는다. 차례는 업무 순서(입하 등록 → 입고 → 재고)를 따른다.
       */
      {
        path: 'logistics/goods-receipt',
        element: <Navigate to="/logistics/inbound-schedule" replace />,
      },
      /*
       * W-01-07 — 앞머리는 **사이드바 섹션(도메인)을 따른다.** 계약 경로와 같아지는 경우가
       * 많지만 그것이 근거는 아니다: 이 화면의 계약 경로는 `/inventory/**`·`/trace/**`인데
       * 화면은 「자재창고」 섹션에 들어간다. 한 섹션 안의 화면들이 서로 다른 앞머리를 가지면
       * 사용자와 개발자 모두 섹션과 주소를 대응시킬 수 없다.
       */
      { path: 'logistics/stock-status', element: <StockStatusRoute scope="material" /> },
      /*
       * 옛 재고실사(W-01-04) 주소 — 재고실사는 현황 관리 안으로 합쳤다(omf-all-around#393). 북마크 · 알림 링크가
       * 끊기지 않게 현황 관리의 위치별 보기로 넘긴다(`ct`가 가리킨 실사의 창고를 조건에 건다 — 실사를 고르지는 않는다).
       */
      { path: 'logistics/stocktaking', element: <StocktakingRedirect scope="material" /> },
      /*
       * W-01-12 — 같은 규칙(사이드바 섹션)이고 차례도 업무 순서다: 재고를 확인하고
       * (재고 현황) 장부와 실물을 맞춘 뒤(재고실사) **어긋난 것을 고친다**(재고조정).
       * 계약 경로는 `/inventory/adjustments`인데 주소 앞머리는 섹션을 따른다 — 이름은
       * `stock-status`(재고 현황)와 한 글자도 겹치지 않게 두었다.
       *
       * **여섯 PR이 함께 여는 자리다.** 등록·상신·전기·이력이 다 서기 전에는 이 줄을 두지
       * 않았다 — 전기할 수 없는 「재고조정」을 노출하면 사용자가 조정 전표를 만들어 놓고
       * **재고를 실제로 움직이지 못한다**(정책 §5.2 — 접근 불가능한 경계).
       *
       * **진입 경로가 둘이다**(W-01-11과 갈리는 자리): 사이드바 항목과 재고실사 마감 결과의
       * 링크. 메뉴에 두는 근거는 세 원천 중 **직접 등록**이 다른 화면을 거치지 않고 들어오는
       * 정상 경로라는 것이고(착수 이슈 §6), 링크가 이 주소를 가리키는지는 `index.test.tsx`가 잇는다.
       */
      {
        path: 'logistics/stock-adjust',
        element: <StockAdjustRedirect scope="material" />,
      },
      /*
       * 옛 자재 「폐기 처리」 탭(omf-all-around#375) — 탭을 없애고 현황 관리 [일괄 폐기] 팝업으로 옮겼다(omf-all-around#395).
       * 옛 주소 · 즐겨찾기는 자재 현황 관리를 열고 그 팝업을 바로 띄운다.
       */
      {
        path: 'logistics/material-disposal',
        element: <Navigate to="/logistics/stock-status?disposal=open" replace />,
      },
      /*
       * 옛 「재고 직접 등록」 탭(W-01-17) — 탭을 없애고 현황 관리 [재고 직접 등록] 팝업으로 옮겼다(omf-all-around#400).
       * 옛 주소 · 즐겨찾기는 자재 현황 관리를 열고 그 팝업을 바로 띄운다.
       */
      {
        path: 'logistics/stock-direct-registration',
        element: <Navigate to="/logistics/stock-status?direct=open" replace />,
      },
      /*
       * W-01-05 — 같은 규칙(사이드바 섹션)이고 차례도 업무 순서다: 예정 → 초과 분리 →
       * 입고 처리 → 재고 확인 → 실사 → **반품**. 되돌려 보내는 것은 앞의 다섯이 남긴
       * 결과를 대상으로 삼는다.
       *
       * **세 PR이 함께 여는 자리다.** 대상 조회·줄 선택까지만 선 상태에서는 이 줄을 두지
       * 않았다 — 반품할 수 없는 「공급사 반품 처리」를 노출하면 미완성 기능을 사용자에게
       * 내보이는 것이다(정책 §5.2 — 접근 불가능한 경계).
       */
      { path: 'logistics/supplier-return', element: <SupplierReturnScreen /> },
      /*
       * W-01-06 — 같은 규칙(사이드바 섹션)이고 차례도 업무 순서다: 예정 → 초과 분리 → 입고
       * 처리 → 재고 확인 → 실사 → 반품 → **폐기**. 못 쓰게 된 자재를 장부에서 덜어내는 일이라
       * 앞의 여섯이 남긴 결과를 대상으로 삼는다.
       *
       * 계약 경로는 반품과 같은 `/logistics/goods-issues`인데 주소는 **화면**을 가리킨다 —
       * 일반 출고·반품·기타 출고가 한 경로를 쓰므로(착수 이슈 §6) 리소스 이름을 주소로 삼으면
       * 세 화면이 한 주소를 다투게 된다.
       *
       * **다섯 PR이 함께 여는 자리다.** 상신까지만 선 상태에서는 이 줄을 두지 않았다 —
       * 처리할 수 없는 화면을 노출하면 사용자가 **승인까지 받아 놓고 아무것도 할 수 없다**
       * (정책 §5.2 — 접근 불가능한 경계).
       */
      { path: 'logistics/disposal-issue', element: <DisposalIssueScreen /> },
      /*
       * W-01-13 — 앞머리는 같은 규칙(사이드바 섹션)을 따른다. 계약 경로도 `/logistics/**`라 둘이
       * **우연히 같지만** 근거는 여기서도 섹션이다 — 계약을 근거로 삼았다면 W-01-07·W-01-12에서
       * 앞머리가 갈렸을 것이다(그쪽 계약은 `/inventory/**`인데 주소는 `/logistics/`다).
       *
       * ⛔ **취소 리소스의 이름을 주소로 삼지 않는다.** 이 화면이 취소를 보내는 계약 경로는 셋이고
       * (`goods-receipts`·`inbound-receipts`·`goods-issues`) 그 셋은 이미 다른 화면들이 쓴다 —
       * 리소스를 주소로 삼으면 한 주소를 여러 화면이 다툰다. 주소는 **화면**을 가리킨다.
       *
       * **차례는 「자재창고」 섹션의 맨 뒤다.** 앞의 여덟이 물건이 오가는 순서이고(예정 → 초과
       * 분리 → 입고 → 재고 확인 → 실사 → 조정 → 반품 → 폐기), 이 화면은 그 흐름이 **남긴 문서들을 가로질러 보고 되돌리는**
       * 일이라 순서에 끼워 넣을 자리가 없다(`master-data/master-change`가 같은 이유로 마스터
       * 항목들 뒤에 섰다).
       *
       * **다섯 PR이 함께 여는 자리다.** 목록·상세·취소 요청·승인 진행·취소 실행이 다 서기 전에는
       * 이 줄을 두지 않았다 — 취소는 반드시 승인을 타는데 실행할 자리가 없는 채로 열면 사용자가
       * **승인을 받아 놓고 아무것도 할 수 없다**(정책 §5.2 — 접근 불가능한 경계).
       *
       * ⚠ **지금 이 화면은 목록을 한 번도 부르지 못한다.** 문서 유형 값 목록이 아직 확정되지 않아
       * (자리표시 빈 표) 계약이 필수로 두는 질의값을 만들 수 없고, 화면은 그 사실을 말하는 안내만
       * 낸다. 그럼에도 여는 이유는 **남은 것이 값 하나뿐**이라는 것이다 — 취소 실행까지 다 서
       * 있어 표가 채워지는 순간 화면 전체가 저절로 살아난다.
       */
      { path: 'logistics/document-progress', element: <DocumentProgressScreen /> },
      /* W-02-01 — 생산의 첫 화면이며 주소는 API 리소스가 아니라 화면을 가리킨다. */
      {
        path: 'production/production-orders',
        element: <ProductionOrderRoute />,
      },
      /* W-02-01 처리 화면 — 주소에 업무 번호(ERP W/O 번호)를 쓴다. W-02-02~04 를 단계로 합쳤다. */
      {
        path: 'production/production-orders/:productionOrderNo',
        element: <ProductionOrderProcessRoute />,
      },
      /*
       * W-02-06 — P/O 수신·조회 바로 뒤다. 받은 P/O 가 «바뀌었을 때» 판정하는 자리라
       * 그 화면이 만든 목록 위에서 이어진다.
       */
      { path: 'production/po-change-review', element: <PoChangeReviewScreen /> },
      /* W-02-02 — P/O를 고른 뒤 계획을 편성하므로 생산의 둘째 공개 화면이다. */
      { path: 'production/production-plans', element: <LegacyPlanRedirect /> },
      /* W-02-03 — 생산계획의 W/O에 4M 자원을 배정하고 유효성을 점검한다. */
      { path: 'production/work-order-assignments', element: <LegacyAssignmentRedirect /> },
      /* W-02-04 — 4M 배정을 마친 W/O를 확정·배포하고 생산LOT을 선발행한다. */
      { path: 'production/work-order-release', element: <LegacyReleaseRedirect /> },
      /* W-02-05 — 같은 생산 섹션의 마감·모니터링 화면이다. */
      { path: 'production/work-order-close', element: <WorkOrderCloseScreen /> },
      /*
       * W-02-07 — 계획 없이 W/O를 직접 만들어 배포한다. 계획을 거치는 위 흐름과 갈래가 달라
       * 그 뒤에 둔다.
       */
      { path: 'production/emergency-work-orders', element: <EmergencyWorkOrderScreen /> },
      /*
       * 「출고 요청」 탭 — W-02-11 출고 요청 현황(피처 003)과 W-02-10 추가 출고 요청을 한 탭으로 합쳤다(사용자 결정 2026-12-09).
       * 요청 목록 · 상세 · 부족 옆 오른쪽 칸에서 새 요청을 만든다(긴급 W/O 의 부족분도 여기서 잇는다).
       */
      { path: 'production/material-issue-requests', element: <MaterialIssueRoute /> },
      { path: 'production/material-issue-status', element: <MaterialIssueStatusRedirect /> },
      /* W-02-12 — 생산 창고 보충(피처 004). */
      {
        path: 'production/warehouse-replenishment',
        element: <ProductionWarehouseReplenishmentScreen />,
      },
      /* 자동 보충 설정 — 생산 창고 보충(W-02-12)의 실행 시각 설정을 탭으로 뗐다(사용자 지시 2026-12-09). */
      {
        path: 'production/warehouse-replenishment-settings',
        element: <AutoReplenishmentSettingsScreen />,
      },
      /*
       * W-02-08 — 발행한 W/O 가 지금 어디까지 왔는지 본다. 만드는 화면들 뒤, 조회 자리다.
       * 저장 액션이 없는 읽기 전용 화면이다.
       */
      { path: 'production/work-order-progress', element: <WorkOrderProgressScreen /> },
      /*
       * W-02-13 자재 기준 생산 추적 · W-02-14 제품 기준 역추적(피처 015) — 진행을 본 뒤 그 LOT 이 어디로 갔는지(정방향),
       * 제품에 무엇이 들어왔는지(역방향) 본다. 조회 자리라 진행현황 바로 뒤다.
       */
      { path: 'production/material-trace', element: <MaterialTraceScreen /> },
      { path: 'production/product-trace', element: <ProductTraceScreen /> },
      /* W-02-09 LOT 생산 이력 조회의 옛 주소 — LOT 종류에 맞는 새 화면으로 넘긴다(피처 015 FR-018). */
      { path: 'production/lot-trace', element: <LotTraceLegacyRedirect /> },
      /*
       * W-03-01 — Lot Status 계열의 첫 화면이므로 품질관리 섹션을 연다.
       * 계약의 /quality/**와 주소 앞머리가 같지만 근거는 사이드바 업무 섹션이다.
       * 현재 LOT 상태와 보류 등록·해제 이력을 함께 보는 조회 화면이다.
       */
      { path: 'quality/lot-status', element: <LotStatusHistoryScreen /> },
      /*
       * 옛 「LOT 상태 이력」 · 「LOT 상태 변경」 탭 주소 — 두 탭을 LOT 현황에 합쳤다(사용자 결정 2026-12-08). 북마크 · 옛 링크는
       * LOT 현황으로 간다. 상태 변경(W-03-02)은 LOT 현황의 LOT 상세 안 「상태 변경」 줄이 맡는다.
       */
      {
        path: 'quality/lot-status-history',
        element: <Navigate to="/quality/lot-status" replace />,
      },
      {
        path: 'quality/lot-status-transition',
        element: <Navigate to="/quality/lot-status" replace />,
      },
      /* W-03-03 — W-03-02에서 판정할 의심 LOT을 먼저 보류하므로 바로 뒤에 둔다. */
      { path: 'quality/suspicious-material-hold', element: <SuspiciousMaterialHoldScreen /> },
      /* W-03-05 — 측정치는 검사 결과 상세 안의 표로 본다(따로 여는 쪽 없음 · omf-all-around#217). */
      { path: 'quality/inspection-results', element: <InspectionResultInsightsPage /> },
      /* 불량 분석 — 검사 실적·결과(W-03-05)의 보기 단추를 탭으로 뗐다(사용자 지시 2026-12-09). */
      { path: 'quality/defect-analysis', element: <DefectAnalysisPage /> },
      /*
       * W-03-10 — 「부적합 처분 관리」 메뉴는 없앴다(omf-all-around#354). 처분은 검사 조회·판정의 IQC · OQC 탭 안
       * 처분 상자가 한다. 옛 주소(`?nonconformanceId=` · `?item=`)는 그 부적합이 속한 탭으로 넘긴다.
       */
      { path: 'quality/dispositions', element: <DispositionLegacyRedirect /> },
      /*
       * W-03-11 — PQC 검사 등록·조회(omf-all-around#107 · 설계보다 앞선 화면). 현장 POP 의 PQC 와
       * 같은 판정을 관리웹에서 등록하고 지난 의뢰를 본다.
       */
      { path: 'quality/pqc-inspections', element: <PqcInspectionRegisterScreen /> },
      /* 검사 수준 관리(W-03-12)의 옛 주소 — 화면과 권한을 검사 기준 관리(W-06-02)에 합쳤다(omf-all-around#357). */
      {
        path: 'quality/inspection-levels',
        element: <Navigate to="/master-data/inspection-standard?type=IQC" replace />,
      },
      /* W-03-13 — 제품 검사표 조회(omf-all-around#89 · 설계보다 앞선 화면). 시리얼별 OA 제품 검사표 조회·서명·승인. */
      { path: 'quality/inspection-sheets', element: <InspectionSheetScreen /> },
      /*
       * W-04-11 — 재등록은 제품 재고 관리 › 제품 현황 관리의 [재등록] 단추로 옮겼다(omf-all-around#375). 옛 주소와
       * 즐겨찾기는 그 탭을 「처리 대기만」으로 연다 — 반품·클레임의 바로가기와 같은 자리다.
       */
      {
        path: 'shipment/stock-reinstatements',
        element: <Navigate to="/shipment/product-stock-status?pending=true" replace />,
      },
      /*
       * 제품 재고 관리(omf-all-around#375) — 자재 재고 관리의 세 화면을 제품 범위로 연다. 폐기 처리는 현황 관리의
       * [일괄 폐기] 팝업 · 「폐기」 탭으로 옮겼다(omf-all-around#395).
       */
      { path: 'shipment/product-stock-status', element: <StockStatusRoute scope="product" /> },
      { path: 'shipment/product-stocktaking', element: <StocktakingRedirect scope="product" /> },
      {
        path: 'shipment/product-stock-adjust',
        element: <StockAdjustRedirect scope="product" />,
      },
      /*
       * W-CO-09 — 앞머리는 같은 규칙(사이드바 섹션)이고 계약 경로(`/app/**`)를 따르지 않는다.
       * 결재함은 기준정보도 시스템 운영도 아니라 **일하는 자리**여서 섹션을 새로 연다.
       *
       * **세 PR이 함께 여는 자리다.** 목록·상세까지만 선 상태에서는 이 줄을 두지 않았다 —
       * 결재할 수 없는 「결재함」을 노출하면 사용자가 **자기 차례인 요청을 보면서 아무것도
       * 할 수 없다**(정책 §5.2 — 접근 불가능한 경계).
       */
      /*
       * W-05-12 — **도메인 05(설비/툴)의 첫 화면이자 주소 앞머리 `/equipment`의 첫 자리다.**
       *
       * 앞머리는 **사이드바 섹션(도메인)을 따른다** — 계약 경로는 `/mdm/**`이지만 그것이
       * 근거가 아니다(기준정보 화면들이 이미 같은 규칙을 쓴다). 한정어 없는 `master`가
       * 설비 마스터인 이유는 이 섹션의 주어가 「설비」이기 때문이며, 뒤따르는 형제들은
       * 자기 이름을 붙인다(`tool-master`·`gauge-master`·`work-calendar`…).
       *
       * **여섯 PR이 함께 여는 자리다.** 그룹 목록·등록·수정·중지와 설비 목록·등록·수정·중지가
       * 다 서기 전에는 이 줄을 두지 않았다 — 그룹만 있고 설비를 붙일 수 없는 「설비 마스터」를
       * 노출하면 사용자가 화면을 열어 놓고 할 일을 할 수 없다(정책 §5.2 — 접근 불가능한 경계).
       *
       * ⚠ **점검 항목은 아직 없다.** 이 화면의 범위인지 설계에 물어 두었고(`omf-mes#186`),
       * 범위라면 별도 슬라이스로 잇는다. 착수 이슈가 적은 범위 — 설비와 설비 그룹 — 는
       * 이것으로 완결된다.
       */
      { path: 'equipment/master', element: <EquipmentMasterScreen /> },
      /*
       * W-05-11 — **라우트만 연다. 사이드바에는 두지 않는다.**
       *
       * 이 화면은 `equipmentTypeCode` 로 계측기를 가려내는데 **그 값 목록이 아직 없다**
       * (설계 질의 `omf-mes#195` · 추적 `#145`). 그동안은 조건을 걸지 않고 전체 설비를
       * 보이며 배너로 그 사실을 밝힌다 — 조건을 걸면 목록이 늘 비어 화면이 통째로 죽는다.
       *
       * ⚠ **그 상태를 「계측기 마스터」라는 이름의 메뉴로 여는 것이 맞는지 설계에 물어 두었고,
       * 회신 전까지 메뉴를 세우지 않는다.** 메뉴 이름은 사용자에게 「여기 있는 것은 계측기다」를
       * 약속하는데 지금은 그렇지 않다 — 배너가 있어도 메뉴 이름이 먼저 읽힌다.
       * 값 목록이 들어오면 배너가 저절로 사라지고, 그때 메뉴 한 줄만 더하면 된다.
       *
       * 라우트를 먼저 여는 이유는 **주소가 회신이 걸릴 자리**이기 때문이다 — 메뉴도 다른
       * 화면의 링크도 이 주소를 가리키게 되고, 주소가 없으면 어느 쪽도 이을 수 없다.
       * 형제 화면(W-05-12)의 검교정 주기 칸이 「계측기 마스터에서 정합니다」라고 말하고 있어
       * **거기서 이리로 잇는 링크**가 다음 자리다(그 링크는 저장하지 않은 입력을 버리게 되므로
       * 파기 확인과 함께 가야 한다 — 이 슬라이스에 넣지 않는다).
       *
       * 앞머리는 형제와 같은 규칙(사이드바 섹션)을 따르고, 이름은 위 주석이 예고한 대로
       * `gauge-master` 다 — 한정어 없는 `master` 는 이 섹션의 주어인 설비의 것이다.
       *
       * ⭐ **미루던 이유가 없어져 메뉴를 세웠다**(설계 회신 `omf-mes#195` · 시드 `omf-mes#182`).
       * 유형 값 목록이 확정돼 사용자가 실제로 계측기만 골라 볼 수 있으므로 이름이 더는
       * 거짓이 아니다. 이제 메뉴에 서지 않는 화면은 W-01-11 하나뿐이다 — 그쪽은 **맥락 없는
       * 진입이 요구사항 위반**이라 영영 두지 않는 것이라 수명이 다르다.
       */
      { path: 'equipment/gauge-master', element: <GaugeMasterScreen /> },
      /*
       * W-05-13 — **라우트와 메뉴를 함께 연다.**
       *
       * ⭐ **형제(W-05-11)와 갈리는 자리다.** 그쪽은 계측기 전용 자원이 없어 전체 설비를
       * 보이는 중이라 「계측기 마스터」라는 메뉴 이름이 약속을 어긴다. 이쪽은 **자원이 따로
       * 있어**(`/mdm/molds`) 목록에 서는 것이 정확히 툴이다 — 도구 유형 값 목록이 미결이지만
       * (`omf-mes#145`) 그것은 **좁히는 축 하나**이지 목록의 내용을 정하는 조건이 아니다.
       * 메뉴 이름이 참이므로 미룰 이유가 없다.
       *
       * **네 PR이 함께 여는 자리다.** 목록·등록/수정·사용 중지/폐기·엑셀 올리기가 다 선 뒤에
       * 연다 — 등록할 수 없는 「마스터」를 노출하면 사용자가 화면을 열어 놓고 할 일을 할 수
       * 없다(정책 §5.2 — 접근 불가능한 경계).
       *
       * 앞머리는 형제들과 같은 규칙(사이드바 섹션)을 따르고, 이름은 W-05-12 주석이 예고한
       * 대로 `tool-master` 다 — 한정어 없는 `master` 는 이 섹션의 주어인 설비의 것이다.
       */
      { path: 'equipment/tool-master', element: <ToolMasterScreen /> },
      /*
       * W-05-09 — **라우트와 메뉴를 함께 연다.**
       *
       * **일곱 PR이 함께 여는 자리다.** 캘린더 목록·등록/수정 · 사용 중지 · 달력 그리드 ·
       * 하루 편집 · 일괄 적용 · 적용 대상 · 해석 미리보기가 다 선 뒤에 연다 — 일자를 고칠 수
       * 없는 「작업 캘린더 설정」을 노출하면 사용자가 화면을 열어 놓고 할 일을 할 수 없다
       * (정책 §5.2 — 접근 불가능한 경계).
       *
       * ⚠ **사유 코드 값 목록이 미결이지만 메뉴를 미루지 않는다**(`omf-mes#145`).
       * 사유는 계약이 **선택**으로 둔 값이라 비워 두어도 저장되고, 목록의 내용을 정하는
       * 조건도 아니다 — 「작업 캘린더 설정」이라는 메뉴 이름이 약속하는 것은 그대로 참이다.
       * (형제 W-05-11 이 메뉴를 미룬 것과 갈리는 근거다.)
       *
       * 앞머리는 형제들과 같은 규칙(사이드바 섹션)을 따르고, 이름은 W-05-12 주석이 예고한
       * 대로 `work-calendar` 다.
       */
      { path: 'equipment/work-calendar', element: <WorkCalendarScreen /> },
      /*
       * W-05-07 — **라우트와 메뉴를 함께 연다.**
       *
       * **다섯 PR이 함께 여는 자리다.** 설비별 채널 목록 · 등록/수정 · 검사 항목 연결 ·
       * 수신 로그에서 가져오기 · 사용 여부가 다 선 뒤에 연다 — **잇지 못하는 「매핑 관리」를
       * 노출하면 사용자가 미매핑 채널을 보면서 아무것도 할 수 없다**(정책 §5.2 — 접근
       * 불가능한 경계). 이 화면은 특히 그렇다: 목록만 있으면 「값이 버려진다」는 경고만
       * 읽히고 그것을 멈출 방법이 화면에 없다.
       *
       * ⚠ **계약이 이어 둔 검사 항목의 이름을 내려주지 않지만 메뉴를 미루지 않는다**
       * (`omf-mes#203`). 그것은 **표시의 한계**이지 「수집 채널 매핑 관리」라는 이름이
       * 약속하는 것 — 채널을 항목에 잇는 자리 — 을 어기지 않는다. 잇는 일은 온전히 된다.
       * (형제 W-05-11 이 메뉴를 미룬 것과 갈리는 근거다. 그쪽은 목록에 서는 것이 계측기가
       * 아니어서 **이름 자체가 거짓**이었다.)
       *
       * 앞머리는 형제들과 같은 규칙(사이드바 섹션)을 따른다. 이름은 `collection-channels` 로
       * **복수**다 — 형제들이 단수인 것은 그것들이 「마스터」라는 한 벌을 가리키기 때문이고,
       * 이 화면이 다루는 것은 설비마다 여럿인 채널이다.
       */
      { path: 'equipment/collection-channels', element: <CollectionChannelScreen /> },
      /*
       * W-05-01 — **라우트와 메뉴를 함께 연다. 도메인 05 의 마지막 화면이다.**
       *
       * **다섯 PR이 함께 여는 자리다.** 비율 목록 · 등록/수정 · 종료 · 환산 스위치 ·
       * 미리보기가 다 선 뒤에 연다 — **비율을 정할 수 없는 「파라미터 설정」을 노출하면
       * 사용자가 스위치만 켜 놓고 아무것도 못 한다**(정책 §5.2 — 접근 불가능한 경계).
       *
       * ⚠ **낙관적 잠금이 이 자원에 없지만 메뉴를 미루지 않는다**(`omf-mes#210`).
       * 그것은 **동시 편집에서만 드러나는 한계**이지 「타발수 환산 파라미터 설정」이라는
       * 이름이 약속하는 것 — 비율과 사용 여부를 정하는 자리 — 을 어기지 않는다.
       * 정하는 일은 온전히 된다.
       *
       * 앞머리는 형제들과 같은 규칙(사이드바 섹션)을 따른다. 이름은 `shot-conversion` 이다 —
       * 계약 경로는 `/app/operation-policies` 지만 그것은 **여러 화면이 나눠 쓰는 범용 표**라
       * 주소로 삼으면 이 화면이 그 표 전체를 다루는 것처럼 읽힌다. 화면이 정하는 것의
       * 이름을 쓴다.
       */
      { path: 'equipment/shot-conversion', element: <ShotConversionScreen /> },
      /*
       * W-05-08 — 설비/툴 섹션의 조회 화면이다. 계약 경로는 `/maintenance/**`이지만 주소
       * 앞머리는 같은 규칙(사이드바 섹션)을 따른다 — 비가동은 보전 업무의 기록이 아니라
       * **설비가 선 시간**을 보는 자리라 설비/툴에 든다.
       */
      { path: 'equipment/downtime-summary', element: <DowntimeSummaryScreen /> },
      /*
       * W-05-10 — 계측기 마스터(W-05-11) 바로 뒤다. 이력을 적으려면 그 마스터가 있어야 하고,
       * 인접이 그 관계를 드러낸다. 계약 경로는 `/maintenance/**`이지만 주소 앞머리는 같은
       * 규칙(사이드바 섹션)을 따른다.
       */
      { path: 'equipment/gauge-calibration', element: <GaugeCalibrationScreen /> },
      /*
       * W-05-04 — 설비 마스터 계열 뒤, 비가동 집계 앞이다. 고장 처리는 **일하는 화면**이라
       * 정해 두는 화면들과 결과를 보는 화면 사이에 선다. 계약 경로는 `/maintenance/**`이지만
       * 주소 앞머리는 같은 규칙(사이드바 섹션)을 따른다.
       */
      { path: 'equipment/failures', element: <EquipmentFailureScreen /> },
      /*
       * W-05-05 — 고장 처리 바로 뒤다. 고장이 트리거의 한 원천이라 앞선 화면이 만든 것을
       * 이 화면이 묶는다 — 인접이 그 흐름을 드러낸다.
       */
      { path: 'equipment/maintenance-orders', element: <MaintenanceOrderScreen /> },
      /*
       * W-05-06 — 보전지시 발행 바로 뒤다. 지시가 이 실적의 대상이고, 인접이 그 흐름을 드러낸다.
       */
      { path: 'equipment/maintenance-results', element: <MaintenanceResultScreen /> },
      /*
       * W-05-02 — 툴 마스터 계열이 아니라 **보전 흐름** 쪽이다. 설비 보전 실적 뒤에 두어
       * 「설비 보전 → 툴 보전」 차례를 만든다.
       */
      { path: 'equipment/tool-pm-order', element: <ToolPmOrderScreen /> },
      /* W-05-03 — 오더 생성 바로 뒤다. 오더가 이 실적의 대상이다. */
      { path: 'equipment/tool-pm-result', element: <ToolPmResultScreen /> },
      { path: 'approval/inbox', element: <ApprovalInboxScreen /> },
      /*
       * W-CO-03 — 계약 경로는 `/app/notifications`인데 앞머리는 같은 규칙(사이드바 섹션)을
       * 따른다. 알림은 **자기 섹션**을 갖는다 — 설계의 IA가 「시스템/공통 > 알림」으로 두었고,
       * 뒤따르는 알람 수신자 설정·공지가 같은 섹션에 들어온다.
       *
       * ⛔ **「시스템 관리」에 넣지 않는다.** 그 섹션은 **관리자가 남을 설정하는 자리**인데
       * (사용자·역할·권한 · 결재선 정의) 알림센터는 **누구나 자기가 받은 것을 보는 자리**다.
       *
       * **네 PR이 함께 여는 자리다.** 기간·목록·조건·쪽 이동·읽음 처리가 다 선 뒤에 연다 —
       * 읽음으로 바꿀 수 없는 동안에는 이 줄을 두지 않았다(정책 §5.2 — 접근 불가능한 경계).
       * 알림은 계속 쌓이는데 지울 수도 읽음으로 바꿀 수도 없으면 화면이 늘 밀린 것으로 보인다.
       */
      { path: 'notification/center', element: <NotificationCenterScreen /> },
      /* W-CO-11 — 알림 이벤트별 수신 규칙을 관리한다. 이벤트 목록 자체는 계약이 소유한다. */
      { path: 'notification/recipient-settings', element: <AlarmRecipientSettingsScreen /> },
      /* W-CO-14 — 인계 작업 종류별 담당자(피처 002). 종류 목록은 계약이 소유한다. */
      { path: 'notification/handover-settings', element: <HandoverAlertSettingsScreen /> },
      /* W-CO-12 — Zalo 연결 정보(001). */
      { path: 'notification/zalo-connection', element: <ZaloConnectionScreen /> },
      /* W-CO-13 — 이벤트 처리 결과와 Zalo 발송 이력(001). */
      { path: 'notification/dispatch-history', element: <DispatchHistoryScreen /> },
      /* W-CO-04 — 알림 묶음이다. 알림센터가 받는 자리이고 이쪽이 보내는 자리다. */
      { path: 'notification/notices', element: <NoticeScreen /> },
      /*
       * W-04-02 — **출하(도메인 04)의 첫 화면.** 계약 경로가 `/logistics/**`이지만 앞머리는
       * `shipment/`를 쓴다 — IA가 이 화면을 「자재창고」가 아니라 새 「출하」 섹션에 두었고
       * (착수 이슈 §1), W-01-07(재고 현황)이 이미 계약 경로와 사이드바 섹션이 갈릴 때는
       * 섹션을 따른다는 선례를 남겼다.
       */
      /*
       * W-04-01 — **출하(도메인 04)에서 가장 먼저 도는 화면**이지만 W-04-02보다 뒤에 적는다.
       * 이 저장소에 이미 W-04-02(예정 목록)가 있었고 그 화면이 먼저 이 섹션을 열었다 —
       * 목록에 화면을 더하는 차례는 착수 순서를 따르고, 사이드바의 항목 차례(업무 순서)와는
       * 별개다. 계약 경로는 `/logistics/**`이지만 앞머리는 `shipment/`를 쓴다 — W-04-02와
       * 같은 선례(사이드바 섹션을 따른다)다.
       */
      { path: 'shipment/shipment-request-create', element: <ShipmentRequestCreateScreen /> },
      { path: 'shipment/shipment-schedule', element: <ShipmentScheduleScreen /> },
      /*
       * W-04-04 — 같은 규칙(사이드바 섹션)이다. 계약 경로는 `/logistics/**`이지만 출하 처리는
       * 출하 섹션에 둔다 — W-04-02와 같은 선례를 따른다. 업무 순서로는 편성(W-04-01) →
       * 예정 목록(W-04-02) → 이 화면(피킹완료 후보를 상차·실물 출고 처리) 순이라 예정 목록
       * 바로 뒤에 둔다.
       */
      { path: 'shipment/shipment-processing', element: <ShipmentProcessingScreen /> },
      /*
       * W-04-05 — 같은 출하 생성 경로를 쓰되 창고 경유·피킹·포장을 건너뛰는 예외 흐름이라
       * 정상 흐름(W-04-04) 바로 뒤에 둔다. 앞에 두면 예외가 기본으로 읽힌다.
       */
      { path: 'shipment/expedited-shipment', element: <ExpeditedShipmentScreen /> },
      /*
       * W-04-12 출하 내역은 없어졌다(피처 012 FR-023) — 옛 주소는 출하 예정 목록(W-04-02)으로 넘긴다.
       * 그 일(ERP 송신 · 취소 요청 · 실행 · 미확정 확정)은 W-04-02 상세 「출하」 칸이 맡는다.
       */
      { path: 'shipment/shipment-confirm', element: <ShipmentConfirmRedirect /> },
      /*
       * W-04-10 — 출하가 아니라 «되돌아온 물건을 버리는» 일이라 확정 뒤에 둔다. 처분 판정이
       * 선행이고 결재를 타므로 만드는 화면들과 축이 다르다.
       */
      {
        /* 제품 「폐기 처리」 탭을 없앴다(omf-all-around#395) — 제품 현황 관리를 열고 [일괄 폐기] 팝업을 바로 띄운다. */
        path: 'shipment/product-disposal-request',
        element: <Navigate to="/shipment/product-stock-status?disposal=open" replace />,
      },
      /*
       * W-04-08 — 같은 규칙(사이드바 섹션)이다. 계약 경로는 `/logistics/**`이지만
       * 완제품 재고·Lot Status 조회는 출하 섹션에 둔다 — W-04-02와 같은 선례를 따른다.
       */
      /*
       * W-04-03 — 같은 규칙(사이드바 섹션)이다. 계약 경로는 `/quality/**`이지만 OQC 출하검사
       * 판정은 출하 섹션에 둔다 — W-04-02와 같은 선례를 따른다. 이 목록의 차례는 **착수 순서**라
       * 업무 순서(예정 목록 → 이 화면 → 출하 처리)와 별개이며, 그 차례는 사이드바가 든다.
       */
      { path: 'shipment/oqc-inspection', element: <OqcInspectionScreen /> },
      /*
       * W-04-07 — 같은 규칙(사이드바 섹션)이다. 계약 경로는 `/quality/**`이지만 IA가 이 화면을
       * 「출하 > 반품·재고」에 두었다. 이 화면은 부적합을 등록하고 판정을 «의뢰»만 한다 — 판정 자체는
       * 검사 조회·판정 OQC 탭 「판정 의뢰」다 — 이 화면의 「판정 결과 보기」는 옛 주소(`quality/dispositions`)로 열어
       * 넘기기가 그 부적합을 고른 채로 보낸다(omf-all-around#354).
       */
      { path: 'shipment/disposition-requests', element: <DispositionRequestScreen /> },
      /*
       * W-04-06 — 같은 규칙(사이드바 섹션)이다. 입고 계약 경로는 `/logistics/goods-receipts`지만 IA가
       * 이 화면을 「출하 > 반품·재고」에 두었다 — 확정된 출하가 돌아오는 유일한 입구라 출하 섹션이다.
       */
      { path: 'shipment/return-receipts', element: <ReturnReceiptScreen /> },
    ],
  },
  /*
   * W-CO-01 — **셸 자식이 아닌 첫 라우트다.** 위 배열의 형제로 서서 `AppLayout`을 지나지 않는다.
   *
   * 근거: 아직 로그인하지 않은 사람에게 사이드바를 보이면 **누를 수 없는 항목만 늘어선 화면**이
   * 된다. 링크가 서 있으니 눌러 보고, 눌러도 아무 일이 없거나 같은 로그인 화면으로 되돌아온다 —
   * 그 자리에서 사용자가 배우는 것은 「이 앱은 고장 났다」다. 상단 바의 사용자 이름 자리도
   * 비어 있어야 할 이유가 없는 자리에 비어 선다.
   *
   * 대안 둘을 버린 이유. **셸 안에 두고 사이드바만 감추는 것**은 셸이 「인증 상태」를 알아야
   * 하므로 지금 두지 않기로 한 라우트 가드를 셸에 흘려 넣는다. **별도 라우터**는 라우트 표가
   * 둘이 되어 「이 주소가 어디 있는가」를 두 곳에서 찾게 만든다.
   *
   * ⛔ **사이드바에 올리지 않는다.** 로그인은 메뉴 항목이 아니다 — 이미 로그인한 사람에게는
   * 죽은 항목이고, 로그인하지 않은 사람은 그 메뉴를 볼 수 없다(이 화면에 사이드바가 없다).
   * W-01-11이 세운 규율(라우트만 열고 메뉴에 두지 않는다)과 같은 형태이며, 근거는 다르다 —
   * 그쪽은 맥락 없는 진입을 막는 것이고 이쪽은 **메뉴가 성립하지 않는 것**이다.
   *
   * ⭐ **역방향으로 막는다**(#1019). 이미 로그인한 사람이 주소창으로 여기를 열면 로그인 화면을
   * 보이지 않고 앱 안으로 돌려보낸다 — 보이면 자기가 로그인된 줄 모르고 자격을 한 번 더 친다.
   */
  {
    path: '/login',
    element: (
      <GuestOnly>
        <LoginScreen />
      </GuestOnly>
    ),
  },
  /*
   * ⛔ **POP(현장 단말) 화면은 이 표에 없다.** POP은 관리웹의 한 구역이 아니라 다른
   * 프로그램이고, 라우트 표(`routes/pop.tsx`)도 진입점(`app/pop-main.tsx`)도 번들도
   * 그쪽이 따로 갖는다 — 모바일(`apps/mobile`)이 자기 표를 갖는 것과 같은 형태다.
   *
   * 여기서 펼쳐 넣으면 관리웹 번들에 현장 단말 화면 전부가 실리고, 브라우저에서 `/pop/...`이
   * 관리웹 번들로 열려 **검증 대상이 실제 POP 셸이 아니게 된다**(#752).
   *
   * ⛔ **새 P- 화면을 이 파일에 추가하지 않는다.** `routes/pop.tsx`에만 붙인다.
   * 개발 중 브라우저로 POP 화면을 여는 길은 `pnpm --filter @omf-mes/web dev:pop`이다.
   */
  { path: '*', element: <Navigate to="/" replace /> },
]);
