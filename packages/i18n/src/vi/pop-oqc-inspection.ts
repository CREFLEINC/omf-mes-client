export const popOqcInspection = {
  queue: {
    heading: 'Chờ đánh giá',
    doneHeading: 'Đã đánh giá',
    viewLabel: 'Chọn danh sách đánh giá',
    listName: 'Danh sách đánh giá',
    caption: 'Danh sách yêu cầu chờ đánh giá',
    columns: {
      item: 'Mặt hàng',
      qty: 'SL kiểm tra',
    },
    selectRow: (requestNo: string): string => `Chọn yêu cầu ${requestNo}`,
    loading: 'Đang tải danh sách chờ đánh giá.',
    doneEmpty: 'Không có yêu cầu kiểm tra xuất hàng đã đánh giá.',
    empty: 'Không có yêu cầu kiểm tra xuất hàng cần đánh giá.',
  },

  detail: {
    nothingSelectedTitle: 'Hãy chọn yêu cầu hoặc quét nhãn LOT',
    loading: 'Đang tải thông tin yêu cầu.',
    bandLabel: 'Thông tin yêu cầu',
    fields: {
      requestNo: 'Số yêu cầu',
      requestedAt: 'Thời điểm yêu cầu',
      item: 'Mặt hàng',
      inspectionType: 'Loại kiểm tra',
      targetQty: 'Tổng SL kiểm tra',
      target: 'Đối tượng',
      lot: 'LOT đối tượng',
      plan: 'Tiêu chuẩn áp dụng',
      history: 'Lịch sử các lần',
    },
    targetTypes: {
      SHIPMENT_REQUEST: 'Yêu cầu xuất hàng',
    } as Readonly<Record<string, string>>,
    target: (typeLabel: string, targetId: number): string => `${typeLabel} #${String(targetId)}`,
    idValue: (id: number): string => `#${String(id)}`,
    noPlanVersion: 'Chưa có tiêu chuẩn',
    viewPlan: 'Xem tiêu chuẩn',
    planTitle: 'Tiêu chuẩn áp dụng',
    planNo: 'Số tiêu chuẩn',
    planVersion: (no: number): string => `Phiên bản ${String(no)}`,
    planValue: (label: string): string => `${label} · cố định khi kiểm tra`,
    guide: 'Nội dung kiểm tra',
    noGuide: 'Chưa có hướng dẫn kiểm tra.',
  },

  result: {
    quantityTitle: 'Nhập số lượng',
    judgmentTitle: 'Đánh giá cuối',
    resultTitle: 'Kết quả đánh giá',
    flowLabel: 'Các bước OQC',
    round: (round: number): string => `Lần ${String(round)}`,
    reinspectRound: (round: number): string => `Lần ${String(round)} · kiểm tra lại`,
    reinspectNote: (round: number): string =>
      `Khi lưu sẽ thêm lần ${String(round)}. Các lần trước vẫn được giữ nguyên.`,
    draftElsewhere:
      'Lần này đang được soạn ở nơi khác nên không thể sửa tại đây. Để đánh giá lại, hãy nhấn [Thêm lần kiểm tra lại].',
    loading: 'Đang tải kết quả kiểm tra.',
    fields: {
      accepted: 'SL đạt',
      rejected: 'SL không đạt',
      held: 'SL tạm giữ',
    },
    quantityInvalid: 'Chỉ nhập số từ 0 trở lên (tối đa 6 chữ số thập phân).',
    keypadTitle: 'Nhập',
    judgmentStep: 'Đánh giá tổng',
    judgmentUnavailable: 'Danh sách giá trị đánh giá chưa sẵn sàng. Hãy liên hệ người phụ trách.',
    judgmentUnknown: (code: string): string =>
      `Đánh giá đã lưu (${code}) không có trong danh sách.`,
    summary: {
      inspectedQty: 'SL kiểm tra',
      accepted: 'Đạt',
      rejected: 'Không đạt',
      held: 'Tạm giữ',
    },
    columns: { round: 'Lượt', judgment: 'Kết luận', confirmedAt: 'Thời điểm xác nhận' },
    confirmedAt: (at: string): string => `Xác nhận ${at}`,
  },

  serial: {
    open: 'Ghi kiểm tra serial',
    summary: (count: number, ng: number): string =>
      `Đã kiểm ${String(count)} máy · NG ${String(ng)} máy`,
    summaryHint: 'Được lưu cùng đánh giá',
    label: 'Số serial',
    count: (count: number, ng: number): string => `${String(count)} máy · NG ${String(ng)} máy`,
    manualLabel: 'Số serial',
    emptyTitle: 'Chưa quét serial nào',
    emptyHint: 'Có thể chỉ lưu đánh giá LOT mà không cần serial.',
    remove: (serialNo: string): string => `Bỏ ${serialNo}`,
  },

  warning: {
    directionRelease:
      "Khi lưu, trạng thái LOT chuyển thành 'Bình thường' (khi không còn tạm giữ khác).",
    directionHold: "Khi lưu, trạng thái LOT chuyển thành 'Lỗi'.",
    directionPending: "Khi lưu, trạng thái LOT chuyển thành 'Chờ kiểm tra'.",
    directionUnknown: 'Khi lưu, trạng thái LOT sẽ thay đổi.',
    pickedDirectionRelease: 'Khi lưu, LOT này được gỡ sang trạng thái xuất hàng được.',
    pickedDirectionHold:
      'Khi lưu, các LOT mà lệnh xuất hàng này đã lấy (picking) sẽ chuyển sang trạng thái lỗi.',
    pickedDirectionPending:
      'Tạm giữ không thay đổi trạng thái LOT. Lệnh xuất hàng này không xuất được cho đến khi đánh giá xong.',
    picking:
      'Các lần lấy hàng đang thực hiện dùng LOT này sẽ bị chặn, số lượng đã lấy sẽ không được hoàn lại.',
    noAmendment: 'Sau khi lưu không thể sửa. Muốn thay đổi thì kiểm tra lại.',
    dispositionPath: 'Xử lý số lượng không đạt (làm lại·hủy) không quyết định tại màn hình này.',
  },

  bar: {
    next: 'Lưu',
    prev: 'Trước',
    save: 'Lưu đánh giá',
    saving: 'Đang lưu…',
    saved: (requestNo: string, judgment: string): string =>
      `Đã lưu đánh giá ${requestNo} (${judgment}).`,
    blocked: {
      noSelection: 'Hãy chọn yêu cầu trong danh sách bên trái.',
      loading: 'Đang tải thông tin yêu cầu.',
      worker: 'Chưa chỉ định mã nhân viên. Hãy nhập mã ở [Chuyển người dùng].',
      confirmed: 'Lần này đã xác nhận. Để đánh giá lại, hãy thêm lần kiểm tra lại.',
      draftElsewhere:
        'Lần này đang được soạn ở nơi khác. Để đánh giá lại, hãy thêm lần kiểm tra lại.',
      totals: 'Đạt + Không đạt + Tạm giữ phải bằng SL kiểm tra.',
      judgmentOptions:
        'Không có danh sách giá trị đánh giá nên không thể lưu. Hãy liên hệ người phụ trách.',
      judgment: 'Hãy chọn đánh giá tổng.',
    },
    reinspect: 'Thêm lần kiểm tra lại',
    reinspectCancel: 'Hủy kiểm tra lại',
  },

  confirm: {
    title: 'Lưu đánh giá?',
    request: 'Số yêu cầu',
    judgment: 'Đánh giá tổng',
    inspectedQty: 'SL kiểm tra',
    accepted: 'Đạt',
    rejected: 'Không đạt',
    held: 'Tạm giữ',
    serials: 'Serial',
    effects: 'Khi lưu',
    caution: 'Lưu ý',
    cancel: 'Hủy',
    confirm: 'Lưu đánh giá',
  },
  pc: {
    scan: 'Quét nhãn LOT',
    status: 'Trạng thái',
    lots: 'SL LOT',
    line: 'Dòng xuất hàng',
    package: 'Đóng gói',
    pane: 'Chọn hạng mục hoặc kết quả kiểm tra',
    awaiting: 'Hãy chọn yêu cầu hoặc quét nhãn LOT.',
    queueFailed: 'Không tải được danh sách đánh giá.',
    requestFailed: 'Không tải được thông tin yêu cầu.',
    itemsFailed: 'Không tải được hạng mục kiểm tra.',
    retry: 'Thử lại',
  },

  shipment: {
    cardLots: (count: number, qty: string): string => `${String(count)} LOT, ${qty}`,
    cardStatus: (label: string): string => `Kiểm tra: ${label}`,
    cannotJudge: 'Không thể đánh giá',
    lotsTitle: 'Tình trạng LOT đã lấy',
    results: {
      serials: (count: number): string => `${String(count)} serial`,
    },
    staging: 'Chờ cất hàng',
    replacedLine: (
      round: number | null,
      judgment: string,
      at: string,
      worker: string,
      nonconformanceNo: string | null,
    ): string =>
      [
        round === null ? judgment : `Lần ${String(round)} ${judgment}`,
        `Thay trên PDA ${at}${worker === '' ? '' : ` ${worker}`}`,
        ...(nonconformanceNo === null ? [] : [`Không phù hợp ${nonconformanceNo}`]),
      ].join(', '),
    target: 'SL chỉ thị',
    picked: 'SL đã lấy',
    over: 'SL vượt',
    bandLabel: 'Thông tin lệnh xuất hàng',
    lotsEmpty: 'Chưa có LOT nào được lấy.',
    refs: {
      shipmentRequest: 'Lệnh xuất hàng',
      request: 'Số yêu cầu',
      customer: 'Khách hàng',
      shipTo: 'Nơi giao',
      plan: 'Tiêu chuẩn kiểm tra',
      requestedAt: 'Thời điểm yêu cầu',
    },
    otherLots: (count: number): string => `và ${String(count)} LOT khác`,
    lotsReplacedHeading: 'LOT đã bị thay thế — không còn là đối tượng đánh giá',
    form: {
      columns: { place: 'Vị trí kho' },
      heading: (seqNo: number): string => `Đăng ký kết quả kiểm tra lần ${String(seqNo)}`,
      reinspectHeading: (seqNo: number): string =>
        `Đăng ký kết quả tái kiểm tra lần ${String(seqNo)}`,
      match: {
        matchHeading: 'LOT cần kiểm tra',
        selectAll: 'Chọn tất cả',
      },
      noLots: 'Chưa có LOT nào được lấy nên không thể đánh giá.',
    },
    bar: {
      save: 'Lưu kết quả',
      reinspect: 'Thêm tái kiểm tra',
      goShip: 'Đến xuất hàng',
      saving: 'Đang lưu…',
      saved: (seqNo: number): string => `Đã lưu kết quả lần ${String(seqNo)}.`,
      ready: 'Có thể lưu. Đánh giá sẽ được xác nhận khi hoàn tất xuất hàng.',
      blocked: {
        match: 'Hãy chọn ít nhất 1 LOT cần kiểm tra.',
        judgment: 'Hãy chọn đánh giá.',
        reason:
          'Kết quả này thay đổi đánh giá Không đạt hoặc Giữ lại. Hãy chọn lý do kiểm tra lại.',
        changeReason:
          'Có hạng mục không đạt nhưng đánh giá là Đạt. Hãy nhập lý do thay đổi đánh giá.',
        noLots: 'Chưa có LOT nào được lấy nên không thể đánh giá.',
        skipped: 'Yêu cầu này đã đóng do bỏ qua OQC. Không thêm kết quả.',
        completed: 'Đánh giá đã được xác nhận khi hoàn tất xuất hàng. Không thêm kết quả.',
        measurement: 'Hãy sửa lỗi giá trị đo của hạng mục kiểm tra rồi mới lưu được.',
      },
    },
  },
  bu012: {
    lotPlace: (lineNo: number, warehouse: string, plant: string): string =>
      `Dòng ${String(lineNo)}, ${warehouse} (${plant})`,
    lotLineOnly: (lineNo: number): string => `Dòng ${String(lineNo)}, chưa chỉ định kho`,
  },
};
