import type { ko } from '../ko';
import type { Translated } from './translated';

export const productionResult: Translated<typeof ko.productionResult> = {
  title: 'Công việc sản xuất',
  flow: {
    work: {
      enteredResult: 'Kết quả đã nhập',
      enteredGood: (qty: string, uom: string): string => `Đạt ${qty}${uom === '' ? '' : ` ${uom}`}`,
      untypedDefect: 'Chưa có loại',
      correctionRereading: 'Đang kiểm tra số lượng LOT đã sửa.',
      correctionRereadFailed:
        'Không tải được số lượng LOT đã sửa. Hãy bấm «Thử lại». Đến lúc đó nhãn sẽ không in số lượng.',
      enteredDefect: (qty: string, uom: string): string =>
        `Lỗi ${qty}${uom === '' ? '' : ` ${uom}`}`,
      extraInput: {
        action: 'Nạp thêm',
        title: 'Nạp thêm',
        lead: (workOrderNo: string): string => `Nạp thêm vật tư cho ${workOrderNo}?`,
        note: 'Chuyển sang màn hình nạp vật tư.',
        confirm: 'Nạp thêm',
        cancel: 'Hủy',
      },
      workOrderProgress: 'Tiến độ toàn lệnh',
      stepsLabel: 'Các bước làm LOT',
      inputTitle: 'Nhập kết quả',
      lotStep: (round: number, label: string): string => `LOT ${String(round)} ${label}`,
      steps: { input: 'Nhập số lượng', defect: 'Đăng ký lỗi', scan: 'Quét nhãn' },
      toGood: 'Quay lại',
      goodOfPlan: 'Số lượng đạt / kế hoạch',
      noLot: 'Không có LOT có thể sản xuất nên chỉ có thể đăng ký lỗi.',
      planReachedAddLot: 'Đã đạt số lượng kế hoạch. Nếu muốn sản xuất thêm, hãy thêm LOT.',
      addLot: 'Thêm LOT',
      planReachedNoLot:
        'Đã đạt số lượng lệnh và không còn LOT có thể sản xuất. Chỉ có thể đóng lệnh sản xuất hoặc đăng ký lỗi.',
      finishedNoLot:
        'Không còn LOT có thể sản xuất. Chỉ có thể đóng lệnh sản xuất hoặc đăng ký lỗi.',
      noWorkOrder: 'Chưa chỉ định lệnh sản xuất.',
      noWorkOrderHint: 'Vui lòng chọn lệnh ở danh sách lệnh sản xuất.',
      planReached: 'Đã đạt số lượng lệnh. Có thể đóng lệnh sản xuất.',
      printerNone: 'Chưa kết nối máy in',
      printerUnknown: 'Không xác định máy in',
      closed: 'Đã hoàn tất đóng lệnh sản xuất.',
      resultOnly: {
        title: 'Đã nhập xong kết quả',
        body: 'Thiết bị này chỉ nhập kết quả. Quét nạp vật tư được thực hiện ở thiết bị nạp vật tư.',
      },
    },
    next: {
      noWorkOrder:
        'Chưa chỉ định lệnh sản xuất. Vui lòng chọn lệnh sản xuất ở danh sách lệnh sản xuất',
      noWorker: 'Vui lòng nhập mã nhân viên',
      notStarted:
        'Chỉ nhập kết quả cho lệnh sản xuất đã bắt đầu công việc. Hãy bắt đầu công việc trước',
      queued: 'Đã lưu kết quả trên máy trạm. Khi có kết nối sẽ gửi và phát hành nhãn LOT',
      saving: 'Đang lưu kết quả',
      issuing: 'Đang phát hành nhãn LOT',
      completing: 'Đang đóng LOT',
      completed: 'Đang tải LOT kế tiếp',
      shell: 'Không xác nhận được đường in của chương trình POP. Vui lòng báo quản trị viên',
      printer:
        'Máy trạm này chưa được kết nối máy in nhãn LOT nên không thể xác nhận kết quả. Vui lòng báo quản trị viên',
      printerUnknown:
        'Không kiểm tra được máy in nhãn LOT. Vui lòng kiểm tra kết nối rồi mở lại màn hình',
      tagUnknown:
        'Không xác nhận được có cần thẻ nhận diện hay không. Vui lòng kiểm tra kết nối rồi mở lại màn hình',
      tag: 'Phải in đủ thẻ nhận diện mới in được nhãn LOT. Vui lòng báo quản trị viên',
      defectDuplicate: 'Cùng một loại lỗi nằm ở hai dòng. Vui lòng xóa một dòng',
    },
    carried: {
      loading: 'Đang kiểm tra số lượng ca trước đã làm.',
      loadFailed: 'Không tải được số lượng ca trước đã làm. Hãy kiểm tra kết nối rồi thử lại.',
      belowCarried: (qty: string): string =>
        `Ca trước đã làm ${qty}. Hãy nhập tổng số lượng có trong LOT.`,
    },
    rounds: {
      title: 'Theo LOT',
      progress: (done: number, total: number): string =>
        `Đã đóng ${String(done)} / ${String(total)}`,
      round: 'No.',
      planned: 'Cỡ LOT',
      good: 'Đạt',
      defect: 'Lỗi',
      state: 'Trạng thái',
      enteredAt: 'Thời điểm nhập',
      states: { done: 'Đã đóng', current: 'Đang làm', waiting: 'Chờ', voided: 'Hủy số' },
      unassigned: 'Lỗi đăng ký không có LOT',
      empty: 'Không có LOT.',
      loadFailed: 'Không tải được danh sách LOT.',
      left: (count: number): string => `Còn ${String(count)} LOT`,
    },
    currentLot: {
      current: 'LOT hiện tại',
      unreliable: (lotNos: string): string =>
        `Không xác định được một LOT hiện tại (LOT ${lotNos}). Đã chặn nhập để kết quả không gắn vào LOT khác. Vui lòng báo cho quản trị viên.`,
      loadFailed: 'Không tải được LOT hiện tại. Vui lòng kiểm tra kết nối rồi bấm «Thử lại».',
    },
    lotResize: {
      open: 'Đổi',
      title: 'Đổi cỡ LOT',
      current: 'Cỡ LOT hiện tại',
      next: 'Cỡ LOT mới',
      submit: 'Đổi',
      effect: (round: number, before: number, after: number, size: string): string =>
        before === after
          ? `Từ LOT ${String(round)}, ${String(after)} LOT còn lại đổi thành cỡ ${size}.`
          : `Từ LOT ${String(round)}, cỡ LOT đổi thành ${size} và số LOT còn lại đổi từ ${String(before)} thành ${String(after)}.`,
      belowFilled: (filled: string): string =>
        `LOT này đã có ${filled}. Không thể đổi nhỏ hơn số đó.`,
      failed: 'Không đổi được cỡ LOT. Vui lòng thử lại.',
    },
    quantity: {
      actual: 'Số lượng đạt',
      planned: (qty: string): string => `Cỡ LOT ${qty}`,
      invalid: 'Vui lòng nhập số lượng lớn hơn 0.',
    },
    defects: {
      title: 'Số lượng lỗi',
      padTitle: (name: string): string => `Số lượng lỗi ${name}`,
      add: 'Thêm lỗi',
      row: (index: number): string => `Lỗi ${String(index)}`,
      type: 'Loại lỗi',
      major: 'Nhóm lỗi',
      search: 'Tìm loại lỗi',
      qty: 'Số lượng',
      cumulative: (qty: string): string => `Lũy kế ${qty}`,
      remove: (label: string): string => `Xóa ${label}`,
      noProcess: 'W/O không có công đoạn nên hiển thị toàn bộ loại lỗi.',
      unlinked: 'Công đoạn này chưa liên kết loại lỗi nên hiển thị toàn bộ loại lỗi.',
      emptyRows: 'Chưa đăng ký lỗi',
      cancel: 'Hủy',
      loading: 'Đang tải loại lỗi.',
      loadFailed: 'Không tải được loại lỗi.',
      empty: 'Công đoạn này chưa có loại lỗi.',
      saveOnly: 'Đăng ký lỗi',
      confirmTitle: 'Đăng ký lỗi',
      confirmLead: 'Đăng ký các lỗi sau?',
      confirmNote: 'Khi đăng ký lỗi, nhãn LOT sẽ không được in.',
      confirmSave: 'Đăng ký',
      saved: 'Đã đăng ký lỗi.',
      queued: 'Đã lưu lỗi trên máy trạm. Sẽ gửi khi có kết nối.',
    },
    tag: {
      title: 'Thẻ nhận diện',
      issued: 'Thẻ nhận diện đã in',
      count: (count: number) => `${String(count)} cái`,
      issueMissing: (count: number) => `In ${String(count)} thẻ nhận diện còn thiếu`,
      matched: 'Số lượng sản xuất thực tế khớp với số thẻ nhận diện.',
      tooMany: 'Không thể hạ số lượng sản xuất thực tế xuống dưới số thẻ nhận diện đã tạo.',
      summaryFailed: 'Không xác nhận được lịch sử phát hành thẻ nhận diện nên chưa mở in nhãn LOT.',
      restoreDocuments: (count: number) =>
        `Khôi phục ${String(count)} thẻ nhận diện chưa có bản ghi phát hành`,
      printIncomplete: (count: number) =>
        `Có ${String(count)} thẻ nhận diện đang chờ in hoặc in thất bại. Vui lòng kiểm tra và in lại.`,
      printOutcome: {
        PENDING: 'Chờ in',
        SUCCEEDED: 'In thành công',
        FAILED: 'In thất bại',
      },
      reissue: 'In lại thẻ nhận diện đã chọn',
      reissueReason: 'Lý do in lại thẻ nhận diện',
      reissueReasonPlaceholder: 'Vui lòng chọn lý do',
      reasonLoadFailed: 'Không tải được lý do in lại.',
      reasonEmpty: 'Không có lý do in lại để chọn nên không in lại được.',
      issuing: 'Đang phát hành thẻ nhận diện.',
      printFailed: 'Đã ghi phát hành thẻ nhận diện nhưng in ra giấy thất bại.',
      reportFailed:
        'Thẻ nhận diện đã in nhưng chưa báo được kết quả. Đừng in lại, chỉ gửi lại báo cáo.',
      loadFailed: 'Không xác nhận được thẻ nhận diện nên chưa mở in nhãn LOT.',
      targetUnknown: 'Không xác nhận được có cần thẻ nhận diện hay không nên chưa mở in.',
      printerUnavailable: 'Không có máy in hỗ trợ thẻ nhận diện.',
    },
    output: {
      template: 'Nhãn LOT sản xuất',
      issue: 'In nhãn LOT',
      saveAndIssue: 'Lưu và in nhãn',
      reprint: 'In lại nhãn LOT',
      retryIssue: 'Thử phát hành nhãn lại',
      retryPrint: 'In lại nhãn',
      retryReport: 'Gửi lại kết quả',
      printed: 'Đã in nhãn LOT. Dán nhãn rồi vui lòng quét.',
      issueFailed: 'Đã lưu kết quả nhưng không phát hành được nhãn LOT.',
      renditionFailed: 'Đã phát hành nhãn LOT nhưng không nhận được dữ liệu in.',
      printFailed: 'Đã phát hành nhãn LOT nhưng chưa in ra.',
      reportFailed: 'Đã in nhãn LOT nhưng chưa gửi được kết quả. Đừng in lại, chỉ gửi lại kết quả.',
      legacyMismatch: 'Có lịch sử nhãn cũ tạo không kèm kết quả.',
      shellUnavailable: 'Không xác nhận được đường in của chương trình POP.',
    },
    scan: {
      title: 'Quét nhãn',
      label: 'Số LOT',
      mismatch: (lotNo: string): string =>
        `Không phải nhãn LOT vừa in. Hãy tìm nhãn ${lotNo} rồi quét.`,
      completed: 'Đã đóng LOT.',
      failed: 'Không đóng được LOT. Vui lòng quét lại cùng nhãn.',
      alreadyCompleted: 'LOT này đã đóng. Đang tải lại trạng thái LOT hiện tại.',
      noAllocation:
        'LOT này chưa có kết quả đã lưu nên không đóng được. Vui lòng lưu kết quả trước.',
      workOrderClosed:
        'Lệnh sản xuất này đã đóng nên không đóng LOT thiếu được. Lệnh đã đóng không mở lại được và cũng không sửa số lượng được, vui lòng báo quản trị viên.',
    },
    overCheck: {
      title: 'Vượt số lượng chỉ thị',
      lead: (order: string, projected: string, over: string): string =>
        `Nếu lưu, lũy kế sẽ là ${projected}, nhiều hơn số lượng chỉ thị ${order} là ${over}. Có lưu không?`,
      save: 'Lưu',
      cancel: 'Hủy',
    },
    wipShortageCheck: {
      title: 'Thiếu bán thành phẩm',
      lead: (input: string, projected: string, shortage: string): string =>
        `Đã đưa vào bán thành phẩm ${input}, nếu lưu thì kết quả sẽ là ${projected}, thiếu ${shortage}. Hãy đưa vào bán thành phẩm của công đoạn trước rồi lưu lại.`,
      ok: 'Xác nhận',
    },
    materialShortageCheck: {
      title: 'Thiếu vật tư',
      startTitle: 'Thiếu vật tư — không thể bắt đầu công việc',
      inputLead:
        'Vật tư đã quét đưa vào không đủ nên không thể lưu. Hãy quét đưa vào vật tư rồi lưu lại.',
      lead: 'Vật tư của W/O này không đủ nên không thể lưu. Hãy quét đưa vào vật tư đã bổ sung hoặc xuất kho sản xuất bằng PDA cho W/O này rồi lưu lại.',
      startLead:
        'Vật tư của W/O này không đủ để làm thêm 1 sản phẩm. Hãy xuất kho sản xuất bằng PDA hoặc chuyển vật tư trên POP cho W/O này rồi bắt đầu lại.',
      columns: {
        item: 'Vật tư',
        required: 'Cần',
        held: 'Đang có',
        input: 'Đã đưa vào',
        shortage: 'Thiếu',
      },
      goInput: 'Đi quét đưa vào',
      ok: 'Xác nhận',
    },
    correction: {
      button: 'Sửa số lượng',
      title: (workOrderNo: string): string => `Sửa số lượng ${workOrderNo}`,
      lead: 'Kết quả gốc được giữ nguyên và thêm kết quả sửa. LOT đã nhập kho, đóng gói, xuất hàng hoặc tách sản phẩm thì hủy xử lý đó rồi mới sửa.',
      pickLabel: 'Kết quả cần sửa',
      pickHint: 'Hãy chạm vào kết quả cần sửa hoặc hủy.',
      truncated: (count: number): string => `Chỉ hiển thị ${String(count)} kết quả gần nhất.`,
      loading: 'Đang tải kết quả.',
      loadFailed: 'Không tải được kết quả. Kiểm tra kết nối rồi bấm «Thử lại».',
      empty: 'Không có kết quả để sửa.',
      columns: { sequence: 'STT', occurredAt: 'Giờ nhập', goodQty: 'Đạt', defectQty: 'Lỗi' },
      correctedChip: 'Bản sửa',
      cancelledChip: 'Đã hủy',
      pick: (sequence: number): string => `Chọn kết quả STT ${String(sequence)}`,
      selected: (sequence: number, occurredAt: string): string =>
        `STT ${String(sequence)}, ${occurredAt}`,
      fields: {
        goodQty: 'Đạt',
        defects: 'Lỗi',
        lot: 'LOT hàng đạt',
        reason: 'Lý do sửa',
        note: 'Nội dung',
      },
      defects: {
        add: 'Thêm lỗi',
        type: 'Loại lỗi',
        qty: 'Số lượng lỗi',
        choose: 'Chọn loại',
        row: (index: number): string => `Dòng lỗi ${String(index)}`,
        remove: (row: string): string => `Xóa ${row}`,
        empty: 'Không có lỗi.',
        loadFailed: 'Không tải được loại lỗi. Kiểm tra kết nối rồi mở lại cửa sổ.',
        untyped: 'Còn số lỗi chưa có loại. Muốn sửa lỗi thì hãy chọn loại cho dòng đó.',
      },
      before: (qty: string): string => `Đã nhập ${qty}`,
      lotHint: 'Kết quả này chưa có hàng đạt nên hãy chọn LOT nhận số hàng đạt đã sửa.',
      newLot: 'LOT mới',
      lotPlaceholder: 'Chọn LOT',
      lotsLoading: 'Đang tải LOT.',
      lotsFailed: 'Không tải được LOT. Kiểm tra kết nối rồi mở lại cửa sổ.',
      lotsEmpty: 'Không có LOT để nhận hàng đạt. Vui lòng nhờ quản trị viên phát hành LOT.',
      notePlaceholder: 'Ghi lại đã sửa gì',
      noteRequiredHint: 'Chọn «Khác» thì phải ghi nội dung mới sửa được.',
      reasonPlaceholder: 'Chọn lý do',
      reasonsLoading: 'Đang tải lý do.',
      reasonsFailed: 'Không tải được lý do. Kiểm tra kết nối rồi mở lại cửa sổ.',
      reasonsEmpty: 'Không có lý do để chọn. Vui lòng nhờ quản trị viên đăng ký lý do.',
      errors: {
        qty: 'Hãy nhập số lượng từ 0 trở lên.',
        reason: 'Hãy chọn lý do sửa.',
        note: 'Chọn «Khác» thì hãy ghi nội dung.',
        lot: 'Hãy chọn LOT nhận hàng đạt.',
        defects: 'Mỗi dòng lỗi cần loại và số lượng lớn hơn 0, cùng một loại thì ghi một dòng.',
      },
      failTitle: 'Không sửa được.',
      back: 'Trước',
      next: 'Tiếp',
      cancel: 'Hủy',
      submit: 'Sửa',
      close: 'Đóng',
      done: 'Đã sửa số lượng.',
      doneDetail: (good: string, defect: string): string => `Đạt ${good}, Lỗi ${defect}`,
      cancelResult: {
        button: 'Hủy kết quả',
        lead: 'Hủy kết quả này? Kết quả đã hủy không khôi phục được, nếu cần hãy nhập kết quả mới.',
        reason: 'Lý do hủy',
        notePlaceholder: 'Ghi lại lý do hủy',
        noteRequiredHint: 'Chọn «Khác» thì phải ghi nội dung mới hủy được.',
        submit: 'Hủy kết quả',
        failTitle: 'Không hủy được.',
        done: 'Đã hủy kết quả.',
      },
      blocked: {
        denied: (terminalMenu: string): string =>
          `Thiết bị này không được phép nhập kết quả nên không sửa số lượng được. Vui lòng nhờ quản trị viên bật «Nhập kết quả» ở ${terminalMenu}.`,
        checking: 'Đang kiểm tra quyền nhập kết quả của thiết bị này.',
        unavailable:
          'Không kiểm tra được quyền nhập kết quả của thiết bị này. Kiểm tra kết nối rồi mở lại màn hình.',
        unidentified:
          'Không xác định được thiết bị hoặc công đoạn nên không sửa số lượng được. Vui lòng nhờ quản trị viên kiểm tra đăng ký thiết bị và gán công đoạn.',
        offline: 'Mất kết nối nên không sửa số lượng được. Kiểm tra kết nối rồi bấm lại.',
        pending: (count: number): string =>
          `Còn ${String(count)} kết quả chưa gửi. Hãy sửa sau khi đã gửi hết kết quả.`,
      },
      reprint: {
        title: 'In lại nhãn LOT',
        lead: 'Nếu số lượng trên nhãn LOT đã dán bị thay đổi, hãy in lại với số lượng đã sửa.',
        lot: 'LOT',
        lotPlaceholder: 'Chọn LOT',
        lotsEmpty: 'Không có LOT để in lại nhãn.',
        zeroed: (lotNos: string): string =>
          `LOT ${lotNos} có số lượng về 0, hãy gỡ nhãn ra và hủy.`,
        qty: (qty: string): string => `Số lượng trên nhãn ${qty}`,
        qtyChecking: 'Đang kiểm tra số lượng LOT đã sửa.',
        qtyFailed: 'Không tải được số lượng LOT đã sửa nên không in nhãn được. Hãy bấm «Thử lại».',
        reason: 'Lý do in lại',
        reasonPlaceholder: 'Chọn lý do',
        reasonsFailed: 'Không tải được lý do in lại. Kiểm tra kết nối rồi mở lại cửa sổ.',
        button: 'In lại nhãn',
        sending: 'Đang in nhãn.',
        printed: 'Đã in lại nhãn LOT.',
        failed: (reason: string): string => `Không in được nhãn. ${reason}`,
        reportFailed: 'Nhãn đã in nhưng chưa gửi được kết quả in. Hãy bấm «Gửi lại».',
        retry: 'In lại',
        retryReport: 'Gửi lại',
        shellUnavailable: 'Thiết bị này không in được nhãn.',
        printerNone: 'Chưa kết nối máy in nên không in được nhãn.',
        gate: 'Thiết bị này không được phép in nhãn. Vui lòng nhờ quản trị viên bật «In nhãn».',
      },
    },
    woClose: {
      button: 'Đóng lệnh sản xuất',
      title: (workOrderNo: string): string => `Đóng lệnh sản xuất ${workOrderNo}`,
      loading: 'Đang kiểm tra lệnh sản xuất cần đóng.',
      loadFailed: 'Không tải được lệnh sản xuất. Vui lòng kiểm tra kết nối rồi bấm «Thử lại».',
      fields: {
        orderQty: 'Số lượng lệnh',
        goodQty: 'Lũy kế đạt',
        judgment: 'Đánh giá',
        shortfallQty: 'Lượng thiếu',
        overageQty: 'Lượng vượt',
        remainder: 'Xử lý lượng còn lại',
        reason: 'Lý do đóng',
        remarks: 'Lý do xóa bỏ (ghi chú, tùy chọn)',
        directReason: 'Nhập trực tiếp',
      },
      judgments: { UNDER: 'Thiếu', NORMAL: 'Bình thường', OVER: 'Vượt' },
      remainder: { CARRY_OVER: 'Chuyển sang kỳ sau', WRITE_OFF: 'Xóa bỏ' },
      reasonPlaceholder: 'Chọn lý do',
      reasonsLoading: 'Đang tải lý do.',
      reasonsFailed: 'Không tải được lý do. Vui lòng kiểm tra kết nối rồi mở lại cửa sổ.',
      reasonsEmpty: 'Không có lý do nào để chọn. Vui lòng nhờ quản trị viên đăng ký lý do.',
      reasonSuggested: 'Đã tự chọn theo số lượng và ngày. Nếu không đúng, hãy chọn lại.',
      voidedTitle: 'LOT sẽ bị hủy số',
      openTitle: 'LOT chưa đóng',
      lotCount: (count: number): string => `${String(count)} mục`,
      irreversible:
        'Sau khi đóng không thể hủy, cũng không thêm kết quả hay sửa số lượng được. Kết quả ERP sẽ được đưa vào hàng đợi gửi.',
      uninput: (count: number): string =>
        `Có ${String(count)} loại vật tư đã nhận xuất kho nhưng chưa đưa vào. Vẫn đóng được như bình thường.`,
      wipShortage: (shortage: string): string =>
        `Lượng bán thành phẩm đã đưa vào ít hơn kết quả ${shortage}. Hãy đưa vào trước khi quyết toán vật tư.`,
      wipShortageDetail: (produced: string, input: string, operation: string): string =>
        `Kết quả ${produced}, đã đưa vào bán thành phẩm ${input} (công đoạn trước ${operation}). Vẫn đóng được như bình thường.`,
      needReason: 'Vì thiếu hoặc vượt nên phải chọn lý do mới đóng được.',
      needDirectReason: 'Phải nhập lý do mới đóng được.',
      directReason: 'Nhập trực tiếp',
      fill: {
        label: 'Số lượng có trong LOT đang làm dở',
        help: 'Nếu không có LOT làm dở thì nhập 0.',
        lot: (position: number | null, size: string): string =>
          position === null ? `Cỡ LOT ${size}` : `LOT ${String(position)}, cỡ ${size}`,
        checking: 'Đang kiểm tra LOT làm dở.',
        checkingQty: 'Đang kiểm tra số lượng đã nhập.',
        loadFailed: 'Không tải được LOT làm dở. Hãy kiểm tra kết nối rồi thử lại.',
        needQty: 'Phải nhập số lượng có trong LOT đang làm dở mới đóng được.',
        belowCarried: (qty: string): string =>
          `Ca trước đã làm ${qty}. Hãy nhập tổng số lượng có trong LOT.`,
        full: (size: string): string =>
          `LOT đã đủ ${size}. Hãy in nhãn ở phần nhập kết quả trước rồi mới đóng.`,
        shortage: 'Vật tư đã đưa vào không đủ nên không lưu được số lượng này.',
        changed: 'Trạng thái LOT vừa thay đổi. Hãy kiểm tra số lượng rồi đóng lại.',
        savedNotClosed: 'Đã lưu số lượng nhưng chưa đóng lệnh sản xuất. Hãy kiểm tra rồi đóng lại.',
      },
      judgmentMissing:
        'Không tải được đánh giá nên chưa đóng được. Vui lòng kiểm tra kết nối rồi bấm «Thử lại».',
      openLotsChecking: 'Đang kiểm tra LOT đang thực hiện. Kiểm tra xong mới đóng được.',
      openLotsUnknown:
        'Chưa kiểm tra được LOT đang thực hiện. Dù đóng, LOT đang thực hiện vẫn giữ nguyên trạng thái.',
      uncheckedLots: (count: number): string =>
        `Còn ${String(count)} LOT chưa hoàn thành chưa kiểm tra được. Dù đóng, các LOT đó vẫn giữ nguyên trạng thái.`,
      sessions: {
        checking: 'Đang kiểm tra phiên làm việc của lệnh sản xuất này.',
        loadFailed:
          'Không kiểm tra được phiên làm việc. Vui lòng kiểm tra kết nối rồi bấm «Thử lại».',
        blocked:
          'Các phiên làm việc dưới đây đang mở nên chưa đóng được. Vui lòng kết thúc phiên ở nơi kết thúc rồi bấm lại.',
        listLabel: 'Phiên làm việc đang mở',
        terminal: 'Máy',
        worker: 'Công nhân',
        state: 'Trạng thái',
        where: 'Nơi kết thúc',
        RUNNING: 'Đang làm',
        STOPPED: 'Tạm dừng',
        unknown: 'Không xác định được',
        workerValue: (name: string, workerNo: string): string => `${name} (${workerNo})`,
        here: (holdScreen: string): string => `Màn hình «${holdScreen}» của máy này`,
        other: (webMenu: string): string =>
          `Máy đó, hoặc buộc kết thúc ở ${webMenu} trên Web quản trị`,
      },
      endForbidden:
        'Máy này không có quyền kết thúc phiên làm việc nên chưa đóng. Vui lòng nhờ quản trị viên buộc kết thúc phiên trên Web quản trị.',
      endNotFound:
        'Không tìm thấy phiên làm việc của máy này nên chưa đóng. Có thể đã kết thúc rồi, vui lòng đóng cửa sổ và mở lại.',
      endedButNotClosed:
        'Phiên làm việc của máy này đã kết thúc nhưng lệnh sản xuất chưa được đóng. Vui lòng xem lý do bên dưới rồi bấm lại.',
      cancel: 'Hủy',
      confirm: 'Đóng',
      done: (workOrderNo: string): string =>
        `Đã đóng ${workOrderNo}. Quay lại màn hình danh sách lệnh sản xuất.`,
      blocked: {
        denied: (webMenu: string, terminalMenu: string): string =>
          `Máy này không được phép đóng lệnh sản xuất. Vui lòng đóng ở ${webMenu} trên Web quản trị, hoặc nhờ quản trị viên bật «Đóng lệnh sản xuất» ở ${terminalMenu}.`,
        checking: 'Đang kiểm tra quyền đóng của máy này.',
        unavailable:
          'Chưa kiểm tra được quyền đóng của máy này. Vui lòng kiểm tra kết nối rồi mở lại màn hình.',
        offline: 'Mất kết nối nên không đóng được. Vui lòng kiểm tra kết nối rồi bấm lại.',
        pending: (count: number): string =>
          `Còn ${String(count)} kết quả chưa gửi. Vui lòng đóng sau khi đã gửi hết kết quả.`,
        status:
          'Lệnh sản xuất này chưa bắt đầu làm nên chưa đóng được. Chỉ đóng được lệnh đã bắt đầu làm.',
        unidentified:
          'Chưa xác định được máy hoặc công đoạn nên chưa đóng được. Vui lòng nhờ quản trị viên kiểm tra đăng ký máy và ánh xạ công đoạn.',
        cancelled: 'Lệnh sản xuất đã hủy thì không đóng được.',
      },
      endFailed:
        'Không kết thúc được phiên làm việc của máy này nên chưa đóng. Vui lòng kiểm tra kết nối rồi bấm lại.',
    },
    underReason: {
      title: 'Lý do thiếu',
      lotQty: 'Số lượng LOT',
      actualQty: 'Sản lượng thực tế',
      cancel: 'Hủy',
      loading: 'Đang tải lý do thiếu.',
      loadFailed: 'Không tải được lý do thiếu.',
      empty: 'Không có lý do thiếu để chọn.',
    },
    session: {
      failed: 'Không kết thúc được phiên làm việc. Vui lòng thử lại.',
      unrecoverable:
        'Không thể kết thúc phiên làm việc. Vui lòng kiểm tra trạng thái phiên ở màn hình [Dừng công việc].',
      retry: 'Thử lại kết thúc phiên',
      denied:
        'Máy trạm này không có quyền hoàn tất công việc của công đoạn này. Phiên làm việc được giữ mở.',
      offline:
        'Mất kết nối nên chưa kết thúc được phiên làm việc. Vui lòng thử lại sau khi có kết nối.',
    },
    gate: {
      input: 'Máy trạm này không dùng được nhập kết quả sản xuất.',
      print: 'Máy trạm này không dùng được in nhãn.',
      complete: 'Máy trạm này không dùng được đóng LOT.',
      unknown: 'Không xác nhận được cấu hình chức năng của máy trạm.',
    },
    retry: 'Thử lại',
    close: 'Đóng',
    keypad: {
      title: 'Nhập',
    },
  },
  purge: {
    lots: 'LOT nhựa',
    lotsHint: 'LOT vật tư xuất cho lệnh này',
    lotsEmpty: 'Không có LOT vật tư xuất cho lệnh này',
    lotsFailed: 'Không tải được LOT vật tư',
    left: (qty: string, uom: string): string => `Còn lại ${qty} ${uom}`,
    entry: 'Nhập xả nhựa',
    reason: 'Lý do xả nhựa',
    reasonsEmpty: 'Chưa có lý do xả nhựa. Hãy nhờ quản lý đăng ký.',
    qty: 'Lượng xả nhựa',
    pickLot: 'Chọn LOT ở bên trái',
    over: (qty: string, uom: string): string => `Lớn hơn lượng còn lại (${qty} ${uom})`,
    keypadTarget: 'Lượng xả nhựa',
    submit: 'Đăng ký xả nhựa',
    saved: 'Đã đăng ký xả nhựa',
    history: 'Xả nhựa của lệnh này',
    historyEmpty: 'Chưa có xả nhựa',
    historyFailed: 'Không tải được lịch sử xả nhựa',
    total: (qty: string, uom: string): string => `Tổng ${qty} ${uom}`,
    columns: { at: 'Giờ', lot: 'LOT', reason: 'Lý do', qty: 'Lượng' },
    cancel: 'Hủy',
    cancelled: 'Đã hủy',
    cancelDone: 'Đã hủy xả nhựa',
    cancelTitle: 'Hủy xả nhựa',
    cancelBody: (lotNo: string, qty: string): string =>
      `Hủy xả nhựa ${qty} của ${lotNo}. Lượng còn lại sẽ được trả lại.`,
    cancelConfirm: 'Hủy xả nhựa',
    cancelKeep: 'Đóng',
    errors: {
      exceeded: (qty: string): string => `Vượt lượng còn lại. Có thể xả nhựa tối đa ${qty}.`,
      locked: 'Lệnh đã đóng hoặc xả nhựa đã bị hủy nên không xử lý được.',
    },
  },
  entry: {
    workOrderLabel: 'Lệnh sản xuất',
    itemLabel: 'Mặt hàng',
    workerLabel: 'Mã nhân viên',
    missingWorkOrder:
      'Chưa nhận được lệnh sản xuất nên không đăng ký được kết quả. Vui lòng chọn lệnh sản xuất ở màn hình danh sách lệnh sản xuất rồi vào lại.',
    loadFailed: 'Không tải được lệnh sản xuất.',
  },
  gate: {
    checking: 'Đang kiểm tra quyền nhập kết quả.',
    denied:
      'Máy trạm này không có quyền nhập kết quả ở công đoạn này. Vui lòng liên hệ người phụ trách.',
    unavailable: 'Không xác nhận được quyền nhập kết quả. Vui lòng thử lại sau.',
    unidentified: 'Chưa xác nhận được máy trạm nên không đăng ký được kết quả.',
    retry: 'Thử lại',
  },
  sync: {
    pending: (count: number) => `Chờ gửi ${String(count)} mục`,
  },
  lot: {
    sectionLabel: 'LOT đối tượng',
    lotLabel: 'LOT đối tượng',
    itemLabel: 'Thành phẩm',
    change: 'Đổi',
    select: 'Chọn',
    empty: 'Lệnh sản xuất này không có LOT đối tượng.',
    loadFailed: 'Không tải được LOT đối tượng.',
  },
  quantity: {
    sectionLabel: 'Nhập kết quả',
    goodQtyLabel: 'Số lượng đạt',
    remarksLabel: 'Ghi chú',
    keypadLabel: 'Bàn phím số lượng',
    quickAdd: (step: number) => `＋${String(step)}`,
  },
  overrun: {
    notice: (over: string, remaining: string) =>
      `Nhiều hơn số còn lại ${remaining} là ${over}. Vẫn có thể đăng ký sản xuất vượt.`,
    noticeNoRemaining:
      'Lệnh sản xuất này không còn số lượng còn lại. Vẫn có thể đăng ký sản xuất vượt.',
    lotExcess: (over: string, planned: string) =>
      `Nhiều hơn cỡ LOT ${planned} là ${over}. Hãy sửa số lượng hoặc đổi cỡ LOT.`,
    achieved: 'Đã đạt số lượng lệnh',
    achievedOver: (over: string): string => `Vượt mức ${over}`,
  },
  actions: {
    save: 'Lưu',
    cancel: 'Nhập lại',
  },
  save: {
    successTitle: 'Đã lưu kết quả',
    queuedBody: 'Khi có kết nối sẽ tự động gửi.',
    failTitle: 'Không lưu được kết quả',
    continueBody: 'Vẫn còn số lượng còn lại. Vui lòng nhập tiếp.',
    lotDoneTitle: 'LOT này không còn số lượng còn lại',
    lotDoneBody: 'Vui lòng chuyển sang xử lý hoàn thành LOT sản xuất.',
  },
};
