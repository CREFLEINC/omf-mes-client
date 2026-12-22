export const popStockInquiry = {
  title: 'Tra cứu tồn kho',

  warehouse: {
    label: 'Kho',
    placeholder: 'Chọn kho',
    loadFailed: 'Không tải được danh sách kho.',
  },

  scan: {
    label: 'Quét mã mặt hàng, số LOT, mã vị trí',
    manualLabel: 'mã mặt hàng, số LOT, mã vị trí',
    notFound: (value: string): string => `Không có mặt hàng, LOT hay vị trí nào khớp với ${value}.`,
    failed: 'Không tìm được. Hãy kiểm tra kết nối rồi quét lại.',
    needsWarehouse: 'Hãy chọn kho trước để tìm mã vị trí.',
  },

  filter: {
    item: (code: string): string => `Mặt hàng ${code}`,
    lot: (lotNo: string): string => `LOT ${lotNo}`,
    location: (code: string): string => `Vị trí ${code}`,
    clear: 'Xóa điều kiện',
  },

  views: {
    label: 'Cách xem',
    item: 'Theo mặt hàng',
    location: 'Theo vị trí',
  },

  includeZero: 'Gồm tồn 0',

  itemTable: {
    label: 'Tồn kho theo mặt hàng',
    item: 'Mặt hàng',
    onHand: 'Tồn',
    available: 'Khả dụng',
    blocked: 'Tạm giữ',
    inTransit: 'Đang chuyển',
  },

  locationTable: {
    label: 'Vị trí',
    locationCode: 'Mã vị trí',
    locationName: 'Tên vị trí',
  },

  detail: {
    label: 'Tồn kho theo LOT',
    item: 'Mặt hàng',
    lotNo: 'Số LOT',
    location: 'Vị trí',
    onHand: 'Tồn',
    quality: 'Trạng thái',
    noLot: '(Không theo LOT)',
    select: (lotNo: string): string => `Chọn ${lotNo}`,
    selectAll: 'Chọn tất cả',
  },

  bar: {
    label: 'Thao tác tra cứu tồn kho',
    target: (count: number): string => `${String(count)} nhãn LOT`,
    worker: 'Hãy xác nhận mã nhân viên.',
    awaiting: 'Hãy chọn LOT cần in lại nhãn.',
    picked: (itemName: string, others: number, count: number): string =>
      `${itemName}${others === 0 ? '' : ` và ${String(others)} mặt hàng khác`}: đã chọn ${String(count)} nhãn`,
    clear: 'Bỏ chọn',
    reprint: (count: number): string => `In lại ${String(count)} nhãn`,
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
    items: 'Không có mặt hàng nào còn tồn.',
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
