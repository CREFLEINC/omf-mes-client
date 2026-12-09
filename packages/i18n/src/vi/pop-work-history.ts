/** P-02-17 Lịch sử công việc — bản tiếng Việt của `ko/pop-work-history`. */
export const popWorkHistory = {
  title: 'Lịch sử công việc',

  period: {
    label: 'Thời gian',
    today: 'Hôm nay',
    week: '7 ngày qua',
    custom: 'Chọn thời gian',
    dialogTitle: 'Chọn thời gian',
    from: 'Từ ngày',
    to: 'Đến ngày',
    part: { year: 'năm', month: 'tháng', day: 'ngày' },
    apply: 'Tra cứu',
    range: (from: string, to: string): string => `${from} ~ ${to}`,
    invalidOrder: 'Ngày kết thúc sớm hơn ngày bắt đầu.',
    tooLong: (days: number): string => `Chỉ tra cứu được tối đa ${String(days)} ngày.`,
  },

  search: {
    label: 'Số lệnh sản xuất, số LOT',
    lotNotFound: (value: string): string => `Không có lệnh sản xuất khớp với ${value}.`,
    failed: 'Không tìm được. Hãy kiểm tra kết nối và thử lại.',
  },

  list: {
    label: 'Lệnh sản xuất',
    item: 'Mã hàng',
    equipment: 'Thiết bị',
    closedAt: 'Chốt',
    startedAt: 'KH bắt đầu',
    goodQty: 'SL đạt',
    empty: 'Không có lệnh sản xuất nào.',
    emptySearch: 'Không có kết quả tìm kiếm.',
    emptySearchHint: 'Hãy mở rộng thời gian rồi tìm lại.',
    loadFailed: 'Không tải được lệnh sản xuất.',
    retry: 'Thử lại',
  },

  status: {
    closed: 'Đã chốt',
    completed: 'Hoàn thành',
    inProgress: 'Đang làm',
    suspended: 'Tạm dừng',
  },

  detail: {
    awaiting: 'Hãy chọn lệnh sản xuất',
    itemCode: 'Mã hàng',
    workOrder: 'Lệnh sản xuất',
    process: 'Công đoạn',
    equipment: 'Thiết bị',
    orderQty: 'SL kế hoạch',
    goodQty: 'SL đạt',
    defectQty: 'SL lỗi',
    closed: 'Chốt',
    loadFailed: 'Không tải được nội dung.',
  },

  tabs: {
    label: 'Lịch sử',
    lots: 'Nhãn LOT',
    results: 'Sản lượng',
    inputs: 'Nạp vật tư',
    events: 'Nhật ký',
    tools: 'Dùng khuôn',
    returns: 'Trả lại',
  },

  lots: {
    label: 'Danh sách LOT',
    selectAll: 'Chọn tất cả',
    select: (lotNo: string): string => `Chọn ${lotNo}`,
    selected: 'Đã chọn',
    no: 'No.',
    lotNo: 'LOT No.',
    plannedQty: 'Chuẩn',
    goodQty: 'Đạt',
    defectQty: 'Lỗi',
    issueCount: 'Số lần in',
    issueCountValue: (count: number): string => `${String(count)} lần`,
    lastIssuedAt: 'Lần in cuối',
    state: 'Trạng thái',
    stateDone: 'Đã chốt',
    stateCurrent: 'Đang làm',
    stateWaiting: 'Chờ',
    stateVoided: 'Hủy số',
    empty: 'Không có LOT sản xuất.',
  },

  results: {
    label: 'Danh sách sản lượng',
    no: 'No.',
    occurredAt: 'Thời điểm nhập',
    lotNo: 'LOT No.',
    goodQty: 'Đạt',
    defectQty: 'Lỗi',
    defects: 'Loại lỗi',
    worker: 'Công nhân',
    kind: 'Phân loại',
    corrected: 'Đã sửa',
    correction: 'Bản sửa',
    empty: 'Chưa có sản lượng.',
  },

  inputs: {
    label: 'Danh sách nạp vật tư',
    no: 'No.',
    occurredAt: 'Thời điểm nạp',
    itemCode: 'Mã hàng',
    itemName: 'Tên hàng',
    lotNo: 'LOT No.',
    qty: 'Số lượng',
    worker: 'Công nhân',
    cancelled: 'Đã hủy',
    empty: 'Chưa nạp vật tư.',
  },

  tools: {
    label: 'Danh sách dùng khuôn',
    no: 'No.',
    occurredAt: 'Thời điểm nhập',
    moldCode: 'Mã khuôn',
    shotCount: 'Số lần dập',
    worker: 'Công nhân',
    empty: 'Không có kết quả dùng khuôn.',
  },

  returns: {
    label: 'Danh sách trả lại',
    no: 'No.',
    createdAt: 'Thời điểm trả',
    itemCode: 'Mã hàng',
    itemName: 'Tên hàng',
    lotNo: 'LOT No.',
    qty: 'Số lượng',
    worker: 'Công nhân',
    empty: 'Không có vật tư trả lại.',
  },

  events: {
    label: 'Nhật ký công việc',
    no: 'No.',
    at: 'Thời điểm',
    kind: 'Phân loại',
    note: 'Nội dung',
    worker: 'Công nhân',
    /** 기록 종류 이름 — 서버가 주는 종류 코드 그대로. */
    types: {
      START: 'Bắt đầu',
      STOP: 'Tạm dừng',
      RESUME: 'Tiếp tục',
      END: 'Kết thúc',
      FORCE_END: 'Buộc kết thúc',
      CONTROL_OVERRIDE: 'Bỏ qua kiểm soát',
      CLOSE: 'Chốt lệnh',
    },
    closedNote: (good: string, defect: string): string => `Đạt ${good} Lỗi ${defect}`,
    empty: 'Chưa có nhật ký.',
  },

  bar: {
    label: 'Thao tác lịch sử công việc',
    reprint: 'In lại nhãn',
    running: (done: number, total: number): string =>
      `Đang in nhãn. (${String(done)} / ${String(total)})`,
  },

  reasons: {
    title: 'In lại nhãn',
    label: 'Lý do in lại',
    need: 'Hãy chọn lý do',
    target: 'Đối tượng',
    targetValue: (count: number): string => `${String(count)} nhãn LOT sản xuất`,
    printer: 'Máy in',
  },

  result: {
    printed: (count: number): string => `Đã in ${String(count)} nhãn.`,
    printFailed: (reason: string): string => `Không in được nhãn. ${reason}`,
    issueFailed: (reason: string): string => `Không phát hành được nhãn. ${reason}`,
    forbidden: 'Thiết bị này không được phát hành nhãn.',
    partial: (printed: number, rest: number): string =>
      `Đã in ${String(printed)} nhãn, ${String(rest)} nhãn chưa in được.`,
  },

  none: '-',
} as const;
