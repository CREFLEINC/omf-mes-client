export interface WebScreen {
  path: string;
  code: string;
  name: string;
}

export const WEB_SCREENS: readonly WebScreen[] = [
  { path: '/dashboard', code: 'W-CO-05', name: '통합 대시보드(경영·생산)' },

  { path: '/master-data/warehouse-location', code: 'W-06-07', name: '창고·Location 마스터' },
  { path: '/master-data/warehouse-layout', code: 'W-CO-08', name: '창고 적재 위치 배치도' },
  { path: '/master-data/shifts', code: 'W-06-26', name: '교대 관리' },
  { path: '/master-data/routing', code: 'W-06-01', name: 'Routing(공정) 등록·관리' },
  { path: '/master-data/inspection-standard', code: 'W-06-02', name: '검사기준 등록(IQC/PQC/OQC)' },
  { path: '/master-data/xrf-materials', code: 'W-06-27', name: 'XRF 재질별 한도' },
  {
    path: '/master-data/defect-cause-code',
    code: 'W-06-03',
    name: '불량·원인코드 2계층 마스터',
  },
  {
    path: '/master-data/common-code',
    code: 'W-06-06',
    name: '공통코드·조직·작업자 마스터(다국어)',
  },
  { path: '/master-data/integration-sync', code: 'W-06-10', name: '연계 동기화 현황·실패 재처리' },
  {
    path: '/master-data/erp-outbound',
    code: 'W-06-12',
    name: 'MES→ERP 송신 I/F 정의(송신 항목 · 송신 예정)',
  },
  {
    path: '/master-data/item-extended-attrs',
    code: 'W-06-05',
    name: '수신본 확장속성 편집(품목·BOM)',
  },
  { path: '/master-data/master-change', code: 'W-06-11', name: '마스터 변경관리(신규 Rev 발행)' },
  { path: '/system/erp-data/employees', code: 'W-06-16', name: '사원정보 조회(ERP)' },
  { path: '/system/erp-data/items', code: 'W-06-17', name: '품목정보 조회(ERP)' },
  { path: '/system/erp-data/boms', code: 'W-06-18', name: 'BOM 조회(ERP)' },
  { path: '/system/erp-data/partners', code: 'W-06-19', name: '거래처 조회(ERP)' },
  { path: '/system/erp-data/common-codes', code: 'W-06-20', name: '공통코드 조회(ERP)' },
  { path: '/system/erp-data/purchase-orders', code: 'W-06-21', name: '구매발주 조회(ERP)' },
  { path: '/system/erp-data/sales-orders', code: 'W-06-22', name: '수주정보 조회(ERP)' },
  { path: '/system/erp-data/production-orders', code: 'W-06-23', name: 'ERP W/O 조회(ERP)' },

  { path: '/logistics/inbound-schedule', code: 'W-01-09', name: '입하 예정 조회' },
  { path: '/logistics/material-lot-issue', code: 'W-01-14', name: '자재 관리 LOT 발행' },
  { path: '/logistics/inbound-work-record', code: 'W-01-16', name: '입고 마감' },
  { path: '/logistics/over-receipt-split', code: 'W-01-03', name: '입하 등록' },
  { path: '/logistics/iqc-inspection', code: 'W-01-01', name: 'IQC 수입검사·판정' },
  {
    path: '/logistics/goods-receipt',
    code: 'W-01-10',
    name: '정상품 입하 처리(입고 확정·Release·G/R 송신)',
  },
  {
    path: '/logistics/stock-status',
    code: 'W-01-07',
    name: '재고 현황·상태 조회(위치별 분포 포함)',
  },
  { path: '/logistics/stock-direct-registration', code: 'W-01-17', name: '재고 직접 등록' },
  { path: '/logistics/supplier-return', code: 'W-01-05', name: '공급사 반품 처리' },
  { path: '/logistics/disposal-issue', code: 'W-01-06', name: '폐기 요청·기타출고' },
  { path: '/logistics/document-progress', code: 'W-01-13', name: '물류 문서 진행현황·취소' },

  {
    path: '/shipment/shipment-request-create',
    code: 'W-04-01',
    name: '출하작업지시 생성',
  },
  { path: '/shipment/shipment-schedule', code: 'W-04-02', name: '출하 예정 목록' },
  { path: '/shipment/oqc-inspection', code: 'W-04-03', name: 'OQC 출하검사 판정' },
  { path: '/shipment/shipment-processing', code: 'W-04-04', name: '출하 처리(상차·실물 출고)' },
  { path: '/shipment/expedited-shipment', code: 'W-04-05', name: '긴급 직행 출하 처리' },
  { path: '/shipment/shipment-confirm', code: 'W-04-12', name: '출하 취소(송신 전)' },
  { path: '/shipment/return-receipts', code: 'W-04-06', name: '반품·클레임 입고 등록' },
  { path: '/shipment/disposition-requests', code: 'W-04-07', name: '재작업/폐기 판정 의뢰' },
  { path: '/shipment/stock-reinstatements', code: 'W-04-11', name: '재고 재등록' },

  { path: '/production/production-orders', code: 'W-02-01', name: '작업지시 목록' },
  { path: '/production/po-change-review', code: 'W-02-06', name: 'ERP W/O 변경 관리자 확인' },
  { path: '/production/production-plans', code: 'W-02-02', name: 'W/O 전개와 편성' },
  {
    path: '/production/work-order-assignments',
    code: 'W-02-03',
    name: '4M 자원배정',
  },
  {
    path: '/production/work-order-release',
    code: 'W-02-04',
    name: 'W/O 확정과 배포',
  },
  { path: '/production/work-order-close', code: 'W-02-05', name: 'W/O 마감' },
  { path: '/production/emergency-work-orders', code: 'W-02-07', name: '긴급 W/O 발행' },
  {
    path: '/production/material-issue-requests',
    code: 'W-02-10',
    name: '추가 자재 출고 요청(수동)',
  },
  { path: '/production/material-issue-status', code: 'W-02-11', name: '출고 요청 현황' },
  { path: '/production/warehouse-replenishment', code: 'W-02-12', name: '생산 창고 보충' },
  {
    path: '/production/work-order-progress',
    code: 'W-02-08',
    name: 'W/O 진행현황 조회(생산 실적 집계 포함)',
  },
  { path: '/production/material-trace', code: 'W-02-13', name: '자재 기준 생산 추적' },
  { path: '/production/product-trace', code: 'W-02-14', name: '제품 기준 역추적' },

  {
    path: '/quality/lot-status',
    code: 'W-03-01',
    name: 'Lot Status 현황·변경이력 조회',
  },
  { path: '/quality/lot-status-transition', code: 'W-03-02', name: 'Lot Status 판정·전이 처리' },
  { path: '/quality/suspicious-material-hold', code: 'W-03-03', name: '의심자재 보류' },
  {
    path: '/quality/inspection-results',
    code: 'W-03-05',
    name: '검사실적·검사결과 조회(불량률·불량코드 분포 집계 포함)',
  },
  { path: '/quality/pqc-inspections', code: 'W-03-11', name: 'PQC 검사 등록·조회' },
  { path: '/master-data/inspection-sheet-template', code: 'W-06-24', name: '검사표 기준' },
  { path: '/quality/inspection-sheets', code: 'W-03-13', name: '제품 검사표 조회' },

  { path: '/equipment/master', code: 'W-05-12', name: '생산라인 관리' },
  { path: '/equipment/tool-master', code: 'W-05-13', name: '툴/금형/지그 마스터' },
  { path: '/equipment/work-calendar', code: 'W-05-09', name: '작업 캘린더(WorkCalendar) 설정' },
  { path: '/equipment/collection-channels', code: 'W-05-07', name: '수집채널 매핑 관리' },
  { path: '/equipment/shot-conversion', code: 'W-05-01', name: '타발수 환산 파라미터 설정' },
  { path: '/equipment/gauge-master', code: 'W-05-11', name: '계측기 마스터 관리' },
  { path: '/equipment/gauge-calibration', code: 'W-05-10', name: '계측기 검교정 이력 등록' },
  { path: '/equipment/failures', code: 'W-05-04', name: '설비 고장 상세·처리' },
  { path: '/equipment/maintenance-orders', code: 'W-05-05', name: '보전 지시 발행' },
  { path: '/equipment/maintenance-results', code: 'W-05-06', name: '보전 실적·예비품 출고 등록' },
  { path: '/equipment/tool-pm-order', code: 'W-05-02', name: '툴보전오더 생성(PM 도래 조회)' },
  { path: '/equipment/tool-pm-result', code: 'W-05-03', name: '툴 PM 실적 등록' },
  { path: '/equipment/downtime-summary', code: 'W-05-08', name: '비가동 집계·조회' },

  { path: '/approval/inbox', code: 'W-CO-09', name: '결재함(승인 요청 목록)' },

  { path: '/notification/center', code: 'W-CO-03', name: '알림센터' },
  { path: '/notification/recipient-settings', code: 'W-CO-11', name: '알림 수신자 설정' },
  { path: '/notification/handover-settings', code: 'W-CO-14', name: '인계작업 알림 설정' },
  { path: '/notification/zalo-connection', code: 'W-CO-12', name: '알림 연결 설정' },
  { path: '/notification/dispatch-history', code: 'W-CO-13', name: '알림 발송 이력' },
  { path: '/notification/notices', code: 'W-CO-04', name: '공지·전달 게시/조회' },

  { path: '/system/users-roles', code: 'W-CO-02', name: '사용자 역할 권한 관리' },
  { path: '/system/approval-route', code: 'W-06-15', name: '결재선 정의' },
  { path: '/system/plant-working-days', code: 'W-CO-15', name: '공장 근무일 설정' },
  { path: '/system/auto-close-setting', code: 'W-CO-16', name: '자동 마감 설정' },
  { path: '/system/terminal-process-map', code: 'W-CO-06', name: '단말기-공정 매핑 설정(EX-10)' },
  { path: '/system/password-change', code: 'W-CO-10', name: '비밀번호 변경' },
];

