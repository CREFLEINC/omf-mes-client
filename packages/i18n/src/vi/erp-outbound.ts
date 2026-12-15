import type { ko } from '../ko';
import type { Translated } from './translated';

export const erpOutbound: Translated<typeof ko.erpOutbound> = {
  itemNames: {
    PRODUCTION_RESULT: 'Kết quả sản xuất',
    GOODS_RECEIPT: 'Nhập kho (G/R)',
    SHIPMENT_PGI: 'Xuất hàng (PGI)',
    RETURN: 'Trả hàng',
    OTHER_ISSUE: 'Tiêu hao vật tư · xuất kho khác',
    STOCK_TRANSFER: 'Chuyển kho',
  },
  itemNotes: {
    GOODS_RECEIPT: 'Gửi một lần khi chốt cuối LOT nhận hàng.',
    OTHER_ISSUE:
      'Tiêu hao vật tư W/O gửi một lần khi chốt cuối W/O; bù khi chốt, hủy bỏ và giảm điều chỉnh tồn kho gửi theo từng giao dịch khi ghi sổ.',
    STOCK_TRANSFER:
      'Gửi theo từng giao dịch khi chuyển sang kho khác; lượng vật tư W/O trả về kho khác với kho đã xuất gửi khi chốt cuối W/O. Không gửi kho bán thành phẩm.',
  },
  title: 'Gửi ERP',
  panes: {
    items: 'Hạng mục gửi',
    list: 'Danh sách gửi ERP',
    pending: 'Chờ gửi',
    failed: 'Gửi lỗi',
    listStatus: 'Loại danh sách gửi',
    detail: 'Chi tiết hạng mục gửi',
  },
  filters: {
    label: 'Điều kiện tra cứu',
    search: 'Tìm hạng mục gửi',
    searchPlaceholder: 'Nhập tên hạng mục gửi',
    state: 'Chọn trạng thái gửi',
    all: 'Tất cả',
    sendOff: 'Tắt gửi',
  },
  splitter: 'Kéo để điều chỉnh độ rộng hạng mục gửi·chờ gửi',
  listCollapse: 'Thu gọn hạng mục gửi',
  listExpand: 'Mở hạng mục gửi',
  table: {
    item: 'Hạng mục gửi',
    send: 'Bật gửi',
    pending: 'Chờ gửi',
    failed: 'Gửi lỗi',
    messageKey: 'Số chứng từ',
    createdAt: 'Thời điểm tạo',
    availableAt: 'Thời điểm gửi dự kiến',
    retryCount: 'Số lần thử lại',
    lastErrorMessage: 'Nội dung lỗi',
    sendTiming: 'Thời điểm gửi',
    lockReason: 'Giới hạn dừng gửi',
  },
  counts: (count: number): string => `${count.toLocaleString()} mục`,
  times: (count: number): string => `${String(count)} lần`,
  send: {
    on: 'ON',
    off: 'OFF',
    required: 'Bắt buộc',
  },
  pickRow: (name: string): string => `Chọn ${name}`,
  lockedNote: 'Đây là mục gửi bắt buộc nên không thể dừng.',
  empty: {
    pickItem: 'Hãy chọn hạng mục gửi.',
    pickItemDescription: 'Có thể xem các bản tin chờ gửi của hạng mục đã chọn.',
    noMatch: 'Không có hạng mục gửi phù hợp điều kiện',
    noInterface: 'Hạng mục này chưa gửi sang ERP',
    noPending: 'Không có bản tin chờ gửi',
    noFailed: 'Không có bản tin gửi lỗi',
    beyondLast: 'Trang này không có bản tin chờ gửi',
    beyondLastFailed: 'Trang này không có bản tin gửi lỗi',
  },
  created: {
    label: 'Ngày đăng ký',
    week: '1 tuần gần nhất',
    month: '1 tháng gần nhất',
    from: 'Từ ngày',
    to: 'Đến ngày',
    reasons: {
      searchNeedsPeriod:
        'Tra cứu chỉ dùng được sau khi điền đủ kỳ. Hãy chọn ngày bắt đầu và ngày kết thúc.',
      periodReversed: 'Kết thúc kỳ không được sớm hơn bắt đầu kỳ.',
    },
  },
  chips: {
    sendOn: 'Gửi: bật',
    sendOff: 'Gửi: tắt',
    label: 'Tình trạng gửi ERP',
    pending: (count: number): string => `Chờ gửi ${String(count)}`,
    failed: (count: number): string => `Gửi lỗi ${String(count)}`,
  },
  loading: {
    items: 'Đang tải hạng mục gửi',
    pending: 'Đang tải danh sách chờ gửi',
    failed: 'Đang tải danh sách gửi lỗi',
  },
  values: {
    empty: '—',
  },
};
