/**
 * P-06-02 재고 조회.
 *
 * 용어집을 따른다 — 재고 `tồn kho` · 창고 `kho` · 위치 `vị trí` · 품목 `mặt hàng` · 보유 `tồn` · 가용 `khả dụng` ·
 * 보류 `tạm giữ` · 품질 상태 `trạng thái chất lượng`.
 */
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
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    onHand: 'Tồn',
    available: 'Khả dụng',
    blocked: 'Tạm giữ',
    uom: 'Đơn vị',
  },

  locationTable: {
    label: 'Vị trí',
    locationCode: 'Mã vị trí',
    locationName: 'Tên vị trí',
  },

  detail: {
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    lotNo: 'Số LOT',
    location: 'Vị trí',
    onHand: 'Tồn',
    available: 'Khả dụng',
    quality: 'Trạng thái chất lượng',
    noLot: '(Không theo LOT)',
    select: (lotNo: string): string => `Chọn ${lotNo}`,
    selectAll: 'Chọn tất cả',
  },

  bar: {
    label: 'Thao tác tra cứu tồn kho',
    selected: 'Đã chọn',
    target: (count: number): string => `${String(count)} nhãn LOT`,
  },

  summary: {
    onHand: 'Tồn',
    available: 'Khả dụng',
    blocked: 'Tạm giữ',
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
