/** P-04-09 Lịch sử xuất hàng — bản tiếng Việt của `ko/pop-shipment-history`. */
export const popShipmentHistory = {
  title: 'Lịch sử xuất hàng',

  search: 'Số phiếu xuất, số lệnh xuất, khách hàng',

  list: {
    label: 'Danh sách xuất hàng',
    shippedAt: 'Xuất',
    request: 'Lệnh xuất',
    empty: 'Không có phiếu xuất hàng nào.',
    emptySearch: 'Không có kết quả tìm kiếm.',
    emptySearchHint: 'Hãy mở rộng thời gian rồi tìm lại.',
    loadFailed: 'Không tải được danh sách xuất hàng.',
    retry: 'Thử lại',
  },

  status: {
    UNCONFIRMED: 'Chưa xác nhận',
    CONFIRMED: 'Đã xác nhận',
    CANCELLED: 'Đã hủy',
  },

  detail: {
    awaiting: 'Hãy chọn phiếu xuất hàng',
    shipmentNo: 'Số phiếu xuất',
    requestNo: 'Lệnh xuất hàng',
    salesOrderNo: 'S/O',
    shipTo: 'Nơi giao',
    shippedAt: 'Thời điểm xuất',
    loadFailed: 'Không tải được.',
  },

  lots: {
    label: 'LOT xuất hàng',
    no: 'No.',
    itemCode: 'Mã hàng',
    itemName: 'Tên hàng',
    lotNo: 'LOT No.',
    qty: 'Số lượng',
    inspection: 'Kiểm tra',
    passed: 'Đạt',
    empty: 'Không có LOT xuất hàng.',
    total: (lots: number): string => `${String(lots)} LOT`,
  },

  none: '-',
} as const;
