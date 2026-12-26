export const popStockInquiry = {
  title: 'Tra cứu tồn kho',

  warehouse: {
    label: 'Kho',
    placeholder: 'Chọn kho',
  },

  scan: {
    label: 'Quét mã mặt hàng, số LOT, vị trí',
    manualLabel: 'mã hoặc tên mặt hàng, số LOT, vị trí',
    needsWarehouse: 'Hãy chọn kho trước để tìm vị trí.',
    notFound: (value: string): string => `Không có mặt hàng, LOT hay vị trí nào khớp với ${value}.`,
    failed: 'Không tìm được. Hãy kiểm tra kết nối rồi quét lại.',
  },

  finished: {
    label: 'Thành phẩm',
    placeholder: 'Mã hoặc tên thành phẩm',
    clear: 'Bỏ chọn thành phẩm',
    loading: 'Đang tải',
    empty: 'Không có kết quả.',
    failed: 'Không tải được danh sách thành phẩm.',
    productionQty: 'Số lượng sản xuất',
  },

  search: {
    label: 'Tìm kiếm',
    placeholder: 'Mã, tên mặt hàng, số LOT, vị trí',
    submit: 'Tra cứu',
    reset: 'Đặt lại',
  },

  lotStatus: {
    label: 'Trạng thái LOT',
    all: 'Tất cả',
  },

  filter: {
    text: (value: string): string => `Tìm ${value}`,
    item: (code: string): string => `Mặt hàng ${code}`,
    lot: (lotNo: string): string => `LOT ${lotNo}`,
    location: (code: string): string => `Vị trí ${code}`,
    clear: 'Xóa điều kiện',
  },

  views: {
    label: 'Cách xem',
    item: 'Theo mặt hàng',
    location: 'Theo vị trí',
    movement: 'Xuất nhập giữa các kho',
  },

  movement: {
    basis: 'Cách xem',
    period: 'Thời gian',
    reason: 'Lý do lệch',
    approval: 'Phê duyệt',
    pending: 'Chờ phê duyệt',
    awaitingWarehouse: 'Hãy chọn kho vật tư hoặc kho sản xuất.',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')} dòng`,
    loadFailed: 'Không tải được dữ liệu xuất nhập giữa các kho.',
    item: {
      label: 'Mặt hàng',
      placeholder: 'Mã hoặc tên mặt hàng',
      clear: 'Bỏ chọn mặt hàng',
      loading: 'Đang tải',
      empty: 'Không có kết quả.',
      failed: 'Không tải được danh sách mặt hàng.',
    },
  },

  includeZero: 'Gồm tồn 0',
  blockedOnly: 'Chỉ xem tạm giữ',

  columns: {
    no: 'No.',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    uom: 'ĐVT',
    lastTransactionAt: 'Nhập xuất gần nhất',
    available: 'Khả dụng',
    unpickedRequest: 'Yêu cầu xuất',
  },

  counts: {
    items: (count: number): string => `${count.toLocaleString('ko-KR')} mặt hàng`,
    locations: (count: number): string => `${count.toLocaleString('ko-KR')} vị trí`,
    lots: (count: number): string => `${count.toLocaleString('ko-KR')} LOT`,
    picked: (count: number): string => `Đã chọn ${count.toLocaleString('ko-KR')}`,
  },

  materialTable: 'Tồn kho vật tư của thành phẩm',

  itemTable: {
    item: 'Mặt hàng',
    label: 'Tồn kho theo mặt hàng',
    onHand: 'Tồn',
    available: 'Khả dụng',
    blocked: 'Tạm giữ',
    inTransit: 'Đang chuyển',
  },

  locationTable: {
    locationName: 'Tên vị trí',
    label: 'Vị trí',
    stockTitle: 'Tồn kho theo vị trí',
    stock: 'Tồn kho',
    stocks: { all: 'Tất cả', stocked: 'Có tồn', empty: 'Không có tồn' },
  },

  detail: {
    item: 'Mặt hàng',
    location: 'Vị trí',
    label: 'Tồn kho theo LOT',
    lotNo: 'Số LOT',
    lotCreatedAt: 'Ngày đăng ký LOT',
    onHand: 'Tồn',
    quality: 'Trạng thái',
    noLot: '(Không theo LOT)',
    select: (lotNo: string): string => `Chọn ${lotNo}`,
    selectAll: 'Chọn tất cả',
  },

  lotHistory: {
    title: 'Lịch sử xuất nhập LOT',
    at: 'Thời điểm',
    type: 'Loại',
    qty: 'Số lượng',
    transactionNo: 'Số giao dịch',
    empty: 'Không có lịch sử xuất nhập.',
    loadFailed: 'Không tải được lịch sử xuất nhập.',
  },

  bar: {
    label: 'Thao tác tra cứu tồn kho',
    awaiting: 'Hãy chọn LOT cần in lại nhãn.',
    picked: (itemName: string, others: number, count: number): string =>
      `${itemName}${others === 0 ? '' : ` và ${String(others)} mặt hàng khác`}: đã chọn ${String(count)} nhãn`,
    reprint: (count: number): string => `In lại ${String(count)} nhãn`,
    target: (count: number): string => `${String(count)} nhãn LOT`,
    worker: 'Hãy xác nhận mã nhân viên.',
    clear: 'Bỏ chọn',
  },

  summary: {
    onHand: 'Tồn',
    available: 'Khả dụng',
    blocked: 'Tạm giữ',
    inTransit: 'Đang chuyển',
    items: (count: number): string => `${String(count)} mặt hàng`,
    lots: (count: number): string => `${String(count)} LOT`,
  },

  empty: {
    awaitingWarehouse: 'Hãy chọn kho.',
    materials: 'Không có vật tư nào cho thành phẩm này.',
    noBom: 'Thành phẩm này chưa có BOM mặc định.',
    items: 'Không có mặt hàng nào còn tồn.',
    blocked: 'Không có tồn kho tạm giữ.',
    locations: 'Không có vị trí.',
    awaitingItem: 'Chọn mặt hàng để xem LOT và vị trí.',
    awaitingLocation: 'Chọn vị trí để xem tồn kho tại đó.',
    itemDetail: 'Kho này không còn tồn của mặt hàng này.',
    locationDetail: 'Vị trí này không có tồn kho.',
  },

  loadFailed: 'Không tải được tồn kho.',
  retry: 'Thử lại',
  none: '—',
};
