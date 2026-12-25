export const popLocationLabel = {
  title: 'Phát hành nhãn vị trí kho',

  warehouse: {
    label: 'Kho',
    placeholder: 'Hãy chọn kho',
    loadFailed: 'Không tải được danh sách kho. Hãy kiểm tra kết nối rồi thử lại.',
    none: 'Không có kho nào dùng được. Hãy đăng ký kho trước.',
    retry: 'Thử lại',
  },

  zone: {
    heading: 'Khu',
    all: 'Tất cả khu',
    none: 'Vị trí không có kệ',
    unit: 'khu',
    name: (name: string) => `Khu ${name}`,
    count: (count: number) => `${String(count)} vị trí`,
    total: (count: number) => `${String(count)} vị trí`,
    picked: (count: number) => `Đã chọn ${String(count)}`,
  },

  rack: {
    none: 'Vị trí không có kệ',
    unit: 'nhóm',
    name: (name: string) => `Kệ ${name}`,
    level: (level: string) => (/^\d+$/u.test(level) ? `Tầng ${level}` : level),
    selectAll: (count: number) => `Chọn cả ${String(count)} vị trí`,
    toggleOf: (name: string, isOn: boolean, count: number) =>
      isOn ? `Bỏ chọn ${name}` : `Chọn cả ${String(count)} vị trí của ${name}`,
  },

  location: {
    heading: 'Vị trí',
    awaitingWarehouse: 'Hãy chọn kho ở bên trái.',
    empty: 'Kho này chưa có vị trí nào.',
    usage: {
      label: 'Trạng thái sử dụng',
      active: 'Sử dụng',
      inactive: 'Không sử dụng',
      all: 'Tất cả',
    },
    emptyActive: 'Kho này không có vị trí đang sử dụng.',
    emptyInactive: 'Kho này không có vị trí ngừng sử dụng.',
    search: 'Tên hoặc mã vị trí',
    emptySearch: 'Không có kết quả tìm kiếm.',
    loadFailed: 'Không tải được danh sách vị trí. Hãy kiểm tra kết nối rồi thử lại.',
    retry: 'Thử lại',
    neverPrinted: 'Chưa in',
    printCount: (count: number) => `Đã in ${String(count)} lần`,
    justPrinted: 'Vừa in',
    justFailed: 'In lỗi',
    inactive: 'Không sử dụng',
    choose: (locationCode: string) => `Chọn ${locationCode}`,
    selectAll: (count: number) => `Chọn tất cả (${String(count)})`,
    clearAll: (count: number) => `Bỏ chọn tất cả (${String(count)})`,
    clearSelection: 'Bỏ chọn',
    tooMany: (max: number) =>
      `Mỗi lần chỉ phát hành được ${String(max)} vị trí. Hãy chia thành nhiều lần.`,
  },

  printer: {
    label: 'Máy in',
  },

  issue: {
    action: 'Phát hành nhãn',
    awaiting: 'Hãy chọn vị trí cần phát hành nhãn.',
    picked: (count: number) => `Đã chọn ${String(count)} vị trí`,
    actionCount: (count: number) => `Phát hành ${String(count)} nhãn`,
    summaryFailed:
      'Không kiểm tra được lịch sử phát hành nên không thể phát hành. Hãy kiểm tra kết nối rồi thử lại.',
    retrySummary: 'Kiểm tra lại lịch sử',
  },

  reissue: {
    title: 'In lại',
    notice: (count: number) =>
      `${String(count)} vị trí đã chọn đã được phát hành nhãn. Vui lòng chọn lý do in lại.`,
    reason: 'Lý do in lại',
    reasonLoadFailed: 'Không tải được lý do in lại.',
    confirm: 'In lại',
    cancel: 'Hủy',
  },

  print: {
    pending: 'Đang gửi nhãn tới máy in',
    noBridge: 'Máy này chưa kết nối máy in nên không in được nhãn. Bản ghi phát hành vẫn lưu.',
    printed: (count: number) => `Đã phát hành ${String(count)} nhãn. Hãy dán vào vị trí.`,
    summary: (printed: number, failed: number) =>
      `In thành công ${String(printed)} · thất bại ${String(failed)}`,
    reportFailed: (count: number) =>
      `Chưa báo được ${String(count)} kết quả in lên máy chủ. Nhãn vẫn đã in ra.`,
    failedAt: (locationCode: string, reason: string) => `${locationCode}: ${reason}`,
  },

  pc: {
    usage: 'Sử dụng',
    output: 'In nhãn',
    outputs: { all: 'Tất cả', unprinted: 'Chưa in', printed: 'Đã in' },
    rows: (count: number): string => `${count.toLocaleString('ko-KR')} vị trí`,
    picked: (count: number): string => `Đã chọn ${count.toLocaleString('ko-KR')} vị trí`,
    pickAll: 'Chọn tất cả',
    pickUnprinted: 'Chỉ chọn chưa in',
    name: 'Tên vị trí',
    code: 'Mã vị trí',
    zone: 'Khu vực',
    rack: 'Kệ',
    level: 'Tầng',
    count: 'Số lần in',
    lastIssuedAt: 'In gần nhất',
    outcome: 'Kết quả in',
    outcomes: { SUCCEEDED: 'Thành công', FAILED: 'Lỗi', PENDING: 'Đang chờ' },
    active: 'Sử dụng',
    unprinted: 'Chưa in',
    awaitingWarehouse: 'Hãy chọn kho.',
  },
} as const;