export const WEB_SCREEN_MERGED: readonly { path: string; alsoPath: string }[] = [
  { path: '/production/material-issue-requests', alsoPath: '/production/material-issue-status' },
];

export interface WebScreenTab {
  path: string;
  ownerPath: string;
}

export const WEB_SCREEN_TABS: readonly WebScreenTab[] = [
  { path: '/master-data/erp-inbound', ownerPath: '/master-data/integration-sync' },
  { path: '/logistics/inbound-excess', ownerPath: '/logistics/inbound-schedule' },
  { path: '/master-data/item-boms', ownerPath: '/master-data/item-extended-attrs' },
  { path: '/master-data/defect-process-mapping', ownerPath: '/master-data/defect-cause-code' },
  { path: '/master-data/processes', ownerPath: '/master-data/routing' },
  { path: '/logistics/material-disposal', ownerPath: '/logistics/stock-status' },
  { path: '/shipment/product-disposal-request', ownerPath: '/logistics/stock-status' },
  { path: '/shipment/product-stock-status', ownerPath: '/logistics/stock-status' },
  {
    path: '/shipment/product-stock-direct-registration',
    ownerPath: '/logistics/stock-direct-registration',
  },
  {
    path: '/production/material-readiness',
    ownerPath: '/production/warehouse-replenishment',
  },
  {
    path: '/production/warehouse-movements',
    ownerPath: '/production/warehouse-replenishment',
  },
  {
    path: '/production/warehouse-replenishment-settings',
    ownerPath: '/production/warehouse-replenishment',
  },
  { path: '/quality/defect-analysis', ownerPath: '/quality/inspection-results' },
];
