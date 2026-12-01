import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-02-05 W/O 마감·ERP 실적 송신.
 *
 * ⚠ **마감은 되돌릴 수 없다.** `confirm.irreversible` 이 그것을 마감 «전»에 말한다 — 무르게
 * 옮기면 확인 창이 형식이 된다.
 *
 * ⚠ **정정은 덮어쓰기가 아니라 덧쓰기다.** `immutable` 의 「원본을 지우거나 덮어쓰지 않는다」를
 * 빼면 정정이 원본을 없애는 일로 읽힌다.
 *
 * ⚠ **`상신`(`trình duyệt`)과 `승인`(`phê duyệt`)을 가른다** — 올리는 일과 판단하는 일이다.
 */
export const workOrderClose: Translated<typeof ko.workOrderClose> = {
  title: 'Đóng W/O · gửi kết quả sang ERP',
  breadcrumbRoot: 'Quản lý sản xuất',
  menuPath: 'Quản lý sản xuất › Đóng W/O · gửi kết quả sang ERP',
  detailSummary: {
    pane: 'Tóm tắt chi tiết đóng lệnh sản xuất',
    heading: 'Chi tiết đóng lệnh sản xuất',
    loading: 'Đang tải chi tiết đóng lệnh sản xuất.',
    selection: {
      title: 'Hãy chọn W/O để đóng.',
      description: 'Chọn một W/O trong danh sách ứng viên để xem tổng hợp chi tiết.',
    },
    groups: {
      order: 'Thông tin cơ bản của lệnh sản xuất',
      progress: 'Tóm tắt kết quả sản xuất',
      preIssuedLots: 'Tóm tắt LOT đã phát trước',
    },
    fields: {
      workOrderNo: 'Số W/O',
      orderQty: 'Số lượng lệnh',
      goodQty: 'Số lượng đạt',
      defectQty: 'Số lượng lỗi',
      holdQty: 'Số lượng tạm giữ',
      scrapQty: 'Số lượng phế liệu',
      reworkQty: 'Số lượng làm lại',
      achievementRate: 'Tỷ lệ đạt',
      varianceQty: 'Số lượng chênh lệch',
      shortfallQty: 'Số lượng thiếu',
      overageQty: 'Số lượng vượt',
      judgment: 'Đánh giá khi đóng',
      slotCount: 'Tất cả LOT phát trước',
      withResultCount: 'Có kết quả',
      withoutResultCount: 'Không có kết quả',
    },
    judgments: { UNDER: 'Thiếu', NORMAL: 'Bình thường', OVER: 'Vượt' },
    values: { notConfirmed: 'Chưa chốt', unitNotConfirmed: 'Chưa rõ đơn vị' },
    units: { percent: '%', count: 'mục' },
    empty: {
      progressTitle: 'Tổng hợp kết quả sản xuất chưa được chốt.',
      progressDescription: 'Khi tổng hợp được xác nhận sẽ hiện số lượng và đánh giá khi đóng.',
      preIssuedLotsTitle: 'Tổng hợp LOT phát trước chưa được chốt.',
      preIssuedLotsDescription: 'Khi tổng hợp được xác nhận sẽ hiện số suất.',
    },
  },
  candidateList: {
    pane: 'Danh sách lệnh sản xuất ứng viên đóng',
    fields: {
      workOrderNo: 'Số W/O',
      item: 'Mặt hàng',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      status: 'Trạng thái',
      quantity: 'Số lượng lệnh',
      goodQty: 'Đạt',
      achievementRate: 'Tỷ lệ đạt',
      judgment: 'Đánh giá',
    },
    actions: { select: (workOrderNo: string) => `Chọn ${workOrderNo}` },
    finalizeChips: { finalized: 'Đã chốt cuối', notFinalized: 'Chưa chốt cuối' },
    /* Ngắn hơn 「Chưa chốt cuối」 — cột trạng thái của danh sách hẹp (1440) không bị cuộn ngang che chip. */
    consumptionChips: {
      CONSUMPTION_MISMATCH: 'Lệch tiêu hao',
      INPUT_UNCONFIRMED: 'Chưa xác nhận nạp',
      WIP_INPUT_SHORTAGE: 'Thiếu nạp bán thành phẩm',
    },
    values: { missingItem: 'Không có tên hiển thị mặt hàng', unknown: '—' },
    loading: 'Đang tải danh sách lệnh sản xuất ứng viên đóng.',
    empty: {
      title: 'Không có lệnh sản xuất ứng viên đóng.',
      description: 'Hãy đổi điều kiện tra cứu rồi xem lại.',
      beyondTitle: 'Trang hiện tại không có lệnh sản xuất ứng viên đóng.',
      beyondDescription: 'Hãy về trang đầu hoặc trang trước rồi xem lại.',
    },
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
    pane: 'Danh sách lệnh sản xuất chưa chốt cuối',
    loading: 'Đang tải danh sách lệnh sản xuất chưa chốt cuối.',
    empty: {
      title: 'Không có lệnh sản xuất nào chưa chốt cuối.',
      description: 'Hãy đổi điều kiện tra cứu rồi xem lại.',
      beyondTitle: 'Trang hiện tại không có lệnh sản xuất chưa chốt cuối.',
      beyondDescription: 'Hãy về trang đầu hoặc trang trước rồi xem lại.',
    },
  },
  consumptionMismatchCandidateList: {
    pane: 'Danh sách lệnh sản xuất chờ chốt cuối · tiêu hao không khớp',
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
    productionOrder: 'P/O',
    plannedStartFrom: 'Từ ngày bắt đầu kế hoạch',
    plannedStartTo: 'Đến ngày bắt đầu kế hoạch',
    status: 'Trạng thái đóng',
    judgment: 'Đánh giá',
    closableStatuses: 'Đang làm hoặc tạm dừng',
    notFinalized: 'Chưa chốt cuối',
    consumptionMismatch: 'Chờ chốt cuối · tiêu hao không khớp',
    all: 'Tất cả',
    search: 'Tra cứu',
    reset: 'Đặt lại',
    chipJudgment: (value: string): string => `Đánh giá: ${value}`,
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
      'Sau khi đóng thì không hủy được việc đóng lệnh sản xuất. Nếu cần sửa kết quả, hãy xử lý sửa kết quả sản xuất.',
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
    heading: 'Trạng thái nhập hiện tại',
    loading: 'Đang xác nhận điều kiện nhập hiện tại.',
    complete: 'Các điều kiện nhập hiện tại đã đủ.',
    blockers: {
      STATUS_NOT_CLOSABLE:
        'Không thể đóng lệnh sản xuất này ở trạng thái hiện tại. Chỉ đóng được lệnh đang thực hiện, tạm dừng hoặc đã hoàn thành, hãy kiểm tra trạng thái trong danh sách.',
      OPEN_SESSION: 'Có phiên làm việc đang mở (kể cả đang tạm dừng) nên chưa đóng được.',
      REMAINDER_DISPOSITION_REQUIRED:
        'Vì thiếu so với chỉ thị nên phải chọn cách xử lý lượng còn lại mới đóng được. Hãy chọn «Chuyển sang kỳ sau» hoặc «Xóa bỏ» ở mục «Xử lý lượng còn lại» phía trên.',
      VARIANCE_REASON_REQUIRED:
        'Vì thiếu hoặc vượt so với chỉ thị nên phải chọn lý do chênh lệch mới đóng được. Hãy chọn ở mục «Lý do chênh lệch» phía trên.',
    },
  },
  input: {
    pane: 'Nhập khi đóng lệnh sản xuất',
    heading: 'Nhập khi đóng',
    classification: {
      label: 'Đánh giá số lượng',
      SHORTFALL: 'Thiếu',
      EXACT: 'Bình thường',
      OVERAGE: 'Vượt',
    },
    remainder: {
      legend: 'Xử lý lượng còn lại',
      CARRY_OVER: 'Chuyển sang kỳ sau',
      WRITE_OFF: 'Xóa bỏ',
      carryOverNote: (menuPath: string): string =>
        `W/O chuyển sang kỳ sau không được tạo tự động — hãy lập mới ở ${menuPath}.`,
    },
    reason: {
      label: 'Lý do chênh lệch',
      placeholder: 'Hãy chọn lý do.',
      empty:
        'Không có lý do chênh lệch nào để chọn nên chưa đóng được. Hãy nhờ quản trị hệ thống đăng ký lý do.',
      prefilled: 'Đây là lý do đã chọn khi đóng LOT. Có thể đổi.',
    },
    /** 소멸은 다른 전표를 만들지 않아 이유가 이 비고에만 남는다 — 그 사실을 그대로 옮긴다. */
    remarks: {
      label: 'Lý do xóa bỏ (ghi chú)',
      placeholder: 'Lý do xóa bỏ lượng còn lại',
      help: 'Xóa bỏ không tạo ra phiếu nào khác. Ghi lý do thì sẽ lưu làm ghi chú khi đóng.',
    },
  },
  outboundItems: {
    pane: 'Mục gửi sang ERP khi đóng lệnh sản xuất',
    heading: 'Mục gửi sang ERP',
    group: 'Tình trạng mục gửi sang ERP',
    /** 전역 설정이다 — 마감 한 건이 바꾸지 않는다는 사실과 어디서 바꾸는지를 함께 적는다. */
    lead: 'Đây là thiết lập gửi toàn hệ thống. Không kèm vào yêu cầu đóng, và muốn đổi thì đổi ở màn hình thiết lập liên kết.',
    state: {
      on: 'Gửi',
      off: 'Không gửi',
    },
    loading: 'Đang tải thiết lập mục gửi sang ERP.',
    empty: {
      title: 'Không có mục gửi sang ERP nào được thiết lập.',
      description: 'Hãy tải lại thiết lập để xem.',
    },
    lockedFallback: 'Mục gửi này không thay đổi được.',
    sendTiming: (note: string) => `Thời điểm gửi: ${note}`,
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
    lead: 'Kết quả của W/O này được gom theo ngày làm việc và ca. Ngày làm việc là ngày nhà máy khi ca bắt đầu (ca đêm tính vào ngày trước), số lượng đã phản ánh các lần sửa.',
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
      web: 'Web quản lý',
    },
  },
  /**
   * Chốt cuối (tính năng 017 · 020). ⚠ 「최종 마감」 = `chốt cuối`, 「마감」 = `đóng` — hai việc khác nhau, không gộp.
   * 020: 「기대 소모」 = `tiêu hao dự kiến`, 「실제 소모」 = `tiêu hao thực tế`, 「현장 반납」 = `trả tại xưởng`,
   * 「사용 후 폐기」 = `hủy sau sử dụng`, 「채움」 = `bổ sung`, 「투입 확인」 = `xác nhận nạp liệu`.
   * ⚠ `hủy` 는 폐기에만 쓴다(재고 폐기 `disposal-issue`·처분 `disposition-decision` 과 같다). 기록 취소는 `hủy bỏ`
   * (처분 판정의 취소와 같다), 폐기 칸이 있는 대화의 닫기 단추는 `Quay lại`(입하 차이·단말 등록 대화와 같다).
   */
  finalClose: {
    pane: 'Chốt cuối',
    loading: 'Đang tải xem trước chốt cuối.',
    loadFailed: 'Không tải được xem trước chốt cuối. Hãy bấm thử lại.',
    chips: {
      notFinalized: 'Chưa chốt cuối',
      finalized: 'Đã chốt cuối',
      notReconciled: 'Không đối chiếu',
      scanProcess: 'Công đoạn quét nạp vật tư',
    },
    lead: 'Sau khi chốt cuối, không thể sửa lệnh sản xuất này nữa và LOT vật tư sẽ được nối với LOT sản xuất. Không thể hoàn tác.',
    reconcileLead:
      'Mỗi vật tư, lượng tiêu hao dự kiến tính theo sản lượng phải bằng lượng tiêu hao thực tế (xuất − trả − hủy sau sử dụng + bổ sung) mới chốt cuối được. Sau khi chốt cuối, không thể sửa lệnh này nữa và LOT vật tư được nối với LOT sản xuất theo thứ tự xuất kho.',
    columns: {
      material: 'Vật tư',
      expected: 'Dự kiến',
      issued: 'Xuất kho',
      returned: 'Trả lại',
      scrapped: 'Hủy',
      filled: 'Bổ sung',
      actual: 'Thực tế',
      diff: 'Chênh lệch',
    },
    lotColumns: {
      lot: 'LOT vật tư',
      issued: 'Xuất kho',
      fieldReturn: 'Trả tại xưởng',
      warehouseReturn: 'Trả về kho',
      scrapped: 'Hủy',
      remaining: 'Còn lại',
      input: 'Nạp liệu',
      actions: 'Xử lý',
    },
    unit: (uom: string): string => `Đơn vị ${uom}`,
    judgements: {
      MATCH: 'Khớp',
      SURPLUS: (qty: string): string => `Dư ${qty}`,
      SHORTAGE: (qty: string): string => `Thiếu ${qty}`,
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
      mismatchTitle: 'Số lượng vật tư không khớp với sản lượng',
      mismatchDetail: 'Hãy trả lại hoặc hủy sau sử dụng phần dư, bổ sung phần thiếu rồi chốt cuối.',
      unconvertible: (item: string): string =>
        `${item} — Không quy đổi được đơn vị BOM sang đơn vị tồn kho. Hãy đăng ký quy đổi đơn vị mặt hàng rồi chốt cuối.`,
      inputTitle: 'Có LOT vật tư chưa xác nhận nạp liệu',
      inputDetail: (lotNos: string): string =>
        lotNos === ''
          ? 'Nếu không dùng hãy trả lại/hủy, nếu đã dùng hãy xác nhận nạp liệu.'
          : `Nếu không dùng hãy trả lại/hủy, nếu đã dùng hãy xác nhận nạp liệu. (${lotNos})`,
    },
    notTarget: {
      legacy:
        'Lệnh sản xuất này được triển khai trước bản 020 nên không đối chiếu tiêu hao — chốt cuối như hiện nay.',
      tracking:
        'Lệnh sản xuất liên kết hệ thống truy xuất không đối chiếu tiêu hao — chốt cuối luôn khi báo cáo đóng.',
    },
    auto: (days: number, date: string): string =>
      `Sau ${String(days)} ngày kể từ khi đóng trên POP (cài đặt nhà máy), hệ thống sẽ tự động chốt cuối vào ${date}.`,
    autoDateOnly: (date: string): string => `Hệ thống sẽ tự động chốt cuối vào ${date}.`,
    autoBlocked: (date: string): string =>
      `Nếu tiêu hao không khớp, lần chốt cuối tự động ngày ${date} cũng sẽ bỏ qua lệnh này.`,
    autoBlockedWip: (date: string): string =>
      `Nếu tiêu hao không khớp hoặc thiếu nạp bán thành phẩm, lần chốt cuối tự động ngày ${date} cũng sẽ bỏ qua lệnh này.`,
    blockers: {
      pendingCorrection: (count: number): string =>
        `Có ${String(count)} yêu cầu sửa sản lượng đang chờ phê duyệt — hãy phê duyệt hoặc từ chối rồi mới chốt cuối.`,
      openSession: (count: number): string =>
        `Còn ${String(count)} phiên làm việc đang mở (kể cả tạm dừng) nên không thể chốt cuối. Hãy kết thúc phiên trên máy đó rồi kiểm tra lại.`,
    },
    action: 'Chốt cuối',
    noPermission: 'Bạn không có quyền chốt cuối. Hãy liên hệ quản trị viên.',
    rowActions: {
      fieldReturn: 'Trả tại xưởng',
      scrap: 'Hủy sau sử dụng',
      inputConfirm: 'Xác nhận nạp',
      fill: (qty: string): string => `Bổ sung ${qty}`,
      on: (action: string, target: string): string => `${action} ${target}`,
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
      },
      empty: 'Chưa có mục điều chỉnh nào.',
      cancelled: 'Đã hủy bỏ',
      stockPosted: 'Đã trừ tồn kho',
      stockPostedAt: (location: string): string => `Đã trừ tồn kho · ${location}`,
      stockUnconfirmed: 'Chưa xác nhận tồn kho',
      pop: (terminal: string, worker: string): string =>
        worker === '' ? `POP ${terminal}` : `POP ${terminal} · ${worker}`,
      createdBy: (at: string, by: string): string => (by === '' ? at : `${at} · ${by}`),
      cancel: 'Hủy bỏ',
      cancelOf: (kind: string, lot: string): string => `Hủy bỏ mục ${kind} ${lot}`,
      note: 'Trả tại xưởng đăng ký trên POP cũng hiện ở đây. Nhập trả về kho chỉ hiện ở cột 「Trả về kho」 của bảng LOT.',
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
        lotHint: 'Quét hoặc nhập số LOT. Chỉ LOT cùng vật tư.',
        lotFind: 'Kiểm tra LOT',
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
          `${lot} có thể dùng ${available}, bổ sung ${qty}. Khi đăng ký, tồn kho không bị trừ (kể cả phần đang có) và chỉ lưu với trạng thái 「Chưa xác nhận tồn kho」.`,
        detailUnknown: (lot: string, qty: string): string =>
          `${lot} bổ sung ${qty}. Khi đăng ký, tồn kho không bị trừ (kể cả phần đang có) và chỉ lưu với trạng thái 「Chưa xác nhận tồn kho」.`,
        cancel: 'Quay lại',
        confirm: 'Đăng ký',
      },
      cancelRecord: {
        title: (kind: string): string => `Hủy bỏ mục ${kind}?`,
        fillPosted: (qty: string): string =>
          `Hoàn lại ${qty} tồn kho đã trừ (ghi hoàn theo ngày nghiệp vụ gốc).`,
        fillUnconfirmed: 'Bổ sung chưa xác nhận tồn kho chỉ hủy bỏ bản ghi.',
        keep: 'Mục đã hủy bỏ không bị xóa mà vẫn hiện là 「Đã hủy bỏ」.',
        close: 'Đóng',
        confirm: 'Hủy bỏ mục',
        failed: 'Không hủy bỏ được. Hãy thử lại.',
      },
      saved: (kind: string, lot: string): string => `Đã đăng ký ${kind} cho ${lot}.`,
      cancelled: (kind: string, lot: string): string => `Đã hủy bỏ ${kind} của ${lot}.`,
    },
    done: {
      finalizedAt: 'Thời điểm chốt cuối',
      finalizedBy: 'Người chốt cuối',
      method: 'Cách',
      by: { AUTO: 'Tự động', TRACKING: 'Liên kết', LEGACY: 'Đóng trước khi triển khai' },
      byMethod: {
        MANUAL: 'Web quản lý',
        AUTO: 'Tự động',
        TRACKING: 'Liên kết',
        LEGACY: 'Đóng trước khi triển khai',
      },
      unknown: 'Không xác định được',
      note: (method: string): string =>
        `Cách ghép: ${method} · độ chính xác ước tính. Xem tại màn hình truy xuất (W-02-13 · W-02-14).`,
      after:
        'Sau khi chốt cuối không nhận nạp liệu, sản lượng, sửa sản lượng, lỗi nữa. Hàng trả lại muộn vẫn nhận nhưng không gắn vào lệnh này.',
    },
    dialog: {
      title: (workOrderNo: string): string => `Chốt cuối ${workOrderNo}?`,
      alsoClose: 'Đồng thời đóng lệnh sản xuất.',
      summary: (method: string, lotCount: number, productionLots: string): string =>
        `${method}, nối ${String(lotCount)} LOT vật tư với LOT sản xuất ${productionLots}.`,
      noProductionLots: 'Không có LOT sản xuất nên không có LOT vật tư nào được nối.',
      nothingToLink: (productionLots: string): string =>
        `Không có LOT vật tư nào để nối với LOT sản xuất ${productionLots}.`,
      semi: (item: string): string =>
        `${item} là bán thành phẩm công đoạn trước nên được nối theo quét nạp.`,
      previewUnavailable: 'Không tải được xem trước nên không hiển thị được số LOT sẽ nối.',
      cancel: 'Hủy',
      confirm: 'Chốt cuối',
    },
    success: (workOrderNo: string): string => `Đã chốt cuối ${workOrderNo}.`,
    closeAndFinalize: 'Đóng và chốt cuối',
    closeAndFinalizeBlocked:
      'Đối chiếu không khớp nên không thể 「Đóng và chốt cuối」. Vẫn đóng lệnh sản xuất được; sau khi đóng, hãy điều chỉnh ở phần chốt cuối.',
    closeAndFinalizeNote: 'Sau khi chốt cuối, không thể sửa lệnh sản xuất này nữa.',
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
          'Lệnh này được phát trước khi có đối chiếu bán thành phẩm nên không đối chiếu lượng nạp — khi chốt cuối, bán thành phẩm công đoạn trước được nối theo thứ tự sản xuất.',
        tracking:
          'Lệnh liên kết hệ thống truy xuất không đối chiếu nạp bán thành phẩm — chốt cuối luôn khi báo cáo đóng.',
      },
      blockerTitle: (qty: string): string => `Thiếu nạp bán thành phẩm ${qty}`,
      blockerDetail: (qty: string): string =>
        `Lượng nạp bán thành phẩm ít hơn sản lượng ${qty}. Hãy bổ sung bằng xác nhận nạp bán thành phẩm rồi chốt cuối.`,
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
      ALREADY_FINALIZED: 'Lệnh sản xuất này đã được chốt cuối.',
      APPROVAL_IN_PROGRESS:
        'Có yêu cầu sửa sản lượng đang chờ phê duyệt — hãy phê duyệt hoặc từ chối rồi mới chốt cuối.',
      OPEN_SESSION_EXISTS: 'Còn phiên làm việc đang mở nên không thể chốt cuối.',
      FINAL_CLOSE_BLOCKED:
        'Số lượng vật tư không khớp với sản lượng hoặc còn LOT vật tư chưa xác nhận nạp liệu nên không thể chốt cuối.',
      failed: 'Không chốt cuối được. Hãy thử lại.',
    },
  },
  correction: {
    pane: 'Sửa kết quả sản xuất',
    heading: (workOrderNo: string) => `Danh sách kết quả — ${workOrderNo}`,
    selection: {
      title: 'Hãy chọn W/O đã đóng.',
      description: 'Chọn một lệnh sản xuất đã đóng để xem kết quả sản xuất đã đăng ký.',
    },
    loading: 'Đang tải kết quả sản xuất.',
    loadFailed: 'Không tải được kết quả sản xuất.',
    truncated: 'Chỉ tải được một phần danh sách kết quả nên chưa bắt đầu sửa được.',
    workersUnavailable:
      'Không xác nhận được tên hiển thị người đăng ký nên một số dòng hiện là chưa rõ.',
    reasonUnavailable: 'Không xác nhận được danh sách lý do sửa nên không lưu được.',
    empty: {
      title: 'Không có kết quả sản xuất nào được đăng ký.',
      description: 'Không có kết quả gốc nào để sửa.',
    },
    fields: {
      sequence: 'Số thứ tự',
      occurredAt: 'Thời điểm phát sinh',
      goodQty: 'Đạt',
      defectQty: 'Lỗi',
      holdQty: 'Tạm giữ',
      scrapQty: 'Phế liệu',
      reworkQty: 'Làm lại',
      worker: 'Người đăng ký',
      relation: 'Quan hệ sửa',
      reason: 'Lý do sửa',
      note: 'Ghi chú',
    },
    placeholders: {
      goodQty: 'Hãy nhập số lượng đạt',
      defectQty: 'Hãy nhập số lượng lỗi',
      holdQty: 'Hãy nhập số lượng tạm giữ',
      scrapQty: 'Hãy nhập số lượng phế liệu',
      reworkQty: 'Hãy nhập số lượng làm lại',
      reason: 'Hãy chọn lý do sửa',
      note: 'Hãy nhập ghi chú',
    },
    values: {
      original: 'Bản gốc',
      correctionOf: (sequence: number | null) =>
        sequence === null ? 'Kết quả sửa' : `Sửa số thứ tự ${String(sequence)}`,
      unknownWorker: 'Chưa rõ người đăng ký',
    },
    actions: {
      select: (sequence: number) => `Chọn kết quả số thứ tự ${String(sequence)}`,
      correct: 'Sửa',
      cancel: 'Hủy',
      save: 'Lưu bản sửa',
      requestApproval: 'Trình duyệt',
    },
    immutable:
      'Kết quả sửa cũng được thêm vào cùng danh sách. Kết quả gốc không bị xóa hay ghi đè.',
    finalizedLocked: 'Lệnh sản xuất đã chốt cuối nên không thể sửa sản lượng.',
    errors: {
      quantity: 'Hãy nhập số lượng từ 0 trở lên.',
      reasonRequired: 'Hãy chọn lý do sửa.',
    },
    dialog: {
      title: (workOrderNo: string, sequence: number) =>
        `Nhập bản sửa — ${workOrderNo} số thứ tự ${String(sequence)}`,
    },
    saved: 'Đã thêm kết quả sửa.',
    approval: {
      title: 'Trình duyệt phê duyệt sửa kết quả sản xuất',
      required:
        'Bản sửa này cần được phê duyệt. Hãy ghi lý do thay đổi để người phê duyệt có thể phán đoán.',
      reason: 'Lý do trình duyệt',
      reasonHint: 'Hãy ghi cụ thể sửa cái gì và sửa bao nhiêu.',
      reasonRequired: 'Hãy nhập lý do trình duyệt.',
      submitted:
        'Đã trình yêu cầu phê duyệt. Sau khi được duyệt, hãy nhập lại nội dung sửa rồi lưu.',
    },
  },
};
