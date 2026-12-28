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
    lastRemoval: 'Đánh giá trước',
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
    defects: 'Số lượng lỗi thực tế',
    defectsOptional: 'Tùy chọn',
    defectCode: 'Mã lỗi',
    defectQty: 'Số lượng',
    defectAdd: 'Thêm lỗi',
    defectRemove: 'Xóa dòng này',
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
    changeReason: 'Có hạng mục không đạt. Hãy nhập lý do thay đổi đánh giá',
    defects: 'Hãy nhập cả mã lỗi và số lượng lỗi',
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

  removal: {
    title: 'Lấy hàng lỗi ra và bù hàng',
    removedQty: 'Số lượng lấy ra khỏi LOT',
    removedHint: (total: string): string => `Lỗi thực tế ${total}. Nếu không lấy ra thì nhập 0`,
    location: 'Vị trí có hàng cần lấy ra',
    locationPlaceholder: 'Chọn vị trí',
    refill: 'LOT lấy hàng bù',
    refillHint: 'Hãy quét nhãn LOT đã lấy hàng. Có thể lưu mà không bù hàng.',
    scan: 'Nhãn LOT đã lấy hàng',
    columns: {
      lotNo: 'LOT',
      location: 'Vị trí',
      available: 'Còn lại',
      qty: 'Số lượng lấy',
    },
    recommended: 'Gợi ý',
    needsScan: 'Chưa quét',
    manyLocations: (count: number): string => `${String(count)} vị trí`,
    qtyOf: (lotNo: string): string => `Số lượng lấy từ ${lotNo}`,
    locationOf: (lotNo: string): string => `Vị trí của ${lotNo}`,
    remove: (lotNo: string): string => `Xóa ${lotNo} khỏi danh sách`,
    loading: 'Đang tìm LOT có thể lấy hàng',
    none: 'Không có LOT đạt nào để lấy hàng',
    loadFailed: 'Không tải được danh sách LOT. Vẫn có thể thêm bằng cách quét nhãn.',
    notFound: (lotNo: string): string =>
      `LOT không có trong nhà máy này (${lotNo}). Hãy kiểm tra lại nhãn.`,
    findFailed: 'Không kiểm tra được LOT. Hãy quét lại.',
    already: (lotNo: string): string => `LOT đã được thêm (${lotNo})`,
    full: 'Đã bù đủ số lượng lấy ra',
    refillFailed: (lotNo: string, reason: string): string => `${lotNo}: ${reason}`,
    result: {
      label: 'Số lượng sau khi lưu',
      before: 'Số lượng LOT hiện tại',
      removed: 'Lấy ra',
      refilled: 'Bù vào',
      after: 'Số lượng đạt',
    },
    short: (qty: string, after: string): string =>
      `Bù thiếu ${qty}. Khi lưu, số lượng LOT giảm còn ${after}`,
    summary: (removed: string, refilled: string): string => `Lấy ra ${removed} lỗi, bù ${refilled}`,
    box: {
      sameWorkOrder: 'thùng lỗi của cùng W/O',
      ofWorkOrder: (workOrderNo: string): string => `thùng lỗi W/O ${workOrderNo}`,
      add: (box: string, now: string, after: string): string =>
        `Hãy bỏ hàng đã lấy ra vào ${box}. Hiện có ${now}, sau khi lưu là ${after}`,
      create: 'Hãy bỏ hàng đã lấy ra vào thùng lỗi mới',
      write: (workOrderNo: string): string => `Số W/O cần ghi lên thùng là ${workOrderNo}`,
      total: (box: string, qty: string): string => `Tổng trong ${box} là ${qty}`,
    },
    ready: (after: string): string => `Lưu là xác nhận ngay. Số lượng đạt ${after}`,
    save: 'Lưu đánh giá',
    saveWithoutRemoval: 'Lưu, không lấy ra',
    blockedTitle: 'Không thể lấy hàng ra khỏi LOT này.',
    blocked: {
      SERIAL_LOT: 'Sản phẩm được quản lý theo số serial.',
      NOT_IN_STOCK: 'LOT chưa được ghi nhận tồn kho.',
      IN_TRANSIT: 'LOT đang được chuyển kho. Có thể lấy ra sau khi nhận hàng.',
    },
    refillBlocked: {
      SAME_LOT: 'Đây là LOT đang đánh giá.',
      NOT_PRODUCTION_LOT: 'Không phải LOT thành phẩm.',
      DIFFERENT_ITEM: 'LOT khác mặt hàng.',
      OQC_NOT_ACCEPTED: 'LOT chưa đạt OQC.',
      LOT_NOT_NORMAL: 'LOT không ở trạng thái bình thường.',
      LOT_ON_HOLD: 'LOT đang bị giữ lại.',
      LOT_RESERVED: 'Toàn bộ số lượng còn lại đã được giữ cho xuất hàng hoặc xuất kho.',
      IN_TRANSIT: 'LOT đang được chuyển kho.',
      NO_STOCK: 'LOT không còn tồn kho.',
      WAREHOUSE_NOT_ALLOWED: 'Không thể lấy vì khác kho với hàng cần lấy ra.',
      REFILL_QTY_EXCEEDED: 'Số lượng còn lại vừa giảm. Hãy xóa khỏi danh sách rồi quét lại nhãn.',
    },
    problem: {
      qty: 'Hãy nhập số lượng lấy ra khỏi LOT. Nếu không lấy ra thì nhập 0',
      integer: 'Đơn vị này phải nhập số nguyên',
      overDefects: (total: string): string =>
        `Số lượng lấy ra không được lớn hơn số lượng lỗi ${total}`,
      wholeLot: 'Nếu cả LOT bị lỗi, hãy đánh giá là không đạt',
      location: 'Hãy chọn vị trí có hàng cần lấy ra',
      overLocation: (qty: string): string => `Vị trí này chỉ có ${qty}`,
      refillLocation: (lotNo: string): string => `Hãy chọn vị trí của ${lotNo}`,
      refillQty: (lotNo: string): string => `Hãy nhập số lượng lấy từ ${lotNo}`,
      overSource: (lotNo: string, qty: string): string => `${lotNo} chỉ còn ${qty}`,
      overRemoved: (qty: string): string => `Số lượng bù không được lớn hơn số lượng lấy ra ${qty}`,
    },
  },

  saved: {
    ACCEPTED: (item: string): string => `Đã lưu ${item} là đạt`,
    REJECTED: (item: string): string => `Đã lưu ${item} là không đạt`,
    HELD: (item: string): string => `Đã lưu ${item} là giữ lại`,
    nonconformance: (no: string): string =>
      `Số không phù hợp ${no}. Nếu cần sửa lại, hãy chuyển toàn bộ LOT vào kho sửa lại.`,
    defectLot: (lotNo: string, no: string): string =>
      `LOT lỗi ${lotNo}, số không phù hợp ${no}. Xác nhận hủy hàng trên web quản lý.`,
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
    bodyRemoval:
      'Số lượng đã lấy ra trở về LOT này, số lượng đã bù trở về LOT nguồn. Hãy trả hàng về đúng chỗ cũ.',
    bodyPooled: (box: string, qty: string): string =>
      `Trong ${box} còn có hàng lỗi của lần đánh giá khác. Chỉ lấy ra đúng ${qty} của lần đánh giá này.`,
    removed: 'Đã lấy ra',
    refilled: 'Đã bù',
    lotQty: (lotNo: string, qty: string): string => `${lotNo}, ${qty}`,
    givenTo: (lotNos: string): string => `LOT đã nhận hàng: ${lotNos}`,
    done: (item: string): string => `Đã hủy đánh giá ${item}`,
    doneWithNonconformance: (item: string, no: string): string =>
      `Đã hủy đánh giá ${item} và phiếu không phù hợp ${no}`,
    doneWithRemaining: (item: string, box: string, qty: string): string =>
      `Đã hủy đánh giá ${item}. Trong ${box} còn ${qty}`,
    blockedTitle: 'Không thể hủy đánh giá.',
    blocked: {
      ALREADY_CANCELLED: 'Đánh giá này đã được hủy.',
      NOT_POP_RESULT: 'Chỉ có thể hủy đánh giá đã lưu trên POP.',
      NOT_LAST_JUDGMENT: 'LOT đã được đánh giá lại sau đó. Chỉ có thể hủy đánh giá cuối cùng.',
      LOT_SPLIT: 'LOT đã được tách sau khi đánh giá.',
      REFILL_GIVEN: 'Hàng của LOT này đã bù cho LOT khác. Hãy hủy đánh giá của LOT đó trước.',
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
