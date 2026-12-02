import type { ko } from '../ko';
import type { Translated } from './translated';

/** M-01-14 lịch sử cất hàng. Chỉ hiện bản ghi đã lên máy chủ; dòng chỉ để xem. */
export const putawayHistory: Translated<typeof ko.putawayHistory> = {
  title: 'Lịch sử cất hàng',
  tabsLabel: 'Tiêu chí xem',
  tabs: {
    mine: 'Của tôi',
    terminal: 'Thiết bị này',
  },
  weekdays: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
  dateLabel: (date: string, weekday: string, today: boolean) =>
    `${String(Number(date.slice(8, 10)))}/${String(Number(date.slice(5, 7)))} (${weekday})${today ? ' hôm nay' : ''}`,
  prevDay: 'Ngày trước',
  nextDay: 'Ngày sau',
  count: (count: number) => `Cất hàng ${String(count)} bản ghi`,
  listLabel: 'Danh sách lịch sử cất hàng',
  /** 위치 칸 — 서버가 만든 자리는 코드 대신 역할 이름. */
  systemPlace: { PUTAWAY_STAGING: 'Chờ xếp kệ', WAREHOUSE_WHOLE: 'Toàn kho' },
  columns: { no: 'No', time: 'Giờ', item: 'Mặt hàng', location: 'Vị trí', qty: 'Số lượng' },
  open: (itemCode: string, locationCode: string) =>
    `Xem bản ghi cất hàng ${itemCode} ${locationCode}`,
  sheet: {
    title: 'Bản ghi cất hàng',
    itemCode: 'Mã vật tư',
    itemName: 'Tên vật tư',
    lot: 'LOT vật tư',
    location: 'Vị trí',
    qty: 'Số lượng',
    mode: 'Cách cất',
    status: 'Trạng thái',
    documentNo: 'Số chứng từ',
    time: 'Giờ',
    worker: 'Công nhân',
  },
  loading: 'Đang tải lịch sử cất hàng',
  loadFailed: 'Không tải được lịch sử cất hàng. Hãy kiểm tra kết nối.',
  more: (loaded: number, total: number) => `Xem thêm (${String(loaded)} / ${String(total)})`,
  empty: {
    title: 'Không có bản ghi cất hàng trong ngày này',
  },
  queued: {
    title: (count: number) => `${String(count)} bản ghi chờ gửi sẽ hiện ở đây sau khi gửi xong`,
    action: 'Xem bản ghi chờ gửi',
  },
  offline: {
    title: 'Mất kết nối',
    loadedAt: (time: string) => `Danh sách tải lúc ${time}. Sẽ tải lại khi có kết nối.`,
    none: 'Sẽ tải khi có kết nối.',
  },
  mode: {
    DESIGNATED: 'Vị trí chỉ định',
    UNDESIGNATED: 'Vị trí không chỉ định',
    TEMPORARY: 'Cất tạm',
    TASK: (source: string) => `Theo lệnh (${source})`,
    TASK_TEMPORARY: (source: string) => `Theo lệnh, hoàn tất tạm (${source})`,
  },
  source: {
    PURCHASE: 'Mua hàng',
    PRODUCT: 'Thành phẩm',
    REPLENISHMENT: 'Bổ sung',
    MATERIAL_RETURN: 'Trả vật tư',
  },
  defective: 'Lỗi',
  cancelled: 'Đã hủy nhập kho',
  cancelRequested: 'Đang yêu cầu hủy',
  back: (screen: string) => `Về ${screen}`,
};
