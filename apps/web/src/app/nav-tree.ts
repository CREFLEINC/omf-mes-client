import { activeLocale } from '@omf-mes/i18n';

import { localizedLabel, type LocalizedLabel } from '../patterns/localized-label';

export interface NavTab extends LocalizedLabel {
  readonly to: string;
  readonly alsoFor?: readonly string[];
}

export interface NavEntry extends LocalizedLabel {
  readonly to: string;
  readonly icon: string;
  readonly tabs?: readonly NavTab[];
  readonly inlineTabs?: true;
  readonly ownCrumb?: true;
  readonly screenTabs?: true;
  readonly screenTabLinks?: readonly NavTab[];
  readonly alsoFor?: readonly string[];
  readonly sidebarLabelVi?: string;
}

export const navSidebarLabel = (entry: NavEntry): string =>
  activeLocale() === 'vi' && entry.sidebarLabelVi !== undefined
    ? entry.sidebarLabelVi
    : localizedLabel(entry);

export interface NavGroup extends LocalizedLabel {
  readonly icon: string;
  readonly items: readonly NavEntry[];
}

export const NAV_LEAD: NavEntry = {
  to: '/dashboard',
  icon: 'dashboard',
  label: '통합 대시보드',
  labelVi: 'Bảng điều khiển',
};

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: '구매 / 자재 관리',
    labelVi: 'Mua / vật tư',
    icon: 'inventory_2',
    items: [
      {
        to: '/logistics/inbound-schedule',
        icon: 'local_shipping',
        label: '입고 관리',
        labelVi: 'Quản lý nhập kho',
        tabs: [
          {
            to: '/logistics/inbound-schedule',
            label: '입고 관리',
            labelVi: 'Quản lý nhập kho',
            alsoFor: ['/logistics/over-receipt-split'],
          },
          {
            to: '/logistics/inbound-work-record',
            label: '입고 마감',
            labelVi: 'Chốt nhập kho',
          },
          {
            to: '/logistics/inbound-excess',
            label: '초과분 발주 연결',
            labelVi: 'Liên kết phần vượt với P/O',
          },
          {
            to: '/logistics/material-lot-issue',
            label: '자재 관리 LOT 발행',
            labelVi: 'Phát hành LOT quản lý vật tư',
          },
        ],
      },
      {
        to: '/logistics/stock-status',
        icon: 'inventory',
        label: '자재 재고 관리',
        labelVi: 'Quản lý tồn kho vật tư',
        sidebarLabelVi: 'Tồn kho vật tư',
        tabs: [
          {
            to: '/logistics/stock-status',
            label: '재고 조회',
            labelVi: 'Tra cứu tồn kho',
          },
          {
            to: '/logistics/stock-direct-registration',
            label: '재고 직접 등록',
            labelVi: 'Đăng ký tồn kho trực tiếp',
          },
        ],
      },
      {
        to: '/production/material-issue-requests',
        icon: 'outbox',
        label: '출고 관리',
        labelVi: 'Quản lý xuất kho',
        tabs: [
          {
            to: '/production/material-issue-requests',
            label: '생산 창고 출고',
            labelVi: 'Xuất kho sản xuất',
          },
          {
            to: '/production/warehouse-replenishment',
            label: '자재 창고 출고',
            labelVi: 'Xuất kho vật tư',
          },
          {
            to: '/production/material-readiness',
            label: '자재 준비 현황',
            labelVi: 'Tình trạng chuẩn bị vật tư',
          },
          {
            to: '/production/warehouse-movements',
            label: '창고 간 수불 확인',
            labelVi: 'Đối chiếu xuất nhập giữa các kho',
          },
          {
            to: '/logistics/supplier-return',
            label: '공급사 반품',
            labelVi: 'Trả hàng nhà cung cấp',
          },
          {
            to: '/logistics/disposal-issue',
            label: '폐기 및 기타출고',
            labelVi: 'Xuất hủy và xuất khác',
          },
          {
            to: '/production/warehouse-replenishment-settings',
            label: '자동 보충 설정',
            labelVi: 'Cài đặt bổ sung tự động',
          },
        ],
      },
      {
        to: '/logistics/document-progress',
        icon: 'manage_search',
        label: '물류 전표 조회·취소',
        labelVi: 'Tra cứu · hủy chứng từ logistics',
        sidebarLabelVi: 'Chứng từ logistics',
      },
    ],
  },
  {
    label: '품질 관리',
    labelVi: 'Chất lượng',
    icon: 'verified',
    items: [
      {
        to: '/logistics/iqc-inspection',
        icon: 'troubleshoot',
        label: '검사 조회·판정',
        labelVi: 'Tra cứu · đánh giá kiểm tra',
        sidebarLabelVi: 'Kiểm tra',
        tabs: [
          {
            to: '/logistics/iqc-inspection',
            label: 'IQC (수입검사)',
            labelVi: 'IQC (kiểm tra đầu vào)',
          },
          {
            to: '/quality/pqc-inspections',
            label: 'PQC (공정검사)',
            labelVi: 'PQC (kiểm tra công đoạn)',
          },
          {
            to: '/shipment/oqc-inspection',
            label: 'OQC (출하검사)',
            labelVi: 'OQC (kiểm tra xuất hàng)',
          },
        ],
      },
      {
        to: '/master-data/inspection-standard',
        icon: 'rule_settings',
        label: '검사 기준 관리',
        labelVi: 'Quản lý tiêu chuẩn kiểm tra',
        sidebarLabelVi: 'Tiêu chuẩn kiểm tra',
      },
      {
        to: '/master-data/xrf-materials',
        icon: 'science',
        label: 'XRF 재질별 한도',
        labelVi: 'Giới hạn XRF theo vật liệu',
        sidebarLabelVi: 'Giới hạn XRF',
      },
      {
        to: '/master-data/defect-cause-code',
        icon: 'report',
        label: '품질 코드 관리',
        labelVi: 'Quản lý mã chất lượng',
        sidebarLabelVi: 'Mã chất lượng',
        tabs: [
          { to: '/master-data/defect-cause-code', label: '불량코드', labelVi: 'Mã lỗi' },
          {
            to: '/master-data/defect-process-mapping',
            label: '불량코드 공정 연결',
            labelVi: 'Liên kết mã lỗi - công đoạn',
          },
        ],
      },
      {
        to: '/quality/inspection-results',
        icon: 'analytics',
        label: '검사 실적·결과',
        labelVi: 'Tra cứu kết quả kiểm tra',
        sidebarLabelVi: 'Kết quả kiểm tra',
        tabs: [
          {
            to: '/quality/inspection-results',
            label: '검사 결과',
            labelVi: 'Kết quả kiểm tra',
          },
          {
            to: '/quality/defect-analysis',
            label: '불량 분석',
            labelVi: 'Phân tích lỗi',
          },
          {
            to: '/quality/inspection-sheets',
            label: '제품 검사표',
            labelVi: 'Phiếu kiểm tra sản phẩm',
          },
        ],
      },
      {
        to: '/quality/lot-status',
        icon: 'history',
        label: 'LOT 상태',
        labelVi: 'Trạng thái LOT',
        tabs: [
          { to: '/quality/lot-status', label: 'LOT 현황', labelVi: 'Tình hình LOT' },
          {
            to: '/quality/suspicious-material-hold',
            label: '의심자재 보류',
            labelVi: 'Tạm giữ vật tư nghi ngờ',
          },
        ],
      },
    ],
  },
  {
    label: '생산 관리',
    labelVi: 'Sản xuất',
    icon: 'factory',
    items: [
      {
        to: '/production/production-orders',
        ownCrumb: true,
        icon: 'account_tree',
        label: '작업계획',
        labelVi: 'Kế hoạch sản xuất',
      },
      {
        to: '/production/work-order-progress',
        ownCrumb: true,
        icon: 'monitoring',
        label: 'W/O 진행현황 조회',
        labelVi: 'Tra cứu tiến độ W/O',
      },
      {
        to: '/production/material-trace',
        ownCrumb: true,
        icon: 'timeline',
        label: '자재 기준 생산 추적',
        labelVi: 'Truy vết sản xuất theo vật tư',
        sidebarLabelVi: 'Truy vết theo vật tư',
      },
      {
        to: '/production/product-trace',
        ownCrumb: true,
        icon: 'manage_search',
        label: '제품 기준 역추적',
        labelVi: 'Truy vết ngược theo sản phẩm',
        sidebarLabelVi: 'Truy ngược theo SP',
      },
      {
        to: '/production/work-order-close',
        ownCrumb: true,
        icon: 'archive',
        label: 'W/O 마감',
        labelVi: 'Đóng W/O',
      },
    ],
  },
  {
    label: '영업 / 출하 관리',
    labelVi: 'Xuất hàng',
    icon: 'local_shipping',
    items: [
      {
        to: '/shipment/shipment-request-create',
        icon: 'assignment',
        label: '출하작업지시 생성',
        labelVi: 'Tạo lệnh xuất hàng',
      },
      {
        to: '/shipment/shipment-schedule',
        icon: 'event_note',
        label: '출하 예정 목록',
        labelVi: 'Danh sách kế hoạch xuất hàng',
        sidebarLabelVi: 'Kế hoạch xuất hàng',
        alsoFor: ['/shipment/shipment-confirm'],
      },
      {
        to: '/shipment/product-stock-status',
        icon: 'inventory',
        label: '제품 재고 관리',
        labelVi: 'Quản lý tồn kho thành phẩm',
        sidebarLabelVi: 'Tồn kho thành phẩm',
        tabs: [
          {
            to: '/shipment/product-stock-status',
            label: '제품 재고 관리',
            labelVi: 'Quản lý tồn kho thành phẩm',
            alsoFor: ['/shipment/stock-reinstatements'],
          },
          {
            to: '/shipment/product-stock-direct-registration',
            label: '재고 직접 등록',
            labelVi: 'Đăng ký tồn kho trực tiếp',
          },
        ],
      },
      {
        to: '/shipment/return-receipts',
        icon: 'keyboard_return',
        label: '반품·클레임',
        labelVi: 'Hàng trả · khiếu nại',
        tabs: [
          {
            to: '/shipment/return-receipts',
            label: '반품·클레임 입고 등록',
            labelVi: 'Đăng ký nhập kho hàng trả · khiếu nại',
          },
          {
            to: '/shipment/disposition-requests',
            label: '재작업/폐기 판정 의뢰',
            labelVi: 'Yêu cầu quyết định làm lại / hủy',
          },
        ],
      },
    ],
  },
  {
    label: '업무함',
    labelVi: 'Công việc',
    icon: 'inbox',
    items: [
      { to: '/approval/inbox', icon: 'inbox', label: '결재함', labelVi: 'Hộp phê duyệt' },
      {
        to: '/notification/center',
        icon: 'notifications',
        label: '알림센터',
        labelVi: 'Trung tâm thông báo',
        sidebarLabelVi: 'Hộp thông báo',
      },
      {
        to: '/notification/notices',
        icon: 'campaign',
        label: '공지·전달',
        labelVi: 'Thông cáo · truyền đạt',
        sidebarLabelVi: 'Thông cáo',
      },
    ],
  },
  {
    label: '기준정보 관리',
    labelVi: 'Dữ liệu gốc',
    icon: 'database',
    items: [
      {
        to: '/master-data/item-extended-attrs',
        icon: 'category',
        label: '품목·BOM 정보',
        labelVi: 'Thông tin mặt hàng · BOM',
        sidebarLabelVi: 'Mặt hàng · BOM',
        tabs: [
          { to: '/master-data/item-extended-attrs', label: '품목', labelVi: 'Mặt hàng' },
          { to: '/master-data/item-boms', label: 'BOM', labelVi: 'BOM' },
        ],
      },
      {
        to: '/master-data/routing',
        icon: 'account_tree',
        label: '라우팅 관리',
        labelVi: 'Quản lý lộ trình công đoạn',
        sidebarLabelVi: 'Lộ trình công đoạn',
        tabs: [
          { to: '/master-data/routing', label: '라우팅', labelVi: 'Lộ trình công đoạn' },
          { to: '/master-data/processes', label: '공정 관리', labelVi: 'Quản lý công đoạn' },
        ],
      },
      {
        to: '/equipment/master',
        screenTabs: true,
        icon: 'precision_manufacturing',
        label: '생산라인 관리',
        labelVi: 'Quản lý dây chuyền sản xuất',
        sidebarLabelVi: 'Dây chuyền sản xuất',
        screenTabLinks: [
          { to: '/equipment/master', label: '생산라인', labelVi: 'Dây chuyền' },
          { to: '/equipment/master?view=equipment', label: '설비', labelVi: 'Thiết bị' },
          {
            to: '/equipment/master?view=inspection-items',
            label: '점검 항목',
            labelVi: 'Hạng mục kiểm tra định kỳ',
          },
        ],
      },
      {
        to: '/equipment/tool-master',
        icon: 'handyman',
        label: '툴·금형',
        labelVi: 'Công cụ · khuôn',
        tabs: [
          {
            to: '/equipment/tool-master',
            label: '툴/금형/지그 마스터',
            labelVi: 'Dữ liệu gốc công cụ / khuôn / đồ gá',
          },
          {
            to: '/equipment/shot-conversion',
            label: '타발수 환산 파라미터 설정',
            labelVi: 'Thiết lập tham số quy đổi số nhát dập',
          },
        ],
      },
      {
        to: '/equipment/gauge-master',
        icon: 'straighten',
        label: '계측기 마스터',
        labelVi: 'Dữ liệu gốc thiết bị đo',
        sidebarLabelVi: 'Thiết bị đo',
      },
      {
        to: '/master-data/warehouse-location',
        icon: 'warehouse',
        label: '창고·위치',
        labelVi: 'Kho · vị trí',
        tabs: [
          {
            to: '/master-data/warehouse-location',
            label: '창고·Location',
            labelVi: 'Kho · Vị trí',
          },
          {
            to: '/master-data/warehouse-layout',
            label: '창고 배치도',
            labelVi: 'Sơ đồ bố trí kho',
          },
        ],
      },
      {
        to: '/equipment/work-calendar',
        icon: 'calendar_month',
        label: '작업 캘린더 설정',
        labelVi: 'Thiết lập lịch làm việc',
        sidebarLabelVi: 'Lịch làm việc',
      },
      {
        to: '/master-data/shifts',
        icon: 'schedule',
        label: '교대 관리',
        labelVi: 'Quản lý ca làm việc',
      },
    ],
  },
  {
    label: '시스템 관리',
    labelVi: 'Hệ thống',
    icon: 'settings',
    items: [
      {
        to: '/master-data/integration-sync',
        icon: 'sync_alt',
        label: 'ERP 연동 현황·이력',
        labelVi: 'Tình trạng · lịch sử liên kết ERP',
        sidebarLabelVi: 'Liên kết ERP',
        tabs: [
          {
            to: '/master-data/integration-sync',
            label: '연동 현황·이력',
            labelVi: 'Tình trạng · lịch sử liên kết',
          },
          { to: '/master-data/erp-inbound', label: 'ERP 수신', labelVi: 'Nhận ERP' },
          { to: '/master-data/erp-outbound', label: 'ERP 송신', labelVi: 'Gửi ERP' },
          { to: '/system/erp-data/common-codes', label: '공통코드', labelVi: 'Mã chung' },
          { to: '/system/erp-data/employees', label: '사원', labelVi: 'Nhân viên' },
          { to: '/system/erp-data/items', label: '품목', labelVi: 'Mặt hàng' },
          { to: '/system/erp-data/partners', label: '거래처', labelVi: 'Đối tác' },
          { to: '/system/erp-data/boms', label: 'BOM', labelVi: 'BOM' },
          { to: '/system/erp-data/purchase-orders', label: '구매발주', labelVi: 'Đơn mua hàng' },
          { to: '/system/erp-data/sales-orders', label: '수주', labelVi: 'Đơn bán hàng' },
          { to: '/system/erp-data/production-orders', label: 'ERP W/O', labelVi: 'ERP W/O' },
        ],
      },
      {
        to: '/system/users-roles',
        screenTabs: true,
        icon: 'manage_accounts',
        label: '사용자 역할 권한 관리',
        labelVi: 'Quản lý người dùng · vai trò · quyền',
        sidebarLabelVi: 'Người dùng · quyền',
        screenTabLinks: [
          { to: '/system/users-roles', label: '사용자 관리', labelVi: 'Người dùng' },
          {
            to: '/system/users-roles?tab=roles',
            label: '역할·권한 관리',
            labelVi: 'Vai trò · quyền',
          },
        ],
      },
      {
        to: '/system/approval-route',
        icon: 'approval',
        label: '결재선 정의',
        labelVi: 'Định nghĩa luồng phê duyệt',
        sidebarLabelVi: 'Luồng phê duyệt',
      },
      {
        to: '/notification/recipient-settings',
        icon: 'notifications_active',
        label: '알림 수신자 설정',
        labelVi: 'Thiết lập người nhận thông báo',
        sidebarLabelVi: 'Nơi nhận thông báo',
      },
      {
        to: '/notification/handover-settings',
        icon: 'assignment_ind',
        label: '인계작업 알림 설정',
        labelVi: 'Thiết lập thông báo công việc bàn giao',
        sidebarLabelVi: 'Thông báo bàn giao',
      },
      {
        to: '/notification/zalo-connection',
        icon: 'link',
        label: '알림 연결 설정',
        labelVi: 'Thiết lập kết nối thông báo',
        sidebarLabelVi: 'Kết nối thông báo',
      },
      {
        to: '/notification/dispatch-history',
        icon: 'history',
        label: '알림 발송 이력',
        labelVi: 'Lịch sử gửi thông báo',
        sidebarLabelVi: 'Lịch sử thông báo',
      },
      {
        to: '/master-data/common-code',
        screenTabs: true,
        icon: 'list_alt',
        label: '공통코드·조직·작업자',
        labelVi: 'Mã chung · tổ chức · nhân viên',
        sidebarLabelVi: 'Mã · tổ chức · NV',
        screenTabLinks: [
          { to: '/master-data/common-code', label: '공통코드', labelVi: 'Mã chung' },
          {
            to: '/master-data/common-code?tab=org',
            label: '조직(부서)',
            labelVi: 'Tổ chức (phòng ban)',
          },
          { to: '/master-data/common-code?tab=worker', label: '작업자', labelVi: 'Công nhân' },
          {
            to: '/master-data/common-code?tab=partner',
            label: '거래처 역할',
            labelVi: 'Vai trò đối tác',
          },
        ],
      },
      {
        to: '/system/plant-working-days',
        icon: 'event_available',
        label: '공장 근무일 설정',
        labelVi: 'Thiết lập ngày làm việc nhà máy',
        sidebarLabelVi: 'Ngày làm việc xưởng',
      },
      {
        to: '/system/auto-close-setting',
        icon: 'event_repeat',
        label: '자동 마감 설정',
        labelVi: 'Thiết lập tự động chốt',
      },
      {
        to: '/system/terminal-process-map',
        icon: 'tablet_android',
        label: '단말 관리',
        labelVi: 'Quản lý thiết bị đầu cuối',
        sidebarLabelVi: 'Thiết bị đầu cuối',
      },
    ],
  },
];

export const navEntryPaths = (entry: NavEntry): readonly string[] =>
  entry.tabs === undefined ? [entry.to] : entry.tabs.map((tab) => tab.to);

export const NAV_ENTRIES: readonly NavEntry[] = [
  NAV_LEAD,
  ...NAV_GROUPS.flatMap((group) =>
    group.items.flatMap((item) =>
      item.tabs === undefined ? [item] : item.tabs.map((tab) => ({ ...tab, icon: item.icon })),
    ),
  ),
];

const MENU_PATH_SEPARATOR = ' › ';

export const navMenuPath = (path: string): string | null => {
  for (const group of NAV_GROUPS) {
    const item = group.items.find((entry) => navEntryPaths(entry).includes(path));
    if (item !== undefined) {
      return [localizedLabel(group), localizedLabel(item)].join(MENU_PATH_SEPARATOR);
    }
  }
  return null;
};
