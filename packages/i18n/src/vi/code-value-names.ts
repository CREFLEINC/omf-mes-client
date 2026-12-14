import type { ko } from '../ko';
import type { Translated } from './translated';

export const codeValueNames: Translated<typeof ko.codeValueNames> = {
  WORK_ORDER_STATUS: {
    PLANNED: 'Đã lập kế hoạch',
    CONFIRMED: 'Đã xác nhận',
    RELEASED: 'Đã phát hành',
    HOLD: 'Tạm giữ',
    IN_PROGRESS: 'Đang thực hiện',
    SUSPENDED: 'Tạm dừng',
    COMPLETED: 'Hoàn tất',
    CLOSED: 'Đã đóng',
    CANCELLED: 'Đã hủy',
  },
  LOT_STATUS: {
    NORMAL: 'Bình thường',
    INSPECTION_PENDING: 'Chờ kiểm tra',
    DEFECTIVE: 'Lỗi',
    SCRAPPED: 'Hủy',
  },
  LOT_LIFECYCLE_STATUS: {
    WAITING: 'Chờ',
    ACTIVE: 'Đang dùng',
    VOIDED: 'Đã hủy số',
  },
  INVENTORY_STATUS: {
    AVAILABLE: 'Khả dụng',
    IN_TRANSIT: 'Đang vận chuyển',
    ON_HOLD: 'Tạm giữ',
    BLOCKED: 'Bị chặn',
  },
  INVENTORY_COUNT_STATUS: {
    PLANNED: 'Kế hoạch',
    IN_PROGRESS: 'Đang thực hiện',
    COMPLETED: 'Hoàn tất',
  },
  LOGISTICS_DOCUMENT_STATUS: {
    WAITING: 'Chờ',
    REGISTERED: 'Đã đăng ký',
    POSTED: 'Đã ghi sổ',
    CANCEL_REQUESTED: 'Yêu cầu hủy',
    CANCELLED: 'Đã hủy',
  },
  INSPECTION_RESULT_OVERALL_JUDGMENT: {
    ACCEPTED: 'Đạt',
    REJECTED: 'Không đạt',
    HELD: 'Tạm giữ',
  },
  INSPECTION_MEASUREMENT_JUDGMENT: {
    ACCEPTED: 'Đạt',
    REJECTED: 'Không đạt',
  },
  INSPECTION_REQUEST_STATUS: {
    REQUESTED: 'Chờ',
    IN_PROGRESS: 'Đang thực hiện',
    COMPLETED: 'Hoàn tất',
    SKIPPED: 'Bỏ qua',
    CANCELLED: 'Đã hủy',
  },
  INSPECTION_RESULT_STATUS: {
    DRAFT: 'Đang soạn',
    CONFIRMED: 'Đã xác nhận',
  },
  MASTER_VERSION_STATUS: {
    DRAFT: 'Đang soạn',
    CONFIRMED: 'Đã xác nhận',
    OBSOLETE: 'Ngừng dùng',
  },
  NONCONFORMANCE_STATUS: {
    NOT_REQUESTED: 'Chưa yêu cầu',
    PENDING_DECISION: 'Chờ đánh giá',
    DECIDED: 'Đã đánh giá xong',
    CANCELLED: 'Đã hủy',
  },
  PRODUCTION_ORDER_STATUS: {
    RECEIVED: 'Đã nhận',
    UPDATED: 'Đã sửa',
    CANCELLED: 'Đã hủy',
  },
  PRODUCTION_PLAN_STATUS: {
    DRAFT: 'Đang soạn',
    CONFIRMED: 'Đã xác nhận',
  },
  SALES_ORDER_STATUS: {
    RECEIVED: 'Đã nhận',
    CANCELLED: 'Đã hủy',
  },
  SHIPMENT_STATUS: {
    UNCONFIRMED: 'Chưa xác nhận',
    CONFIRMED: 'Đã xác nhận',
    CANCELLED: 'Đã hủy',
  },
  PUTAWAY_TASK_STATUS: {
    PENDING: 'Chờ cất hàng',
    COMPLETED: 'Đã cất hàng',
    COMPLETED_TEMPORARY: 'Đã cất hàng tạm',
    CANCELLED: 'Hủy cất hàng do trả toàn bộ',
  },
  TERMINAL_STATUS: {
    RUNNING: 'Đang chạy',
    MAINTENANCE: 'Đang bảo trì',
    STOPPED: 'Dừng',
    DISPOSED: 'Hủy',
  },
};
