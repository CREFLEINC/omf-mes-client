export const popLabelHistory = {
  title: 'Lịch sử phát hành nhãn',

  filter: {
    label: 'Điều kiện tra cứu',
    period: 'Thời gian',
    type: 'Nhãn',
    all: 'Tất cả',
    failedOnly: 'Chỉ nhãn in lỗi',
    search: 'Số LOT, mã vị trí',
  },

  types: {
    MATERIAL_LOT_LABEL: 'LOT vật tư',
    PRODUCTION_LOT_LABEL: 'LOT sản xuất',
    LOCATION_LABEL: 'Vị trí',
  },

  table: {
    select: (target: string): string => `Chọn ${target}`,
    selectAll: 'Chọn tất cả',
    label: 'Danh sách phát hành nhãn',
    issuedAt: 'Thời điểm phát hành',
    type: 'Nhãn',
    target: 'Mặt hàng hoặc vị trí',
    lotNo: 'Số LOT',
    issueSeq: 'Số lần in',
    issueSeqValue: (seq: number): string => `Lần ${String(seq)}`,
    worker: 'Công nhân',
    outcome: 'Kết quả',
  },

  pc: {
    period: 'Ngày phát hành',
    name: 'Tên mặt hàng hoặc vị trí',
    code: 'Số LOT hoặc mã vị trí',
    reason: 'Lý do in lại',
    terminal: 'Thiết bị',
    printer: 'Máy in',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')} bản ghi`,
    failed: (count: number): string => `Lỗi ${count.toLocaleString('ko-KR')}`,
    picked: (count: number): string => `Đã chọn ${count.toLocaleString('ko-KR')} nhãn`,
  },

  bar: {
    label: 'Thao tác lịch sử phát hành nhãn',
    target: (count: number): string => `${String(count)} nhãn`,
    worker: 'Hãy xác nhận mã nhân viên.',
    awaiting: 'Hãy chọn bản ghi cần in lại nhãn.',
    picked: (name: string, count: number): string =>
      `Đã chọn ${name}${count === 1 ? '' : ` và ${String(count - 1)} nhãn khác`}`,
    clear: 'Bỏ chọn',
    reprint: (count: number): string => `In lại ${String(count)} nhãn`,
  },

  outcome: {
    SUCCEEDED: 'Thành công',
    FAILED: 'Lỗi',
    PENDING: 'Chờ',
  },

  empty: {
    title: 'Không có bản ghi phát hành nào.',
    searchTitle: 'Không có kết quả tìm kiếm.',
    loadFailed: 'Không tải được bản ghi phát hành.',
    retry: 'Thử lại',
  },

  none: '-',
} as const;
