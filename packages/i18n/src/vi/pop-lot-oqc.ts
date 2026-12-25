export const popLotOqc = {
  title: 'Đánh giá LOT',

  scan: {
    label: 'Nhãn LOT',
    hint: 'Hãy quét nhãn LOT',
    notFound: 'LOT không thuộc nhà máy này. Hãy kiểm tra lại nhãn.',
    loadFailed: 'Không tải được LOT.',
    openedRequest: (no: string): string =>
      `LOT đã được lấy để xuất hàng nên đã mở yêu cầu OQC xuất hàng ${no}`,
  },

  lot: {
    section: 'LOT đã quét',
    empty: 'Quét nhãn LOT thì LOT cần kiểm tra sẽ hiện ở đây',
    lotNo: 'LOT',
    stock: 'Tồn kho',
    stockLine: (warehouse: string, qty: string, uom: string): string =>
      `${warehouse} ${qty} ${uom}`,
    noStock: 'Không có',
    receivable: 'Chưa nhập kho',
    qtyLine: (qty: string, uom: string): string => `${qty} ${uom}`,
    lastInspected: 'Kiểm tra gần nhất',
    lastJudgment: (round: number, judgment: string): string => `Lần ${String(round)} ${judgment}`,
  },

  blocked: {
    NOT_PRODUCTION_LOT: {
      title: 'Không phải LOT thành phẩm',
      detail: 'Không đánh giá LOT vật tư và LOT bán thành phẩm công đoạn.',
    },
    LOT_ALREADY_PICKED: {
      title: 'LOT đã được lấy để xuất hàng',
      detail: 'Đánh giá trong yêu cầu OQC của lệnh xuất hàng.',
    },
    LOT_DEFECTIVE: {
      title: 'LOT đang xử lý lỗi',
      detail: 'LOT Không đạt có thể kiểm tra lại sau khi đến kho sửa lại.',
    },
    REWORK_NOT_DONE: {
      title: 'LOT chưa làm lại xong',
      detail: 'Có thể đánh giá sau khi đăng ký đủ kết quả làm lại theo số lượng xử lý.',
    },
    LOT_ON_HOLD: {
      title: 'LOT đang bị giữ',
      detail: 'Có thể đánh giá sau khi gỡ giữ.',
    },
    PQC_PENDING: {
      title: 'LOT chưa có đánh giá PQC',
      detail: 'Có thể kiểm tra sau khi đánh giá PQC.',
    },
    NO_STOCK: {
      title: 'Kho thành phẩm không có tồn và không có số lượng chưa nhập kho',
      detail: 'Nếu đang chuyển kho thì kiểm tra sau khi nhận.',
    },
    PLAN_NOT_FOUND: {
      title: 'Mặt hàng này không có tiêu chuẩn OQC',
      detail: 'Hãy báo cho quản lý.',
    },
    other: {
      title: 'Không thể đánh giá LOT này',
      detail: 'Hãy báo cho quản lý.',
    },
  },

  entry: {
    section: 'Hạng mục kiểm tra',
    empty: 'Hãy quét LOT khác',
    judgment: 'Đánh giá',
    xrfNotRecorded: (count: number): string =>
      `${String(count)} hạng mục XRF không nhập được trên POP nên không được ghi nhận. Nếu cần lưu giá trị XRF, hãy đánh giá tại OQC trên web quản lý.`,
    reason: 'Lý do kiểm tra lại',
    reasonHelp: (judgment: string): string => `Cần vì đánh giá trước là ${judgment}`,
    reasonPlaceholder: 'Chọn lý do',
    reasonLoadFailed: 'Không tải được lý do kiểm tra lại.',
    defects: 'Lý do không đạt',
    defectsOptional: 'Tùy chọn',
    defectCode: 'Mã lỗi',
    defectQty: 'Số lượng',
    defectAdd: 'Thêm lý do',
    defectRemove: 'Bỏ lý do',
    defectsLoadFailed: 'Không tải được mã lỗi.',
  },

  bar: {
    worker: 'Chưa xác nhận mã nhân viên. Hãy nhập mã nhân viên trước.',
    offline: 'Mất kết nối nên không thể đánh giá. Hãy quét lại khi có kết nối.',
    scan: 'Hãy quét nhãn LOT',
    loading: 'Đang tải LOT',
    blocked: 'Không thể đánh giá LOT này ở đây',
    measurement: 'Hãy kiểm tra giá trị hạng mục kiểm tra',
    judgment: 'Hãy chọn đánh giá',
    reason: 'Hãy chọn lý do kiểm tra lại',
    defects: 'Lý do không đạt cần nhập cả mã lỗi và số lượng',
    ready: 'Có thể lưu đánh giá',
    readyWithMissing: (count: number): string =>
      `${String(count)} hạng mục bắt buộc chưa có OK/NG sẽ không được ghi nhận. Vẫn có thể lưu`,
    saving: 'Đang lưu',
    reset: 'Xóa trắng',
    submit: 'Lưu đánh giá',
  },

  confirm: {
    REJECTED: {
      title: 'Lưu là không đạt?',
      body: 'Lưu là xác nhận ngay. LOT chuyển sang lỗi và phiếu không phù hợp được tạo cùng lúc.',
    },
    HELD: {
      title: 'Lưu là giữ lại?',
      body: 'Lưu là xác nhận ngay. LOT chuyển sang chờ kiểm tra.',
    },
    submit: 'Lưu',
  },

  saved: {
    ACCEPTED: (item: string): string => `Đã lưu ${item} là đạt`,
    REJECTED: (item: string): string => `Đã lưu ${item} là không đạt`,
    HELD: (item: string): string => `Đã lưu ${item} là giữ lại`,
    nonconformance: (no: string): string =>
      `Số không phù hợp ${no}. Có thể phát hành W/O làm lại trên web quản lý.`,
  },

  cancel: {
    button: 'Hủy đánh giá',
    cancelling: 'Đang hủy',
    close: 'Đóng',
    title: 'Hủy đánh giá này?',
    item: 'Mặt hàng',
    body: 'LOT trở về trạng thái trước khi đánh giá. Có thể đánh giá lại ngay sau khi hủy.',
    bodyRejected:
      'LOT trở về trạng thái trước khi đánh giá, phiếu không phù hợp và ghi nhận lỗi đi kèm cũng bị hủy. Có thể đánh giá lại ngay sau khi hủy.',
    done: (item: string): string => `Đã hủy đánh giá ${item}`,
    doneWithNonconformance: (item: string, no: string): string =>
      `Đã hủy đánh giá ${item} và phiếu không phù hợp ${no}`,
    blockedTitle: 'Không thể hủy đánh giá.',
    blocked: {
      ALREADY_CANCELLED: 'Đánh giá này đã được hủy.',
      NOT_POP_RESULT: 'Chỉ có thể hủy đánh giá đã lưu trên POP.',
      NOT_LAST_JUDGMENT: 'LOT đã được đánh giá lại sau đó. Chỉ có thể hủy đánh giá cuối cùng.',
      LOT_SPLIT: 'LOT đã được tách sau khi đánh giá.',
      LOT_ALREADY_PICKED: 'LOT đã được lấy để xuất hàng. Hãy hủy lấy hàng trước.',
      DISPOSITION_STARTED: 'LOT đã bắt đầu xử lý lỗi.',
      LOT_STATUS_CHANGED: 'Trạng thái LOT đã thay đổi sau khi đánh giá.',
      STOCK_MOVED: 'Tồn kho đã được chuyển hoặc có yêu cầu xuất kho sau khi đánh giá.',
    },
  },

  errors: {
    reasonRequired: 'Đánh giá trước là giữ lại hoặc không đạt nên cần lý do kiểm tra lại.',
    changed: 'Trạng thái LOT đã thay đổi. Hãy xem thông báo bên dưới.',
  },
};
