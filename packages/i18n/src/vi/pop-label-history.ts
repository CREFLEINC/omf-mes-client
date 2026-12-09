/** P-06-04 Lịch sử phát hành nhãn — bản tiếng Việt của `ko/pop-label-history`. */
export const popLabelHistory = {
  title: 'Lịch sử phát hành nhãn',

  filter: {
    label: 'Điều kiện tra cứu',
    period: 'Thời gian',
    type: 'Nhãn',
    outcome: 'Kết quả',
    all: 'Tất cả',
    failedOnly: 'Lỗi',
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
    target: 'Đối tượng',
    itemCode: 'Mã hàng',
    itemName: 'Tên hàng',
    issueSeq: 'Lần phát hành',
    issueSeqValue: (seq: number): string => `Lần ${String(seq)}`,
    reason: 'Lý do in lại',
    worker: 'Công nhân',
    outcome: 'Kết quả',
  },

  bar: {
    label: 'Thao tác lịch sử phát hành nhãn',
    selected: 'Đã chọn',
    target: (count: number): string => `${String(count)} nhãn`,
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
