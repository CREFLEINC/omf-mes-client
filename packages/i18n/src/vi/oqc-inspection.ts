import type { ko } from '../ko';
import type { Translated } from './translated';

export const oqcInspection: Translated<typeof ko.oqcInspection> = {
  title: 'OQC (kiểm tra xuất hàng) tra cứu · đánh giá',
  kind: { label: 'Phân loại', inspection: 'Kiểm tra OQC', request: 'Yêu cầu đánh giá' },
  breadcrumbRoot: 'Chất lượng',

  queue: {
    heading: 'Đối tượng kiểm tra',
    columns: {
      inspectionRequestNo: 'Số yêu cầu',
      itemId: 'Mặt hàng',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      targetQty: 'Số lượng kiểm tra',
      statusCode: 'Trạng thái',
    },
    requestedAtColumn: 'Thời điểm yêu cầu',
    serialColumn: 'Số serial',
    targetQtyColumn: 'SL kiểm tra',
    serialUnregistered: 'Chưa đăng ký',
    targetTypes: {
      SHIPMENT_REQUEST: 'Yêu cầu xuất hàng',
    } as Readonly<Record<string, string>>,
    target: (typeLabel: string, targetId: number): string => `${typeLabel} #${String(targetId)}`,
    targetId: (targetId: number): string => `Đối tượng ${String(targetId)}`,
    emptyValue: '—',
    openRow: (inspectionRequestNo: string): string => `Mở yêu cầu kiểm tra ${inspectionRequestNo}`,
    caption: 'Danh sách đối tượng kiểm tra xuất hàng',
    empty: 'Không tìm thấy yêu cầu kiểm tra nào.',
    emptyHint: 'Hãy thay đổi điều kiện tìm kiếm hoặc đặt lại bộ lọc.',
    unavailable: 'Không hiển thị được danh sách.',
    loading: 'Đang tải các yêu cầu kiểm tra.',
  },

  filters: {
    item: 'Mặt hàng',
    itemPlaceholder: 'Chọn mặt hàng',
    itemPick: 'Chọn',
    itemClear: 'Xóa điều kiện mặt hàng',
    all: 'Tất cả',
    keyword: 'Tìm số yêu cầu',
    keywordPlaceholder: 'Nhập số yêu cầu',
    pendingOnly: 'Chỉ xem mục chờ và đang làm',
    apply: 'Tra cứu',
    reset: 'Đặt lại',
  },

  status: {
    requested: 'Chờ',
    inProgress: 'Đang làm',
    completed: 'Xong',
    skipped: 'Bỏ qua',
    skippedDefault: 'Bỏ qua',
    cancelled: 'Đã hủy',
  },

  detail: {
    paneLabel: 'Đối tượng đánh giá',
    backToList: '← Danh sách',
    sectionTitle: 'Thông tin kiểm tra cơ bản',
    historyCount: (count: number): string => `${String(count)} mục`,
    historyTitle: 'Lịch sử xử lý kiểm tra',
    inspectionTypeNames: { OQC: 'Kiểm tra xuất hàng' } as Readonly<Record<string, string>>,
    heading: 'Thông tin đối tượng',
    loading: 'Đang tải yêu cầu.',
    fields: {
      inspectionRequestNo: 'Số yêu cầu',
      inspectionTypeCode: 'Loại kiểm tra',
      target: 'Đối tượng',
      lotId: 'LOT đối tượng',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      targetQty: 'Số lượng kiểm tra',
      inspectionPlanVersionId: 'Tiêu chuẩn áp dụng',
      requestedAt: 'Ngày giờ yêu cầu',
    },
    noPlanVersion: 'Không có tiêu chuẩn',
    serialNo: 'Số serial',
    unregistered: 'Chưa đăng ký',
    more: (first: string, rest: number): string => `${first} và ${String(rest)} mục khác`,
  },

  result: {
    heading: 'Nhập đánh giá',
    round: (round: number): string => `Lượt ${round}`,
    reinspectRound: 'Lượt mới (kiểm tra lại)',
    loading: 'Đang tải kết quả kiểm tra.',
    draftElsewhere:
      'Lượt này đang được soạn ở nơi khác nên màn hình này không sửa được. Muốn đánh giá lại thì thêm lượt kiểm tra lại.',
    fields: {
      inspectedQty: 'Số lượng kiểm tra',
      accepted: 'Số lượng đạt',
      rejected: 'Số lượng không đạt',
      held: 'Số lượng tạm giữ',
    },
    sum: 'Đã nhập',
    remaining: 'Chưa nhập',
    overBy: (over: string): string => `Vượt ${over}`,
    progressLabel: 'Tổng đã nhập so với số lượng kiểm tra',
    sectionTitle: 'Nhập số lượng kiểm tra',
    entryTabs: { lot: 'Kiểm tra theo LOT', serial: 'Kiểm tra theo serial' },
    mergedSectionTitle: 'Số lượng kiểm tra · Đánh giá',
    quantityBox: 'Số lượng kiểm tra',
    judgmentBox: 'Đánh giá tổng hợp',
    autoResult: 'Kết quả tự động đánh giá',
    autoResultHint: 'Nhập số lượng · hạng mục kiểm tra rồi xem kết quả đánh giá.',
    draftSave: 'Lưu tạm',
    draftSaved: 'Đã lưu tạm.',
    draftBlockedBySerials:
      'Không thể lưu tạm kết quả kiểm tra theo serial. Hãy lưu bằng xác nhận đánh giá.',
    confirmBlockedByXrf:
      'Với hạng mục XRF, hãy nhập đủ giá trị các nguyên tố hoặc để trống tất cả.',
    judgmentSectionTitle: 'Đánh giá',
    saveNote: 'Sau khi xác nhận đánh giá sẽ không thể sửa.',
    saveNoteWithUnjudged: (count: number): string =>
      `${String(count)} hạng mục chưa đánh giá sẽ không được lưu. Sau khi xác nhận đánh giá sẽ không thể sửa.`,
    over: (over: string): string => `Nhiều hơn số lượng kiểm tra ${over}.`,
    quantityInvalid: 'Số lượng phải từ 0 trở lên và tối đa sáu chữ số thập phân.',

    judgment: 'Đánh giá cuối cùng',
    judgmentPlaceholder: 'Hãy chọn đánh giá',
    rejectionReason: 'Lý do không đạt (tùy chọn)',
    rejectionReasonPlaceholder: 'Nhập lý do không đạt',
    judgmentUnavailable:
      'Danh sách giá trị đánh giá vẫn chưa được chuẩn bị. Hãy hỏi người phụ trách.',
    judgmentUnknown: (code: string): string =>
      `Đánh giá đã lưu (${code}) không có trong danh sách.`,

    save: 'Xác nhận đánh giá',
    saving: 'Đang lưu',
    saved: 'Đã xác nhận đánh giá.',
    saveBlockedByInvalid: 'Sửa xong các ô số lượng thì mới lưu được.',
    blockedByConfirmed: 'Lưu đánh giá — đây là lượt đã chốt. Hãy thêm lượt mới bằng kiểm tra lại.',
    blockedByDraftElsewhere:
      'Lưu đánh giá — đây là lượt đang được soạn ở nơi khác. Hãy thêm lượt mới bằng kiểm tra lại.',
    blockedByTotals: 'Tổng số lượng phải khớp với số lượng kiểm tra.',
    blockedByJudgmentOptions:
      'Lưu đánh giá — danh sách giá trị đánh giá chưa sẵn sàng nên không lưu được. Hãy hỏi người phụ trách.',
    blockedByJudgment: 'Vui lòng chọn đánh giá cuối cùng.',
    judgmentChange: {
      basis: (acceptanceNumber: number): string =>
        `Tự động đánh giá theo số chấp nhận ${String(acceptanceNumber)}`,
      expected: (judgment: string): string => `Đánh giá tự động: ${judgment}`,
      reason: 'Lý do thay đổi đánh giá',
      reasonPlaceholder: 'Hãy nhập lý do thay đổi đánh giá',
      required:
        'Lưu đánh giá — đánh giá khác với đánh giá tự động phải nhập lý do thay đổi thì mới lưu được.',
      reasonMissing: 'Hãy nhập lý do thay đổi đánh giá.',
      recorded: (reason: string): string => `Lý do thay đổi đánh giá: ${reason}`,
      recordedOf: (seqNo: number, reason: string): string =>
        `Lý do thay đổi đánh giá của kết quả ${String(seqNo)}: ${reason}`,
    },

    reinspect: 'Thêm lượt kiểm tra lại',
    reinspectCancel: 'Thôi không kiểm tra lại',
    reinspectNote:
      'Nhập số lượng và đánh giá rồi lưu thì một lượt mới được tạo. Lượt trước vẫn được giữ nguyên.',
  },

  transition: {
    title: 'Chốt xong thì trạng thái LOT sẽ đổi',
    directionRelease:
      "Chốt xong thì LOT này chuyển sang trạng thái 'Bình thường' (khi không còn tạm giữ khác).",
    directionHold: "Chốt xong thì LOT này chuyển sang trạng thái 'Lỗi'.",
    directionPending: "Chốt xong thì LOT này chuyển sang trạng thái 'Chờ kiểm tra'.",
    pickedDirectionRelease: 'Chốt xong thì LOT này được gỡ sang trạng thái xuất hàng được.',
    pickedDirectionHold:
      'Chốt xong thì các LOT mà lệnh xuất hàng này đã lấy (picking) sẽ chuyển sang trạng thái lỗi.',
    pickedDirectionPending:
      'Tạm giữ không thay đổi trạng thái LOT. Lệnh xuất hàng này không xuất được cho đến khi đánh giá xong.',
    directionUnknown: 'Chốt xong thì trạng thái LOT sẽ đổi.',
    pickingImpact: 'Các lượt lấy hàng đang làm dở dùng LOT này cũng bị chặn theo.',
    guide: {
      title: 'Hướng dẫn chốt đánh giá',
      irreversible: 'Sau khi chốt thì không sửa được đánh giá.',
      irreversibleHint: 'Nếu cần thay đổi, hãy tiến hành kiểm tra lại.',
    },
  },

  confirm: {
    confirm: 'Xác nhận đánh giá',
    applyPicking: 'Việc soạn hàng đang thực hiện của LOT này sẽ kết thúc.',
    applyPickedNotReturned: 'Số lượng đã soạn sẽ không được thu hồi.',
  },

  history: {
    heading: 'Lịch sử các lượt',
    quantities: (accepted: string, rejected: string, held: string): string =>
      `Đạt ${accepted} · Không đạt ${rejected} · Tạm giữ ${held}`,
    confirmedAt: (at: string): string => `Chốt ${at}`,
    notConfirmed: 'Chưa chốt',
    noJudgment: 'Không có đánh giá',
  },

  pageNav: {
    label: 'Chuyển trang danh sách đối tượng kiểm tra',
    range: (start: number, end: number, total: number): string =>
      `${start}–${end} / Tổng ${total} mục`,
    totalOnly: (total: number): string => `Tổng ${total} mục`,
    previous: 'Trước',
    next: 'Sau',
    beyondLast: 'Trang này không có kết quả. Hãy quay về các trang trước.',
    toFirstPage: 'Về trang đầu',
  },

  lotJudgment: {
    reasonHelp: (judgment: string): string => `Cần khi đánh giá trước là ${judgment}`,
    workerMissing:
      'Tài khoản này chưa liên kết công nhân hiện trường nên không thể lưu phán định. Hãy liên kết công nhân tại mục Người dùng.',
    reasonRequired: 'Hãy chọn lý do kiểm tra lại.',
    defective:
      'LOT Không đạt có thể kiểm tra lại sau khi đến kho sửa lại. LOT đã hủy không thể kiểm tra lại.',
  },

  save: {
    duplicateRound: 'Cùng lượt đó đã được lưu rồi. Hãy tải nội dung mới nhất rồi kiểm tra.',
    invalidState: 'Đánh giá không sửa được — hãy tiến hành bằng kiểm tra lại.',
  },

  serials: {
    openByScanNotFound: 'Số serial hoặc số LOT chưa được đăng ký.',
    judge: {
      heading: 'Kết quả kiểm tra theo serial',
      inspected: (count: number): string => `Đã kiểm ${String(count)}`,
      accepted: (count: number): string => `Đạt ${String(count)}`,
      rejected: (count: number): string => `Không đạt ${String(count)}`,
      scanLabel: 'Quét số serial',
      scanHint: 'Quét xong sẽ được thêm vào bảng bên dưới.',
      scanPlaceholder: 'Quét hoặc nhập số serial',
      notFound: 'Số serial chưa được đăng ký.',
      columns: {
        serialNo: 'Số serial',
        lotNo: 'LOT',
        previous: 'Kết quả kiểm tra trước',
        judgment: 'Đánh giá',
      },
      emptyTitle: 'Chưa có serial kiểm tra nào.',
      emptyDescription: 'Hãy quét hoặc nhập số serial ở phía trên.',
    },
    scanLabel: 'Quét serial',
    scanPlaceholder: 'Quét hoặc nhập số serial rồi nhấn Enter',
    scanning: 'Đang kiểm tra serial…',
    heading: 'Serial đã kiểm tra',
    help: 'Quét serial đã kiểm tra và chọn OK/NG. Lưu cùng với đánh giá và ghi thành hồ sơ kiểm tra xuất hàng theo từng serial.',
    notFound: (serialNo: string): string => `Không có số serial: ${serialNo}`,
    noPickedRequest: 'Không có yêu cầu OQC cho LOT của serial này.',
    noPickedLotRequest: 'Không có yêu cầu OQC cho LOT này.',
    pqcPending: 'LOT chưa hoàn tất đánh giá PQC. Hãy quét lại sau khi hoàn tất đánh giá.',
    completedRequest: (requestNo: string): string => `${requestNo} (đã hoàn thành, kiểm tra lại)`,
    pickRequest: 'Có nhiều yêu cầu OQC đã lấy hàng LOT của serial này. Hãy chọn yêu cầu cần mở.',
    pickLotRequest: 'Có nhiều yêu cầu OQC đã lấy hàng LOT này. Hãy chọn yêu cầu cần mở.',
    duplicate: (serialNo: string): string => `Serial đã có trong danh sách: ${serialNo}`,
    otherItem: (serialNo: string): string =>
      `Serial ${serialNo} không thuộc mã hàng của yêu cầu này.`,
    notPicked: (serialNo: string): string =>
      `LOT của serial ${serialNo} không phải LOT mà lệnh xuất hàng này đã lấy hàng.`,
    lookupFailed: 'Không kiểm tra được serial. Hãy quét lại.',
    columns: { serialNo: 'Serial', lotNo: 'LOT', previous: 'Ghi trước', judgment: 'Đánh giá' },
    previous: (first: string, final: string): string => `Lần 1 ${first} → Cuối ${final}`,
    firstOkLocked: 'Lần 1 OK — không đổi sang NG được',
    remove: 'Bỏ',
    ok: 'OK',
    ng: 'NG',
    empty: 'Chưa quét serial nào. Cũng có thể chỉ lưu đánh giá LOT mà không có serial.',
    tooMany: 'Số serial đã kiểm tra nhiều hơn số lượng kiểm tra.',
    tooManyNg: 'Số serial NG nhiều hơn số lượng không đạt. Hãy kiểm tra số lượng không đạt.',
    count: (total: number, ng: number): string => `${total} serial, NG ${ng}`,
    recordHeading: 'Lịch sử kiểm tra xuất hàng theo serial',
    recordTab: 'Lịch sử kiểm tra theo serial',
    recordEmpty: 'Chưa có lịch sử kiểm tra xuất hàng.',
    recordEmptyDescription: 'Khi có kết quả kiểm tra, lịch sử sẽ hiển thị tại đây.',
    recordCount: (count: number): string => `${String(count)} mục`,
    recordLoading: 'Đang tải kiểm tra xuất hàng theo serial.',
    recordFailed: 'Không tải được kiểm tra xuất hàng theo serial.',
    recordColumns: {
      serialNo: 'Số serial',
      lotNo: 'LOT',
      first: 'Đánh giá lần đầu',
      final: 'Đánh giá cuối',
      round: 'Lượt kiểm tra',
      inspector: 'Người kiểm tra',
      inspectedAt: 'Thời điểm kiểm tra',
    },
    round: (round: number): string => `Lượt ${round}`,
  },
  shipment: {
    queue: {
      pickedLotsColumn: 'LOT đã lấy',
      judgmentColumn: 'Đánh giá LOT',
      pickedLots: (count: number): string => `${String(count)} LOT`,
      noLots: 'Không có',
    },
    overview: {
      notInspected: (count: number): string => `${String(count)} chưa kiểm tra`,
      rejected: (count: number): string => `${String(count)} không đạt`,
      held: (count: number): string => `${String(count)} giữ lại`,
      allAccepted: 'Đạt',
      none: 'Chưa có LOT',
      skipped: 'Bỏ qua',
    },
    judgments: {
      ACCEPTED: 'Đạt',
      REJECTED: 'Không đạt',
      HELD: 'Giữ lại',
      NOT_INSPECTED: 'Chưa kiểm tra',
      SKIPPED: 'Bỏ qua (thông qua)',
    },
    facts: {
      shipmentRequest: 'Phiếu chỉ thị xuất hàng',
      customer: 'Khách hàng',
      shipTo: 'Nơi giao',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      targetPicked: 'Mục tiêu / Đã lấy',
      inspectionType: 'Loại kiểm tra',
      inspectionTypeValue: 'Kiểm tra xuất hàng',
      plan: 'Tiêu chuẩn áp dụng',
      requestedAt: 'Thời điểm yêu cầu',
      request: 'Số yêu cầu',
    },
    targetPicked: (target: string, picked: string, uom: string): string =>
      `${target} / ${picked} ${uom}`,
    over: (qty: string): string => `Vượt ${qty}`,
    note: 'Đánh giá được xác nhận khi «Hoàn tất xuất hàng» trên POP. Không có nút xác nhận. Trước đó vẫn có thể thêm hoặc sửa kết quả, và kết quả cuối cùng liên kết với mỗi LOT là đánh giá của LOT đó.',
    skipped: 'Yêu cầu này đã đóng do bỏ qua OQC.',
    skippedMore:
      'Mọi LOT đã lấy được coi là thông qua, kể cả LOT lấy sau khi bỏ qua (bao gồm LOT thay thế).',
    completed: 'Đánh giá đã được xác nhận khi hoàn tất xuất hàng. Không thể thêm hoặc sửa kết quả.',
    lots: {
      title: 'LOT đã lấy',
      count: (count: number): string => `(${String(count)})`,
      total: (qty: string): string => `Tổng ${qty}`,
      heading: (count: number): string => `${String(count)} LOT đã lấy`,
      columns: {
        lotNo: 'Số LOT',
        qty: 'SL đã lấy',
        portions: 'Kho · Vị trí',
        judgment: 'Đánh giá',
        applied: 'Lần áp dụng',
      },
      applied: (seqNo: number): string => `Lần ${String(seqNo)}`,
      appliedNone: 'Không có',
      appliedLotOqc: 'OQC kho sản xuất',
      replaceHint: 'Có thể [Thay thế] trên PDA',
      replaced: 'Đã thay thế',
      replacedLine: (
        judgment: string,
        at: string,
        worker: string,
        nonconformanceNo: string | null,
      ): string =>
        `${judgment} · Thay thế trên PDA ${at} ${worker}${nonconformanceNo === null ? '' : ` · Không phù hợp ${nonconformanceNo}`}`,
      replacedFallback: 'Đã thay thế trên PDA nên không còn là đối tượng đánh giá.',
      portion: (warehouse: string, location: string | null, qty: string): string =>
        location === null ? `${warehouse} ${qty}` : `${warehouse} ${location} ${qty}`,
      emptyTitle: 'Chưa có LOT nào được lấy.',
      emptyDescription: [
        'Khi quét LOT ở [Lấy hàng thành phẩm] trên PDA, LOT sẽ hiện trong danh sách này.',
        'Có thể ghi kết quả kiểm tra cho các LOT đã lấy trước, ngay cả khi chưa lấy xong toàn bộ.',
      ],
    },
    results: {
      title: 'Kết quả kiểm tra',
      count: (count: number): string => `(${String(count)})`,
      heading: (count: number): string => `${String(count)} kết quả kiểm tra`,
      add: 'Thêm kết quả',
      addBlocked: 'Chưa có LOT nào được lấy nên không thể thêm kết quả.',
      columns: {
        seq: 'Lần kiểm tra',
        judgment: 'Đánh giá',
        matched: 'LOT áp dụng',
        inspector: 'Người kiểm tra',
        inspectedAt: 'Thời điểm kiểm tra',
        actions: 'Thao tác',
      },
      seq: (seqNo: number): string => `Lần ${String(seqNo)}`,
      noMatch: 'Chưa liên kết',
      edit: 'Sửa',
      remove: 'Xóa',
      lockedRow: 'Đã xác nhận',
      empty: 'Chưa có kết quả kiểm tra.',
      reason: (name: string): string => `Lý do kiểm tra lại: ${name}`,
    },
    drawer: {
      addTitle: (seqNo: number): string => `Thêm kết quả kiểm tra lần ${String(seqNo)}`,
      editTitle: (seqNo: number): string => `Sửa kết quả kiểm tra lần ${String(seqNo)}`,
      matchHeading: 'Liên kết LOT đã lấy',
      selectAll: 'Chọn tất cả',
      selectNone: 'Bỏ chọn tất cả',
      alsoMatched: (seqNos: string): string => `Cũng liên kết với lần ${seqNos}`,
      judgmentHeading: 'Đánh giá',
      reasonHeading: 'Lý do kiểm tra lại',
      reasonHelp:
        'Kết quả này thay đổi đánh giá của các LOT đã lấy bên dưới. Hãy chọn lý do kiểm tra lại.',
      reasonLine: (lotNo: string, seqNo: number, before: string, after: string): string =>
        `LOT ${lotNo}: lần ${String(seqNo)} ${before} → lần này ${after}`,
      reasonPlaceholder: 'Chọn lý do kiểm tra lại',
      reasonLoadFailed: 'Không tải được danh sách lý do kiểm tra lại.',
      ruleErrors: {
        MATCHED_LOT_REQUIRED: 'Hãy chọn ít nhất 1 LOT đã lấy',
        REINSPECTION_REASON_REQUIRED:
          'Kết quả này thay đổi đánh giá Không đạt hoặc Giữ lại. Hãy chọn lý do kiểm tra lại',
      },
      cancel: 'Hủy',
      save: 'Gửi',
      added: 'Đã nộp kết quả kiểm tra.',
      updated: (seqNo: number): string => `Đã sửa kết quả kiểm tra lần ${String(seqNo)}.`,
      loading: 'Đang tải kết quả',
      confirmedByShipment:
        'Đánh giá đã được xác nhận khi hoàn tất xuất hàng nên không thể ghi kết quả.',
      saveFailed: 'Không lưu được kết quả.',
      planVersionNote:
        'Tiêu chuẩn kiểm tra đã thay đổi được áp dụng từ các phiếu kiểm tra xuất hàng phát hành mới. Các phiếu đã phát hành áp dụng tiêu chuẩn tại thời điểm phát hành.',
      noPlan: 'Không có tiêu chuẩn kiểm tra được áp dụng. Chỉ nhập đánh giá tổng hợp.',
      itemsOptional:
        'Có thể đánh giá dù chưa nhập hết hạng mục kiểm tra. Chỉ lưu các hạng mục đã nhập.',
      infoHeading: 'Thông tin kiểm tra',
      inspectedQtyHint: 'Là tổng số lượng các LOT đã lấy hàng được ghép.',
    },
  },
};
