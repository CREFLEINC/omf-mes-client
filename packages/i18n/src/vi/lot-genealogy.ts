export const lotGenealogy = {
  inputs: {
    heading: 'Vật tư đã đưa vào',
    loading: 'Đang tải vật tư đã đưa vào.',
    loadFailed: 'Không tải được vật tư đã đưa vào.',
    none: 'Không có vật tư đưa vào nào gắn với LOT sản xuất này.',
    columns: {
      itemCode: 'Mã vật tư',
      itemName: 'Tên vật tư',
      lot: 'LOT vật tư',
      fourM: 'Thay đổi 4M',
    },
  },
  usage: {
    heading: 'Lịch sử đưa vào sản xuất',
    /** 투입 이력 줄을 눌러 여는 생산 LOT 상세 팝업 제목(사용자 2026-11-02). */
    dialogTitle: 'Lịch sử chi tiết LOT',
    /** 팝업 안 — 그 생산 LOT 의 작업지시 진행현황으로 간다(사용자 2026-11-02). */
    workOrderHistory: 'Tra cứu lịch sử lệnh sản xuất',
    loading: 'Đang tải lịch sử đưa vào sản xuất.',
    loadFailed: 'Không tải được lịch sử đưa vào sản xuất.',
    none: 'Không có lịch sử đưa vào sản xuất',
    lotsCaption: 'LOT sản xuất đã dùng',
    serialsCaption: 'Số serial đã dùng',
    lotColumns: { lotNo: 'LOT sản xuất', workOrderNo: 'Lệnh sản xuất', sourceLots: 'LOT đầu vào' },
    serialColumns: {
      serialNo: 'Số serial',
      lotNo: 'LOT sản xuất',
      producedAt: 'Thời điểm sản xuất',
    },
    serialRange: (from: number, to: number, total: number): string =>
      `${from}–${to} / ${total} số serial`,
    prev: 'Số serial trước',
    next: 'Số serial sau',
  },
  empty: '—',
};
