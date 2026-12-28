export const popInspectionHistory = {
  title: 'Lịch sử kiểm tra',

  search: 'Số lệnh xuất, số yêu cầu, LOT No.',

  list: {
    label: 'Danh sách kiểm tra',
    inspectedAt: 'Kiểm tra',
    lots: 'LOT',
    lotCount: (count: number): string => `${String(count)}`,
    empty: 'Không có kết quả kiểm tra nào.',
    emptySearch: 'Không có kết quả tìm kiếm.',
    emptySearchHint: 'Hãy mở rộng thời gian rồi tìm lại.',
    loadFailed: 'Không tải được danh sách kiểm tra.',
    retry: 'Thử lại',
  },

  judgment: {
    ACCEPTED: 'Đạt',
    REJECTED: 'Không đạt',
    HELD: 'Tạm giữ',
    notInspected: 'Chưa kiểm tra',
    inProgress: 'Đang kiểm tra',
  },

  detail: {
    awaiting: 'Hãy chọn một lần kiểm tra',
    shipmentRequestNo: 'Lệnh xuất hàng',
    requestNo: 'Số yêu cầu',
    itemCode: 'Mã hàng',
    qty: 'Số lượng kiểm tra',
    inspectedAt: 'Thời điểm kiểm tra',
    loadFailed: 'Không tải được.',
  },

  lots: {
    label: 'Đánh giá LOT',
    no: 'No.',
    lotNo: 'LOT No.',
    qty: 'Số lượng',
    judgment: 'Đánh giá',
    inspectedAt: 'Thời điểm kiểm tra',
    inspector: 'Người kiểm tra',
    defects: 'Loại lỗi',
    empty: 'Không có LOT đã đánh giá.',
  },

  pc: {
    lots: 'SL LOT',
    period: 'Ngày kiểm tra',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')} yêu cầu`,
    awaiting: 'Chọn một lần kiểm tra để xem đánh giá từng LOT.',
  },

  none: '-',
} as const;
