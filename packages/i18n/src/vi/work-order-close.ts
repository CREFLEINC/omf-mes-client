import type { ko } from '../ko';
import type { Translated } from './translated';

export const workOrderClose: Translated<typeof ko.workOrderClose> = {
  title: 'Đóng W/O',
  breadcrumbRoot: 'Sản xuất',
  menuPath: 'Sản xuất › Đóng W/O',
  detailSummary: {
    pane: 'Tóm tắt chi tiết đóng lệnh sản xuất',
    closedPane: 'Chi tiết lệnh sản xuất đã đóng',
    cancelledPane: 'Chi tiết lệnh sản xuất đã hủy',
    loading: 'Đang tải chi tiết đóng lệnh sản xuất.',
    selection: {
      title: 'Hãy chọn MES W/O để đóng.',
      description: 'Chọn một MES W/O trong danh sách ứng viên để xem tổng hợp chi tiết.',
      closedTitle: 'Hãy chọn MES W/O.',
      closedDescription:
        'Chọn một MES W/O trong danh sách để xem kết quả đóng và quyết toán vật tư.',
    },
    fields: {
      workOrderNo: 'Số MES W/O',
      statusCode: 'Trạng thái',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      productionOrder: 'ERP W/O',
      productionLine: 'Chuyền sản xuất',
      plannedPeriod: 'Thời gian kế hoạch',
      orderQty: 'Số lượng lệnh',
      goodQty: 'Đạt',
      defectQty: 'Lỗi',
      holdQty: 'Tạm giữ',
      scrapQty: 'Phế liệu',
      reworkQty: 'Làm lại',
      achievementRate: 'Tỷ lệ đạt',
      varianceQty: 'Số lượng chênh lệch',
      shortfallQty: 'Số lượng thiếu',
      overageQty: 'Số lượng vượt',
      judgment: 'Đánh giá',
      voidedLots: 'LOT phát trước sẽ bị hủy số',
      progress: 'Kết quả sản xuất',
    },
    judgments: { UNDER: 'Thiếu', NORMAL: 'Bình thường', OVER: 'Vượt' },
    values: { notConfirmed: 'Chưa chốt', unitNotConfirmed: 'Chưa rõ đơn vị', blank: '' },
    units: { percent: '%', count: 'mục' },
  },
  candidateList: {
    pane: 'Danh sách lệnh sản xuất ứng viên đóng',
    mixedPane: 'Danh sách lệnh sản xuất',
    fields: {
      workOrderNo: 'Số MES W/O',
      plannedStart: 'Bắt đầu kế hoạch',
      item: 'Mặt hàng',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      status: 'Trạng thái',
      quantity: 'Số lượng lệnh',
      goodQty: 'Đạt',
      achievementRate: 'Tỷ lệ đạt',
      judgment: 'Đánh giá',
      autoSettle: 'Tự động quyết toán',
    },
    actions: { select: (workOrderNo: string) => `Chọn ${workOrderNo}` },
    finalizeChips: { finalized: 'Đã quyết toán vật tư', notFinalized: 'Chưa quyết toán vật tư' },
    consumptionChips: {
      ISSUE_CANCEL_PENDING: 'Chờ hủy xuất',
      CONSUMPTION_MISMATCH: 'Lệch tiêu hao',
      INPUT_UNCONFIRMED: 'Chưa xác nhận nạp',
      RETURN_NOT_RECEIVED: 'Kho chưa nhận trả',
      WIP_INPUT_SHORTAGE: 'Thiếu nạp bán thành phẩm',
    },
    values: { missingItem: 'Không có tên hiển thị mặt hàng', unknown: '' },
    loading: 'Đang tải danh sách lệnh sản xuất ứng viên đóng.',
    empty: {
      title: 'Không có lệnh sản xuất ứng viên đóng.',
      description: 'Hãy đổi điều kiện tra cứu rồi xem lại.',
      beyondTitle: 'Trang hiện tại không có lệnh sản xuất ứng viên đóng.',
      beyondDescription: 'Hãy về trang đầu hoặc trang trước rồi xem lại.',
    },
  },
  batch: {
    checkAll: 'Chọn tất cả trang này',
    check: (workOrderNo: string): string => `Chọn ${workOrderNo}`,
    checkedCount: (count: number): string => `Đã chọn ${String(count)}`,
    pane: (count: number): string => `Lệnh sản xuất đã chọn: ${String(count)}`,
    columns: {
      workOrderNo: 'Số MES W/O',
      judgment: 'Đánh giá',
      needs: 'Cần nhập',
      state: 'Kiểm tra',
    },
    needs: {
      NORMAL: 'Không',
      UNDER: 'Lý do chênh lệch, xử lý phần còn lại',
      OVER: 'Lý do chênh lệch',
    },
    clear: 'Bỏ chọn',
    close: (count: number): string => `Đóng ${String(count)} lệnh`,
    dialogTitle: (count: number): string => `Đóng ${String(count)} lệnh sản xuất`,
    question: 'Đóng các lệnh sản xuất đã chọn?',
    commonInput: (under: number, over: number): string =>
      under > 0 && over > 0
        ? `Áp dụng chung cho ${String(under)} lệnh thiếu, ${String(over)} lệnh vượt`
        : under > 0
          ? `Áp dụng chung cho ${String(under)} lệnh thiếu`
          : `Áp dụng chung cho ${String(over)} lệnh vượt`,
    remainderNote: 'Chỉ áp dụng cho lệnh thiếu',
    states: {
      checking: 'Đang kiểm tra',
      ready: 'Có thể đóng',
      working: 'Đang làm việc, bỏ qua',
      unknown: 'Không kiểm tra được, bỏ qua',
    },
    excluded: (count: number): string =>
      `${String(count)} lệnh đang làm việc hoặc không kiểm tra được nên không đóng lần này.`,
    nothing: 'Không có lệnh sản xuất nào có thể đóng.',
    cancel: 'Hủy',
    running: (done: number, total: number): string =>
      `Đang đóng (${String(done)}/${String(total)})`,
    resultTitle: 'Kết quả đóng',
    resultDone: 'Đã đóng',
    resultFailed: 'Không đóng được',
    count: (count: number): string => `${String(count)}`,
    resultColumns: { workOrderNo: 'Số MES W/O', result: 'Kết quả' },
    done: 'Đã đóng.',
    failed: {
      conflict: 'Dữ liệu đã thay đổi ở nơi khác nên không đóng được.',
      judgmentChanged: 'Đánh giá đã thay đổi nên không đóng được. Hãy đóng ở phần chi tiết.',
      network: 'Không kết nối được máy chủ nên không đóng được.',
      other: 'Không đóng được.',
    },
    failedNote: 'Lệnh chưa đóng được vẫn được chọn trong danh sách.',
    ok: 'Xác nhận',
  },
  closedCandidateList: {
    pane: 'Danh sách lệnh sản xuất đã đóng',
    loading: 'Đang tải danh sách lệnh sản xuất đã đóng.',
    empty: {
      title: 'Không có lệnh sản xuất nào đã đóng.',
      description: 'Hãy đổi điều kiện tra cứu rồi xem lại.',
      beyondTitle: 'Trang hiện tại không có lệnh sản xuất đã đóng.',
      beyondDescription: 'Hãy về trang đầu hoặc trang trước rồi xem lại.',
    },
  },
  notFinalizedCandidateList: {
    pane: 'Danh sách lệnh sản xuất chưa quyết toán vật tư',
    loading: 'Đang tải danh sách lệnh sản xuất chưa quyết toán vật tư.',
    empty: {
      title: 'Không có lệnh sản xuất nào chưa quyết toán vật tư.',
      description: 'Hãy đổi điều kiện tra cứu rồi xem lại.',
      beyondTitle: 'Trang hiện tại không có lệnh sản xuất chưa quyết toán vật tư.',
      beyondDescription: 'Hãy về trang đầu hoặc trang trước rồi xem lại.',
    },
  },
  consumptionMismatchCandidateList: {
    pane: 'Danh sách lệnh sản xuất chờ quyết toán vật tư · tiêu hao không khớp',
    loading: 'Đang tải danh sách lệnh sản xuất tiêu hao không khớp.',
    empty: {
      title: 'Không có lệnh sản xuất nào tiêu hao không khớp.',
      description: 'Hãy đổi điều kiện tra cứu rồi xem lại.',
      beyondTitle: 'Trang hiện tại không có lệnh sản xuất tiêu hao không khớp.',
      beyondDescription: 'Hãy về trang đầu hoặc trang trước rồi xem lại.',
    },
  },
  candidateReferences: {
    item: {
      loading: 'Đang xác nhận tên hiển thị mặt hàng.',
      unknown: 'Không xác nhận được tên hiển thị mặt hàng.',
      failed: 'Không tải được tên hiển thị mặt hàng.',
    },
    uom: {
      loading: 'Đang xác nhận đơn vị.',
      unknown: 'Không xác nhận được đơn vị.',
      failed: 'Không tải được đơn vị.',
      truncated: 'Chỉ tải được một phần danh sách đơn vị nên không xác nhận được đơn vị.',
    },
  },
  filter: {
    pane: 'Điều kiện tra cứu ứng viên đóng',
    productionOrder: 'ERP W/O',
    itemQ: 'Mã hàng',
    itemQPlaceholder: 'Nhập mã hàng',
    plannedStartFrom: 'Từ ngày bắt đầu kế hoạch',
    plannedStartTo: 'Đến ngày bắt đầu kế hoạch',
    status: 'Trạng thái đóng',
    judgment: 'Đánh giá',
    settlement: 'Quyết toán vật tư',
    autoSettle: 'Tự động quyết toán',
    notFinalized: 'Chưa quyết toán vật tư',
    consumptionMismatch: 'Chờ quyết toán vật tư · tiêu hao không khớp',
    all: 'Tất cả',
    search: 'Tra cứu',
    reset: 'Đặt lại',
    chipJudgment: (value: string): string => `Đánh giá: ${value}`,
    chipSettlement: (value: string): string => `Quyết toán vật tư: ${value}`,
    chipAutoSettle: (value: string): string => `Tự động quyết toán: ${value}`,
    statusRequired: 'Hãy chọn trạng thái đóng.',
    dateRange: 'Ngày bắt đầu kế hoạch không được muộn hơn ngày kết thúc.',
    statusLookupLoading: 'Đang tải danh sách trạng thái đóng.',
    statusLookupFailed: 'Không tải được danh sách trạng thái đóng.',
    statusLookupEmpty: 'Không có trạng thái đóng nào dùng được.',
    statusLookupTruncated:
      'Chỉ tải được một phần danh sách trạng thái đóng nên chưa bắt đầu tra cứu lần đầu được.',
    inProgressStatusMissing:
      'Không xác nhận được trạng thái đang thực hiện nên chưa bắt đầu tra cứu lần đầu được. Nếu tải lại trang vẫn vậy, hãy báo quản trị hệ thống.',
  },
  confirm: {
    title: 'Đóng lệnh sản xuất',
    question: 'Đóng lệnh sản xuất này?',
    workOrderNo: 'Số lệnh sản xuất',
    irreversible:
      'Sau khi đóng thì không hủy được việc đóng lệnh sản xuất, cũng không thêm kết quả hay sửa số lượng được. Hãy sửa số lượng trên POP «Công việc sản xuất» trước khi đóng.',
    erp: {
      queued: 'Khi đóng, kết quả sản xuất được đăng ký ở trạng thái chờ gửi sang ERP.',
      menu: 'Tình trạng · lịch sử liên kết ERP',
    },
    fields: {
      judgment: 'Đánh giá',
      remainder: 'Xử lý lượng còn lại',
      reason: 'Lý do chênh lệch',
      remarks: 'Lý do xóa bỏ (ghi chú)',
    },
    voidedSlots: (count: number): string =>
      `${String(count)} LOT phát trước chưa có kết quả sẽ bị hủy số cùng lúc đóng.`,
    openLots: (count: number, lotNos: string): string =>
      `${String(count)} LOT chưa đóng (${lotNos}) sẽ giữ nguyên trạng thái.`,
    openLotsHeading: (count: number): string => `${String(count)} LOT chưa đóng`,
    openLotsNote: 'Dù đóng lệnh sản xuất, các LOT dưới đây vẫn ở trạng thái chưa đóng.',
    openLotsChecking: 'Đang kiểm tra LOT đang thực hiện. Kiểm tra xong mới đóng được.',
    openLotsUnknown:
      'Chưa kiểm tra được LOT đang thực hiện. Dù đóng, LOT đang thực hiện vẫn giữ nguyên trạng thái.',
    uncheckedLots: (count: number): string =>
      `Còn ${String(count)} LOT chưa hoàn thành chưa kiểm tra được. Dù đóng, các LOT đó vẫn giữ nguyên trạng thái.`,
    cancel: 'Hủy',
    confirm: 'Đóng lệnh sản xuất',
  },
  closeSuccess: (workOrderNo: string, menuPath: string): string =>
    `Đã đóng ${workOrderNo}. Hãy xem kết quả gửi sang ERP ở ${menuPath}.`,
  readState: {
    progressUnavailable:
      'Không tải được đánh giá kết quả sản xuất nên chưa đóng được. Hãy bấm thử lại, nếu vẫn vậy hãy báo quản trị hệ thống.',
    openSessionFailed:
      'Chưa kiểm tra được có phiên làm việc đang mở hay không nên chưa đóng được. Hãy bấm thử lại, nếu vẫn vậy hãy báo quản trị hệ thống.',
    reasonFailed:
      'Không tải được danh sách lý do chênh lệch nên chưa đóng được. Hãy bấm thử lại, nếu vẫn vậy hãy báo quản trị hệ thống.',
    reasonTruncated:
      'Chỉ tải được một phần danh sách lý do chênh lệch nên chưa chọn được. Hãy nhờ quản trị hệ thống kiểm tra danh sách lý do.',
  },
  status: {
    pane: 'Trạng thái nhập khi đóng lệnh sản xuất',
    sessions: {
      label: 'Phiên làm việc đang chặn việc đóng',
      terminal: 'Máy',
      worker: 'Công nhân',
      startedAt: 'Bắt đầu',
      state: 'Trạng thái',
      RUNNING: 'Đang làm',
      STOPPED: 'Tạm dừng',
      unknown: 'Không xác định được',
      workerValue: (name: string, workerNo: string): string => `${name} (${workerNo})`,
      action: (holdScreen: string): string =>
        `Hãy kết thúc phiên ở «${holdScreen}» trên POP của máy ở trên, rồi bấm [Kiểm tra lại]. Nếu không kết thúc được ở máy đó, hãy bấm [Buộc kết thúc].`,
      actions: 'Xử lý',
      forceEnd: 'Buộc kết thúc',
      forceEndFor: (terminal: string): string => `Buộc kết thúc phiên của ${terminal}`,
      recheck: 'Kiểm tra lại',
    },
    loading: 'Đang kiểm tra điều kiện đóng.',
    notClosable:
      'Không thể đóng lệnh sản xuất này ở trạng thái hiện tại. Chỉ đóng được lệnh đang thực hiện, tạm dừng hoặc đã hoàn thành, hãy kiểm tra trạng thái trong danh sách.',
  },
  todo: {
    pane: 'Việc cần làm trước khi đóng',
    remaining: (count: number): string => `Còn ${String(count)} việc`,
    allDone: 'Đã xong hết',
    done: 'Đã xong',
    pending: 'Chưa xong',
    session: {
      title: 'Kết thúc phiên làm việc',
      none: 'Không có phiên làm việc đang mở',
      unlisted: 'Có phiên làm việc đang mở.',
      startedAt: (at: string): string => `Bắt đầu ${at}`,
    },
  },
  actionBar: {
    ready: 'Có thể đóng',
    checking: 'Đang kiểm tra điều kiện đóng',
  },
  input: {
    remainder: {
      legend: 'Xử lý lượng còn lại',
      CARRY_OVER: 'Chuyển sang kỳ sau',
      WRITE_OFF: 'Xóa bỏ',
      carryOverNote: (menuPath: string): string =>
        `MES W/O chuyển sang kỳ sau không được tạo tự động. Hãy lập mới ở ${menuPath}.`,
    },
    reason: {
      label: 'Lý do chênh lệch',
      placeholder: 'Hãy chọn lý do.',
      empty:
        'Không có lý do chênh lệch nào để chọn nên chưa đóng được. Hãy nhờ quản trị hệ thống đăng ký lý do.',
      prefilled: 'Đây là lý do đã chọn khi đóng LOT. Có thể đổi.',
      suggested: 'Lý do được chọn theo số lượng và ngày. Có thể đổi.',
    },
    remarks: {
      label: 'Lý do xóa bỏ (ghi chú)',
      placeholder: 'Lý do xóa bỏ lượng còn lại',
      help: 'Xóa bỏ không tạo ra phiếu nào khác. Ghi lý do thì sẽ lưu làm ghi chú khi đóng.',
    },
  },
  forceEnd: {
    title: 'Buộc kết thúc phiên làm việc?',
    effectBefore: 'Phiên làm việc kết thúc ngay. Muốn làm tiếp phải bấm ',
    effectAction: 'Bắt đầu công việc',
    effectAfter: ' lại ở máy đó.',
    effectKept: 'Kết quả và vật tư đã đưa vào được giữ lại đến phần trước khi gửi.',
    notify: 'Hãy báo cho công nhân ở máy đó trước khi kết thúc.',
    startedAt: 'Thời điểm bắt đầu',
    RUNNING: 'Đang làm',
    reason: 'Lý do buộc kết thúc',
    reasonPlaceholder: 'Hãy nhập lý do kết thúc',
    reasonHelp: 'Người xử lý và lý do kết thúc được lưu vào lịch sử.',
    reasonRequired: 'Hãy nhập lý do buộc kết thúc.',
    reasonTooLong: (max: number): string =>
      `Hãy rút gọn lý do buộc kết thúc còn ${String(max)} ký tự trở xuống.`,
    cancel: 'Hủy',
    confirm: 'Buộc kết thúc',
    done: (terminal: string): string => `Đã buộc kết thúc phiên làm việc của ${terminal}.`,
    alreadyEnded: (terminal: string): string =>
      `Phiên làm việc của ${terminal} đã kết thúc từ trước. Đã kiểm tra lại điều kiện đóng.`,
  },
  dailyResults: {
    pane: 'Kết quả theo ngày',
    loading: 'Đang tải kết quả theo ngày.',
    lead: 'Kết quả của MES W/O này được tổng hợp theo ngày làm việc và ca. Ngày làm việc tính theo ngày bắt đầu ca, số lượng đã phản ánh các lần sửa.',
    loadFailedTitle: 'Không tải được kết quả theo ngày',
    loadFailed: 'Vẫn có thể dùng phần nhập đóng lệnh. Hãy bấm thử lại.',
    refetchFailed:
      'Không tải lại được kết quả theo ngày nên đang hiển thị bảng đã tải trước đó. Hãy bấm thử lại.',
    workDateHint:
      'Tính theo ngày bắt đầu ca. Kết quả rạng sáng của ca qua nửa đêm được tính vào ngày hôm trước.',
    workDateHintLabel: 'Giải thích ngày làm việc',
    fields: {
      workDate: 'Ngày làm việc',
      shift: 'Ca',
      goodQty: 'Đạt',
      defectQty: 'Lỗi',
      holdQty: 'Tạm giữ',
      scrapQty: 'Phế liệu',
      reworkQty: 'Làm lại',
      resultCount: 'Số bản ghi',
      corrected: 'Đã sửa',
    },
    values: {
      total: 'Tổng',
      orderQty: 'Số lượng lệnh',
      unit: 'Đơn vị',
      shiftCount: (count: number) => `${String(count)} ca`,
      corrected: (count: number) => `${String(count)} bản ghi`,
      correctedPrefix: 'Kết quả đã sửa',
    },
    actions: {
      expand: (workDate: string) => `Mở theo ca ngày ${workDate}`,
      collapse: (workDate: string) => `Thu gọn theo ca ngày ${workDate}`,
    },
    empty: 'Chưa có kết quả sản xuất nào.',
  },
  closeResult: {
    pane: 'Kết quả đóng',
    loading: 'Đang tải kết quả đóng.',
    loadFailed: 'Không tải được kết quả đóng. Hãy bấm thử lại.',
    fields: {
      closedAt: 'Thời điểm đóng',
      closedBy: 'Người đóng',
      closedByNo: 'Mã nhân viên',
      closedVia: 'Nơi đóng',
      judgment: 'Đánh giá',
      disposition: 'Xử lý lượng còn lại',
      reason: 'Lý do chênh lệch',
      voidedLots: 'LOT bị hủy số',
    },
    values: {
      none: 'Không có',
      unknown: 'Không xác định được',
      pop: 'POP',
      web: 'Web quản trị',
    },
  },
  autoSettle: {
    reasons: {
      ISSUE_CANCEL_PENDING: 'Chờ hủy xuất',
      CONSUMPTION_SURPLUS: 'Dư vật tư',
      CONSUMPTION_SHORTAGE: 'Thiếu vật tư',
      UOM_UNCONVERTIBLE: 'Không quy đổi được đơn vị',
      INPUT_UNCONFIRMED: 'Chưa xác nhận nạp',
      RETURN_NOT_RECEIVED: 'Kho chưa nhận trả',
      WIP_INPUT_SHORTAGE: 'Thiếu nạp bán thành phẩm',
      OPEN_SESSION: 'Chưa kết thúc công việc',
    },
    filterStates: {
      BLOCKED: 'Không quyết toán được (tất cả)',
      ERROR: 'Lỗi quyết toán',
      SCHEDULED: 'Dự kiến quyết toán',
      NEXT_RUN: 'Quyết toán vào 0 giờ tới',
      OFF: 'Không dùng tự động quyết toán',
    },
    filterReason: (reason: string): string => `Không quyết toán được: ${reason}`,
    itemCount: (label: string, count: number): string => `${label} ${String(count)} mặt hàng`,
    andMore: (text: string, count: number): string => `${text} và ${String(count)} lý do khác`,
    lotCount: (label: string, count: number): string => `${label} ${String(count)} LOT`,
    dueOn: (date: string): string => `Dự kiến ${date}`,
    nextRun: 'Dự kiến 0 giờ tới',
    error: 'Lỗi quyết toán',
    off: 'Không dùng',
    lastBlocked: (at: string, reasons: string): string =>
      `Đã bị bỏ qua ở lần tự động quyết toán gần nhất (${at}). Lý do: ${reasons}`,
    lastLocked: (at: string): string =>
      `Đã bị bỏ qua ở lần tự động quyết toán gần nhất (${at}). Lý do: đang được xử lý ở tác vụ khác`,
    lastError: (at: string, message: string): string =>
      message === ''
        ? `Lần tự động quyết toán gần nhất (${at}) bị lỗi.`
        : `Lần tự động quyết toán gần nhất (${at}) bị lỗi. ${message}`,
  },
  finalClose: {
    pane: 'Quyết toán vật tư',
    loading: 'Đang tải xem trước quyết toán vật tư.',
    loadFailed: 'Không tải được xem trước quyết toán vật tư. Hãy bấm thử lại.',
    chips: {
      notFinalized: 'Chưa quyết toán vật tư',
      finalized: 'Đã quyết toán vật tư',
      notReconciled: 'Không đối chiếu',
      scanProcess: 'Công đoạn quét nạp vật tư',
    },
    lead: 'Sau khi quyết toán vật tư, không thể sửa lệnh sản xuất này nữa và LOT vật tư sẽ được nối với LOT sản xuất. Không thể hoàn tác.',
    columns: {
      itemCode: 'Mã vật tư',
      itemName: 'Tên vật tư',
      unit: 'Đơn vị',
      expected: 'Dự kiến',
      issued: 'Xuất kho',
      transferredIn: 'Nhận chuyển',
      transferredOut: 'Chuyển đi',
      returned: 'Trả lại',
      scrapped: 'Hủy',
      filled: 'Bổ sung',
      actual: 'Thực tế',
      diff: 'Chênh lệch',
    },
    lotColumns: {
      lot: 'LOT vật tư',
      issued: 'Xuất kho',
      transferredIn: 'Nhận chuyển',
      transferredOut: 'Chuyển đi',
      fieldReturn: 'Trả tại xưởng',
      warehouseReturn: 'Trả về kho',
      scrapped: 'Hủy',
      remaining: 'Còn lại',
      input: 'Nạp liệu',
      actions: 'Xử lý',
    },
    judgements: {
      MATCH: 'Khớp',
      SURPLUS: (qty: string): string => `Dư ${qty}`,
      SHORTAGE: (qty: string): string => `Thiếu ${qty}`,
      SHORTAGE_WITHIN_TOLERANCE: (qty: string): string => `Trong mức cho phép · thiếu ${qty}`,
      UOM_UNCONVERTIBLE: 'Không quy đổi được',
      NOT_RECONCILED: 'Bán thành phẩm · không đối chiếu (theo quét nạp vật tư)',
    },
    inputStates: {
      SCANNED: 'Đã quét',
      CONFIRMED: 'QL xác nhận',
      FILLED: 'Bổ sung',
      NONE: 'Chưa xác nhận',
    },
    toggle: {
      expand: (item: string): string => `Mở LOT vật tư ${item}`,
      collapse: (item: string): string => `Thu gọn LOT vật tư ${item}`,
    },
    methods: { INPUT: 'Theo thứ tự quét nạp', ISSUE: 'Theo thứ tự xuất kho' },
    values: {
      qty: (qty: string, uom: string): string => `${qty} ${uom}`,
    },
    reconcileBlockers: {
      issueCancelTitle: 'Có phiếu xuất đang chờ hủy',
      issueCancelDetail: (lotNos: string): string =>
        lotNos === ''
          ? 'Hãy thực hiện hủy hoặc rút lại yêu cầu hủy phiếu xuất tại Tra cứu · hủy chứng từ logistics rồi quyết toán vật tư.' // ui-check-ignore: C-13 메뉴 이름 그대로
          : `Hãy thực hiện hủy hoặc rút lại yêu cầu hủy phiếu xuất tại Tra cứu · hủy chứng từ logistics rồi quyết toán vật tư. (${lotNos})`, // ui-check-ignore: C-13 메뉴 이름 그대로
      mismatchTitle: 'Số lượng vật tư không khớp với sản lượng',
      mismatchDetail:
        'Hãy nhập trả tại kho, trả tại xưởng hoặc hủy sau sử dụng phần dư, bổ sung phần thiếu rồi quyết toán vật tư.',
      unconvertible: (item: string): string =>
        `${item}: Không quy đổi được đơn vị BOM sang đơn vị tồn kho. Hãy đăng ký quy đổi đơn vị mặt hàng rồi quyết toán vật tư.`,
      returnTitle: 'Có vật tư trả lại mà kho chưa nhận',
      returnDetail: (lotNos: string): string =>
        lotNos === ''
          ? 'Hãy nhập trả tại kho hoặc hủy bản ghi trả tại xưởng.'
          : `Hãy nhập trả tại kho hoặc hủy bản ghi trả tại xưởng. (${lotNos})`,
      inputTitle: 'Có LOT vật tư chưa xác nhận nạp liệu',
      inputDetail: (lotNos: string): string =>
        lotNos === ''
          ? 'Nếu không dùng hãy trả lại/hủy, nếu đã dùng hãy xác nhận nạp liệu.'
          : `Nếu không dùng hãy trả lại/hủy, nếu đã dùng hãy xác nhận nạp liệu. (${lotNos})`,
    },
    cancelled: {
      nothing: 'Không có vật tư cần quyết toán.',
      leftoverTitle: 'Lệnh sản xuất đã hủy vẫn còn vật tư',
      leftoverDetail:
        'Hãy xử lý hết vật tư đã xuất bằng cách nhập trả tại kho, trả tại xưởng hoặc hủy sau sử dụng.',
      lead: 'Sau khi quyết toán vật tư, số lượng trả lại và hủy được chốt và không thể sửa lệnh sản xuất này nữa. Lệnh sản xuất vẫn ở trạng thái đã hủy.',
    },
    notTarget: {
      legacy: 'Lệnh sản xuất này được triển khai theo cách cũ nên không đối chiếu tiêu hao.',
      tracking: 'Lệnh sản xuất liên kết hệ thống truy xuất nên không đối chiếu tiêu hao.',
    },
    auto: (days: number, date: string): string =>
      `Sau ${String(days)} ngày kể từ khi đóng, tự động quyết toán vào ${date}.`,
    autoDateOnly: (date: string): string => `Tự động quyết toán vào ${date}.`,
    autoBlocked: (date: string): string =>
      `Nếu chưa khớp số lượng, lệnh này bị bỏ qua khi tự động quyết toán ngày ${date}.`,
    autoBlockedReturn: (date: string): string =>
      `Nếu kho chưa nhận vật tư trả lại, lệnh này bị bỏ qua khi tự động quyết toán ngày ${date}.`,
    autoBlockedIssueCancel: (date: string): string =>
      `Nếu chưa hoàn tất hủy phiếu xuất, lệnh này bị bỏ qua khi tự động quyết toán ngày ${date}.`,
    autoBlockedSession: (date: string): string =>
      `Nếu chưa kết thúc công việc trên máy, lệnh này bị bỏ qua khi tự động quyết toán ngày ${date}.`,
    autoBlockedWip: (date: string): string =>
      `Nếu chưa khớp số lượng hoặc thiếu nạp bán thành phẩm, lệnh này bị bỏ qua khi tự động quyết toán ngày ${date}.`,
    blockers: {
      openSession: (count: number): string =>
        `Còn ${String(count)} phiên làm việc đang mở (kể cả tạm dừng) nên không thể quyết toán vật tư. Hãy kết thúc phiên trên máy đó rồi kiểm tra lại.`,
    },
    action: 'Quyết toán vật tư',
    noPermission: 'Bạn không có quyền quyết toán vật tư. Hãy liên hệ quản trị viên.',
    rowActions: {
      fieldReturn: 'Trả tại xưởng',
      scrap: 'Hủy sau sử dụng',
      inputConfirm: 'Xác nhận nạp',
      lotReturn: 'Trả lại',
      fill: (qty: string): string => `Bổ sung ${qty}`,
      on: (action: string, target: string): string => `${action} ${target}`,
    },
    plan: {
      title: 'Phương án điều chỉnh',
      note: 'Đăng ký các dòng đã chọn cùng lúc. Nếu một dòng thất bại thì không dòng nào được đăng ký.',
      columns: {
        check: 'Chọn',
        kind: 'Xử lý',
        itemCode: 'Mã vật tư',
        lot: 'LOT vật tư',
        qty: 'Số lượng',
        detail: 'Tồn kho · Lý do',
      },
      kinds: { FILL: 'Bổ sung', INPUT_CONFIRM: 'Xác nhận nạp' },
      available: (qty: string): string => `Khả dụng ${qty}`,
      stockUnconfirmed: 'Chưa xác nhận tồn kho',
      stockUnconfirmedNote: 'Dòng chưa xác nhận tồn kho chỉ lưu bản ghi, không trừ tồn kho.',
      checkAll: 'Chọn tất cả phương án',
      checkRow: (kind: string, lot: string): string => `Chọn ${kind} ${lot}`,
      leftoverTitle: 'Dư',
      leftover: (itemCode: string, qty: string, lotCount: number): string =>
        `${itemCode} dư ${qty} · LOT chưa nhập trả ${String(lotCount)}`,
      leftoverNote:
        'Vật tư đã mang về kho phải được nhập trả bằng PDA tại kho thì mới tính vào quyết toán. Vật tư không mang về kho thì xử lý bằng trả tại xưởng hoặc hủy sau sử dụng ở dòng LOT phía trên.',
      apply: 'Áp dụng phương án',
      applyCount: (count: number): string => `${String(count)} dòng`,
      applying: 'Đang áp dụng',
      applied: (count: number): string => `Đã đăng ký ${String(count)} dòng điều chỉnh.`,
      failed: 'Không áp dụng được phương án. Vui lòng thử lại.',
      failedRow: (row: number, kind: string, lot: string, message: string): string =>
        `Dòng ${String(row)} ${lot} ${kind}: ${message}`,
    },
    records: {
      title: 'Lịch sử điều chỉnh',
      count: (count: number): string => `${String(count)} mục`,
      loading: 'Đang tải lịch sử điều chỉnh.',
      loadFailed: 'Không tải được lịch sử điều chỉnh.',
      columns: {
        kind: 'Loại',
        lot: 'LOT vật tư',
        qty: 'Số lượng',
        detail: 'Lý do · Tồn kho',
        created: 'Đăng ký',
        actions: 'Xử lý',
      },
      kinds: {
        FIELD_RETURN: 'Trả tại xưởng',
        SCRAP: 'Hủy sau sử dụng',
        FILL: 'Bổ sung',
        INPUT_CONFIRM: 'Xác nhận nạp',
        PRODUCTION_LOT_RETURN: 'Trả lại LOT sản xuất',
        TRANSFER: 'Chuyển lệnh',
      },
      kindReceived: 'Nhận chuyển',
      transferTo: (workOrderNo: string): string => `Lệnh nhận ${workOrderNo}`,
      transferFrom: (workOrderNo: string): string => `Lệnh chuyển ${workOrderNo}`,
      empty: 'Chưa có mục điều chỉnh nào.',
      cancelled: 'Đã hủy bỏ',
      stockPosted: 'Đã trừ tồn kho',
      stockPostedAt: (location: string): string => `Đã trừ tồn kho · ${location}`,
      stockUnconfirmed: 'Chưa xác nhận tồn kho',
      pop: (terminal: string, worker: string): string =>
        worker === '' ? `POP ${terminal}` : `POP ${terminal} · ${worker}`,
      withReason: (reason: string, detail: string): string => `${reason} · ${detail}`,
      createdBy: (at: string, by: string): string => (by === '' ? at : `${at} · ${by}`),
      cancel: 'Hủy bỏ',
      cancelOf: (kind: string, lot: string): string => `Hủy bỏ mục ${kind} ${lot}`,
    },
    adjust: {
      workOrder: 'Lệnh SX',
      material: 'Vật tư',
      lot: 'LOT vật tư',
      process: 'Công đoạn',
      remark: 'Ghi chú',
      reason: 'Lý do',
      submit: 'Đăng ký',
      cancel: 'Quay lại',
      materialValue: (code: string, name: string): string => `${code} ${name}`,
      qtyRequired: 'Hãy nhập số lượng lớn hơn 0.',
      reasonRequired: 'Hãy nhập lý do',
      reasonTooLong: 'Lý do tối đa 500 ký tự.',
      over: (qty: string): string =>
        `Không thể trả lại/hủy nhiều hơn lượng đã xuất cho lệnh này (có thể ${qty})`,
      failed: 'Không đăng ký được. Hãy thử lại.',
      availableValue: (qty: string, issued: string, returned: string, scrapped: string): string =>
        `${qty} (xuất ${issued} − trả ${returned} − hủy ${scrapped})`,
      fieldReturn: {
        title: 'Đăng ký trả tại xưởng',
        available: 'Lượng có thể trả',
        qty: (uom: string): string => `Số lượng trả (${uom})`,
        hint: 'Tồn kho không thay đổi. Chỉ tính là trả lại trong tiêu hao của lệnh này. Nếu mang vật tư về kho, kho sẽ nhập trả.',
      },
      scrap: {
        title: 'Đăng ký hủy sau sử dụng',
        available: 'Lượng có thể hủy',
        qty: (uom: string): string => `Số lượng hủy (${uom})`,
        reasonHint:
          'Nhập tự do, tối đa 500 ký tự. Ví dụ: nhiễm bẩn trong công đoạn, dùng gia công thử',
        ledgerNote: 'Không ghi vào sổ tồn kho (tồn kho đã trừ khi xuất kho).',
      },
      fill: {
        title: 'Đăng ký bổ sung',
        materialValue: (code: string, name: string, shortage: string): string =>
          `${code} ${name} · Thiếu ${shortage}`,
        lotPlaceholder: 'Quét hoặc nhập số LOT vật tư',
        lotHint: 'Chỉ nhận LOT cùng vật tư.',
        lotFind: 'Kiểm tra LOT',
        stockLots: 'LOT tồn kho cùng mã hàng',
        noStockLots: 'Không có LOT tồn kho cùng mã hàng có thể dùng.',
        lotNotFound: 'Không có LOT với số này.',
        lotLookupFailed: 'Không kiểm tra được LOT. Hãy thử lại.',
        lotRequired: 'Hãy kiểm tra LOT vật tư.',
        balance: 'Trừ tồn kho tại',
        balanceAvailable: (qty: string): string => `Có thể dùng ${qty}`,
        balanceHint: 'Nếu không chọn, trừ tồn kho kho sản xuất trước.',
        balanceUnknown: 'Chưa xác định kho',
        noBalance: 'LOT này không có tồn kho. Khi đăng ký sẽ hỏi xác nhận tồn kho thêm một lần.',
        qty: (uom: string): string => `Số lượng bổ sung (${uom})`,
        qtyHint: (qty: string): string => `Tối đa phần thiếu ${qty}`,
        over: (qty: string): string => `Không thể bổ sung nhiều hơn phần thiếu (${qty})`,
      },
      lotReturn: {
        title: 'Đăng ký trả lại LOT sản xuất',
        material: 'Bán thành phẩm',
        lot: 'LOT sản xuất',
        available: 'Có thể trả lại',
        qty: (uom: string): string => `Số lượng trả lại (${uom})`,
        over: (qty: string): string => `Vượt quá số lượng có thể trả lại (tối đa ${qty})`,
        destination: 'Trả về',
        inProcess: 'Kho bán thành phẩm',
        warehouse: (name: string): string => `Kho ban đầu (${name})`,
        inProcessOnly: 'Chưa xác định kho ban đầu nên chỉ có thể trả về kho bán thành phẩm.',
        hint: 'Số lượng trả lại được trừ khỏi tiêu hao của lệnh sản xuất này và quay lại tồn kho.',
        loading: 'Đang tải số lượng có thể trả lại.',
        loadFailed: 'Không tải được số lượng có thể trả lại.',
      },
      inputConfirm: {
        title: 'Đăng ký xác nhận nạp liệu',
        processValue: 'Quét nạp vật tư',
        remaining: 'Còn lại',
        remainingValue: (qty: string): string => `${qty} · Không có quét nạp`,
        reasonHint:
          'Chỉ đăng ký khi LOT này thực sự đã dùng. Nếu không dùng hãy trả lại hoặc hủy sau sử dụng. Được lưu riêng với dữ liệu quét, tồn kho không thay đổi.',
      },
      stockConfirm: {
        title: 'Xác nhận tồn kho',
        body: 'Không xác nhận được tồn kho thực tế. Bạn vẫn muốn đăng ký?',
        detail: (lot: string, available: string, qty: string): string =>
          `${lot} có thể dùng ${available}, bổ sung ${qty}. Khi đăng ký, tồn kho không bị trừ (kể cả phần đang có) và chỉ lưu với trạng thái «Chưa xác nhận tồn kho».`,
        detailUnknown: (lot: string, qty: string): string =>
          `${lot} bổ sung ${qty}. Khi đăng ký, tồn kho không bị trừ và chỉ lưu với trạng thái «Chưa xác nhận tồn kho».`,
        cancel: 'Quay lại',
        confirm: 'Đăng ký',
      },
      cancelRecord: {
        title: (kind: string): string => `Hủy bỏ mục ${kind}?`,
        fillPosted: (qty: string): string =>
          `Hoàn lại ${qty} tồn kho đã trừ (ghi hoàn theo ngày nghiệp vụ gốc).`,
        fillUnconfirmed: 'Bổ sung chưa xác nhận tồn kho chỉ hủy bỏ bản ghi.',
        keep: 'Mục đã hủy bỏ không bị xóa mà vẫn hiện là «Đã hủy bỏ».',
        close: 'Đóng',
        confirm: 'Hủy bỏ mục',
        failed: 'Không hủy bỏ được. Hãy thử lại.',
      },
      saved: (kind: string, lot: string): string => `Đã đăng ký ${kind} cho ${lot}.`,
      cancelled: (kind: string, lot: string): string => `Đã hủy bỏ ${kind} của ${lot}.`,
    },
    done: {
      finalizedAt: 'Thời điểm quyết toán',
      finalizedBy: 'Người quyết toán',
      method: 'Cách quyết toán',
      linkMethod: 'Cách nối',
      by: { AUTO: 'Tự động', TRACKING: 'Liên kết', LEGACY: 'Đóng theo cách cũ' },
      byMethod: {
        MANUAL: 'Web quản trị',
        AUTO: 'Tự động',
        TRACKING: 'Liên kết',
        LEGACY: 'Đóng theo cách cũ',
      },
      unknown: 'Không xác định được',
    },
    dialog: {
      title: (workOrderNo: string): string => `Quyết toán vật tư ${workOrderNo}?`,
      summary: (method: string, lotCount: number, productionLots: string): string =>
        `${method}, nối ${String(lotCount)} LOT vật tư với LOT sản xuất ${productionLots}.`,
      noProductionLots: 'Không có LOT sản xuất nên không có LOT vật tư nào được nối.',
      nothingToLink: (productionLots: string): string =>
        `Không có LOT vật tư nào để nối với LOT sản xuất ${productionLots}.`,
      semi: (item: string): string =>
        `${item} là bán thành phẩm công đoạn trước nên được nối theo quét nạp.`,
      previewUnavailable: 'Không tải được xem trước nên không hiển thị được số LOT sẽ nối.',
      cancel: 'Hủy',
      confirm: 'Quyết toán vật tư',
    },
    success: (workOrderNo: string): string => `Đã quyết toán vật tư ${workOrderNo}.`,
    wipReconcile: {
      title: 'Đối chiếu bán thành phẩm',
      lead: 'Bán thành phẩm của công đoạn trước phải được nạp bằng sản lượng.',
      notReconciled: 'Không đối chiếu',
      columns: {
        source: 'Bán thành phẩm công đoạn trước',
        produced: 'Sản lượng',
        input: 'Nạp bán thành phẩm',
        shortage: 'Thiếu',
        actions: 'Xử lý',
      },
      sourceDetail: (itemName: string, operation: string, uom: string): string =>
        `${itemName}, công đoạn ${operation}, đơn vị ${uom}`,
      shortage: (qty: string): string => `Thiếu ${qty}`,
      match: 'Khớp',
      over: (qty: string): string => `Khớp (nạp +${qty})`,
      unconvertible: 'Có lượng nạp không đổi được đơn vị',
      notTarget: {
        legacy:
          'Lệnh này được phát theo cách cũ nên không đối chiếu lượng nạp bán thành phẩm. Khi quyết toán vật tư, bán thành phẩm công đoạn trước được nối theo thứ tự sản xuất.',
        tracking:
          'Lệnh liên kết hệ thống truy xuất không đối chiếu nạp bán thành phẩm, quyết toán vật tư luôn khi báo cáo đóng.',
      },
      blockerTitle: (qty: string): string => `Thiếu nạp bán thành phẩm ${qty}`,
      blockerDetail: (qty: string): string =>
        `Lượng nạp bán thành phẩm ít hơn sản lượng ${qty}. Hãy bổ sung bằng xác nhận nạp bán thành phẩm rồi quyết toán vật tư.`,
      confirmAction: 'Xác nhận nạp bán thành phẩm',
      dialog: {
        title: 'Xác nhận nạp bán thành phẩm',
        workOrder: 'Lệnh sản xuất',
        workOrderValue: (workOrderNo: string, process: string): string =>
          process === '' ? workOrderNo : `${workOrderNo}, công đoạn ${process}`,
        source: 'Bán thành phẩm',
        sourceValue: (item: string, operation: string): string =>
          `${item}, công đoạn trước ${operation}`,
        reconcile: 'Đối chiếu',
        reconcileValue: (produced: string, input: string, shortage: string): string =>
          `Sản lượng ${produced}, nạp bán thành phẩm ${input}, thiếu ${shortage}`,
        sort: 'Sắp xếp',
        sortDesc: 'Ngày sản xuất mới nhất',
        sortAsc: 'Cũ nhất',
        producedOn: 'Ngày sản xuất',
        producedOnAll: 'Tất cả',
        count: (count: number): string => `${String(count)} mục`,
        columns: {
          lot: 'LOT bán thành phẩm',
          producedOn: 'Ngày sản xuất',
          workOrder: 'W/O (kế hoạch SX)',
          remaining: 'Số lượng còn lại',
        },
        pickLot: (lotNo: string): string => `Chọn ${lotNo}`,
        loading: 'Đang tải ứng viên bán thành phẩm.',
        loadFailed: 'Không tải được ứng viên bán thành phẩm.',
        empty: 'Không có bán thành phẩm có thể nạp',
        emptyDay: (day: string): string =>
          `Không có bán thành phẩm sản xuất ngày ${day}. Bỏ trống ngày sản xuất để xem tất cả.`,
        truncated: 'Chỉ hiển thị tối đa 200 mục. Hãy thu hẹp theo ngày sản xuất.',
        pickFirst: 'Hãy chọn LOT bán thành phẩm.',
        qty: (uom: string): string => `Số lượng nạp (${uom})`,
        qtyHint: (remaining: string, shortage: string): string =>
          `Tối đa còn lại ${remaining}, thiếu ${shortage}`,
        over: (remaining: string): string => `Vượt quá số lượng còn lại (còn ${remaining})`,
        reason: 'Lý do',
        reasonHint: 'Chỉ đăng ký khi LOT này thực sự đã được nạp vào lệnh này. Tối đa 500 ký tự.',
        reasonTooLong: 'Lý do tối đa 500 ký tự.',
        reasonRequired: 'Hãy nhập lý do',
        nextNote: 'Sẽ xác nhận lại ở bước tiếp theo',
        cancel: 'Hủy',
        next: 'Tiếp',
      },
      recheck: {
        title: 'Đăng ký như thế này?',
        lot: 'LOT bán thành phẩm',
        producedOn: 'Ngày sản xuất, W/O',
        producedOnValue: (day: string, workOrderNo: string): string => `${day}, ${workOrderNo}`,
        qty: 'Số lượng nạp',
        qtyValue: (qty: string, before: string, after: string): string =>
          `${qty} (còn ${before} → ${after})`,
        shortage: 'Thiếu bán thành phẩm',
        shortageValue: (before: string, after: string): string => `${before} → ${after}`,
        reason: 'Lý do',
        irreversibleTitle: 'Đã đăng ký thì không hủy được.',
        irreversible:
          'Nếu nạp nhầm, phải điều chỉnh LOT bán thành phẩm đó ở màn hình tình trạng LOT, và phả hệ của lệnh này vẫn giữ lại.',
        back: 'Quay lại',
        submit: 'Đăng ký',
      },
      saved: (lotNo: string, qty: string): string =>
        `Đã đăng ký nạp bán thành phẩm ${lotNo} ${qty}.`,
      failed: 'Không đăng ký được nạp bán thành phẩm. Hãy thử lại.',
    },
    errors: {
      ALREADY_FINALIZED: 'Lệnh sản xuất này đã được quyết toán vật tư.',
      OPEN_SESSION_EXISTS: 'Còn phiên làm việc đang mở nên không thể quyết toán vật tư.',
      FINAL_CLOSE_BLOCKED:
        'Số lượng vật tư không khớp, còn LOT vật tư chưa xác nhận nạp liệu hoặc kho chưa nhận vật tư trả lại nên không thể quyết toán vật tư.',
      failed: 'Không quyết toán vật tư được. Hãy thử lại.',
    },
  },
};
