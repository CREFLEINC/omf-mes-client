import type { ko } from '../ko';
import type { Translated } from './translated';

export const materialInputScan: Translated<typeof ko.materialInputScan> = {
  title: 'Đưa vật tư vào',
  band: {
    title: 'Lệnh sản xuất (W/O)',
    process: 'Công đoạn',
    item: 'Sản phẩm',
    planQty: 'SL kế hoạch',
    mold: 'Khuôn',
  },
  qty: {
    title: 'Số lượng đưa vào',
    unit: (uom: string): string => `Đơn vị ${uom}`,
  },
  pairs: {
    lotLabel: 'LOT',
    progressLabel: 'Số lượng đưa vào',
    receivedAtLabel: 'Nhận lúc',
    progress: (recorded: string, issued: string | null, uom: string): string =>
      `${recorded}${issued === null ? '' : ` / ${issued}`}${uom === '' ? '' : ` ${uom}`}`,
  },
  receiptStatus: {
    matched: 'Đã nhận',
    short: 'Nhận thiếu',
    none: 'Chưa nhận',
  },
  loading: {
    receipt: 'Đang tải vật tư cấp phát',
  },
  empty: {
    receiptTitle: 'Không có vật tư cấp phát.',
    receiptHint: 'Quét LOT vật tư để thêm vào danh sách.',
    notQueriedTitle: 'Chưa chỉ định lệnh sản xuất.',
    notQueriedHint: 'Vui lòng chọn lệnh sản xuất trong danh sách lệnh sản xuất.',
  },
  scan: {
    label: 'Số LOT vật tư hoặc mã khuôn',
    wipLabel: 'Số LOT bán thành phẩm',
    outcomes: {
      material: (itemWithObject: string): string => `Đã thêm ${itemWithObject}.`,
      mold: (moldWithObject: string): string => `Đã chỉ định khuôn ${moldWithObject}.`,
      duplicate: (itemWithTopic: string): string => `${itemWithTopic} đã được thêm rồi.`,
      blockedStatus: (itemWithTopic: string, statusName: string): string =>
        `${itemWithTopic} đang ở trạng thái «${statusName}» nên không thêm được.`,
      blockedStatusUnknown: (item: string): string =>
        `Không xác nhận được trạng thái của ${item}. Vui lòng quét lại.`,
      waitingLot: 'LOT chưa nhập hàng',
      voidedLot: 'LOT đã hủy',
      ambiguous: (count: number): string =>
        `Tìm thấy cùng lúc ${String(count)} mục. Vui lòng quét toàn bộ mã trên nhãn.`,
      notFound: (code: string): string =>
        `Không có LOT vật tư hoặc khuôn ứng với ${code}. Vui lòng kiểm tra mã.`,
      notIssued: 'Không thể nạp vật tư này — LOT vật tư không được xuất cho lệnh sản xuất này.',
      rejected: (reason: string, lotNo: string): string => `${reason} (${lotNo})`,
      rejectedUnknown: 'LOT này không thể đưa vào lệnh sản xuất này.',
      failed: 'Không tra cứu được. Vui lòng quét lại.',
      offline: 'Mất kết nối nên không tra cứu được vật tư. Vui lòng quét lại khi có kết nối.',
      recorded: (item: string, qty: string): string => `Đưa vào ${item} ${qty}`,
      overWipLeft: (left: string): string =>
        `Không thể đưa vào nhiều hơn số lượng còn có thể đưa vào (${left}). Hãy sửa số lượng.`,
      undone: (item: string): string => `Đã hủy lượt đưa vào chưa gửi của ${item}.`,
      allInput: (item: string): string => `${item} đã đưa vào hết lượng cấp phát.`,
      leftoversSent: (count: number): string =>
        `Đã gửi ${String(count)} lượt đưa vào chưa gửi đã quét trước đó.`,
    },
  },
  scanned: {
    materialsLabel: 'Danh sách vật tư',
    remove: 'Hủy quét',
    removeMaterial: (lotNo: string): string => `Hủy quét ${lotNo}`,
    removed: (item: string): string => `Đã hủy quét ${item}.`,
    pendingItem: (item: string, qty: string): string => `${item} ${qty}`,
    pendingHint: 'Đã thêm · Sẽ gửi khi quét tiếp hoặc chuyển sang công việc sản xuất.',
    recordsTitle: 'Lịch sử đưa vào',
    recordsMore: (count: number): string => `và ${String(count)} mục khác`,
    pendingState: 'Chưa gửi',
    sentState: 'Đã gửi',
    extraInput: 'Đưa thêm',
    undo: 'Hủy',
    undoMaterial: (lotNo: string): string => `Hủy đưa vào chưa gửi ${lotNo}`,
    manualReasons: {
      unknown: 'Không tự điền được số lượng đưa vào. Vui lòng nhập số lượng đưa vào thực tế.',
      none: 'Đã đưa vào hết lượng cấp phát. Muốn đưa thêm vui lòng tự nhập lượng đưa vào.',
      unit: 'Khác đơn vị nên vui lòng tự nhập lượng đưa vào.',
    },
    manualDefault: 'Vui lòng tự nhập lượng đưa vào.',
    manualTitle: 'Tự nhập số lượng đưa vào',
    qtyLabel: (lotNo: string): string => `Số lượng đưa vào ${lotNo}`,
    qtyProblems: {
      empty: 'Vui lòng nhập số lượng đưa vào.',
      format: 'Vui lòng nhập số lượng đưa vào bằng chữ số.',
      notPositive: 'Số lượng đưa vào phải lớn hơn 0.',
      overWipLeft: (left: string): string => `Hãy nhập tối đa ${left}.`,
      tooManyDecimals: (scale: number): string =>
        scale === 0
          ? 'Hãy nhập số nguyên, không có phần thập phân.'
          : `Chỉ nhập tối đa ${String(scale)} chữ số thập phân.`,
    },
    keypadSubmit: 'Đăng ký đưa vào',
    toWorkOrders: 'Lệnh sản xuất',
    summaryWaiting: (count: number): string => `Chờ đưa vào ${String(count)}`,
    summaryDone: (count: number): string => `Đã xong ${String(count)}`,
    completeMark: 'Đã đưa vào xong',
    overMark: (qty: string): string => `Đưa vào quá ${qty}`,
    pendingMark: 'Đang đưa vào',
    heldMark: 'Cần kiểm tra tạm giữ',
    fourMChangeMark: 'Hàng thay đổi 4M',
    fourMChangeLine: (detail: string): string => `Thay đổi 4M: ${detail}`,
    unitMismatch: 'Khác đơn vị',
    shotCountExceeded: (mold: string): string =>
      `Khuôn ${mold} đã vượt số nhát dập đảm bảo. Vẫn đưa vào được, nhưng vui lòng xem xét thay khuôn.`,
  },
  remaining: {
    workOrderMissing:
      'Chưa chỉ định lệnh sản xuất. Vui lòng chọn lệnh sản xuất ở màn hình danh sách lệnh sản xuất',
    scan: 'Vui lòng quét LOT vật tư',
    record: (item: string): string => `Vui lòng đăng ký đưa vào ${item}`,
    recordMany: (count: number): string =>
      `Vui lòng đăng ký đưa vào ${String(count)} vật tư đã quét`,
    done: 'Nếu đã đưa vào xong, có thể chuyển sang công việc sản xuất',
    sending: (item: string, qty: string): string => `Sẽ gửi đưa vào ${item} ${qty} khi quét tiếp`,
    wip: 'Vui lòng đưa vào bán thành phẩm của công đoạn trước',
  },
  confirm: {
    reasons: {
      unavailable: 'Không xác nhận được quyền đưa vào. Vui lòng nhấn kiểm tra lại quyền đưa vào',
      unidentified:
        'Chưa xác nhận được máy hoặc công đoạn của lệnh sản xuất. Vui lòng chọn lại lệnh sản xuất ở màn hình danh sách lệnh sản xuất rồi vào lại.',
      checking: 'Đang kiểm tra quyền đưa vào',
      qtyMissing: 'Còn vật tư chưa đăng ký. Vui lòng nhập lượng đưa vào rồi đăng ký, hoặc hủy quét',
      workerMissing: 'Vui lòng nhập mã nhân viên',
      notStarted:
        'Chỉ đưa vật tư vào lệnh sản xuất đã bắt đầu công việc. Hãy bắt đầu công việc trước',
    },
    retry: 'Kiểm tra lại quyền đưa vào',
    goToProductionResult: 'Sang công việc sản xuất',
    failed: 'Không đăng ký được việc đưa vào.',
  },
  inputOnly: {
    title: 'Đã nạp đủ vật tư',
    body: 'Thiết bị này chỉ quét nạp vật tư. Kết quả được nhập ở thiết bị nhập kết quả.',
  },

  inputScanOff: {
    title:
      'Công đoạn này không dùng quét nạp vật tư — vật tư đã xuất kho sẽ được ghép khi quyết toán vật tư.',
    body: 'Không cần nạp vật tư. Khi quyết toán vật tư, vật tư đã xuất kho được nối với LOT sản xuất theo thứ tự xuất kho.',
    field: 'Không quét',
    wipOnlyTitle:
      'Công đoạn này không dùng quét nạp vật tư — chỉ đưa vào bán thành phẩm của công đoạn trước.',
    wipOnlyBody:
      'Vật tư được nối với LOT sản xuất theo thứ tự xuất kho khi quyết toán vật tư. Phải đưa vào bán thành phẩm thì mới quyết toán vật tư được.',
    materialRejected: (itemWithTopic: string): string =>
      `Công đoạn này không dùng quét nạp vật tư — vật tư đã xuất kho sẽ được ghép khi quyết toán vật tư. ${itemWithTopic} là LOT vật tư.`,
  },
  wipPick: {
    open: 'Chọn từ danh sách bán thành phẩm',
    title: 'Chọn LOT bán thành phẩm để đưa vào',
    scope: (item: string, operation: string): string =>
      `Mặt hàng ${item} · Công đoạn trước ${operation}`,
    inProcessScope: (items: string): string => `LOT trong kho bán thành phẩm (mặt hàng ${items})`,
    producedOn: 'Ngày sản xuất',
    producedOnAll: 'Tất cả',
    count: (count: number): string => `${String(count)} mục`,
    columns: {
      lotNo: 'Số LOT',
      producedOn: 'Ngày sản xuất',
      workOrder: 'W/O (kế hoạch SX)',
      remaining: 'Số lượng có thể đưa vào',
    },
    rowLabel: (lotNo: string, remainingWithUnit: string): string =>
      `Chọn ${lotNo}, có thể đưa vào ${remainingWithUnit}`,
    loading: 'Đang tải danh sách bán thành phẩm',
    loadFailed: 'Không tải được danh sách bán thành phẩm.',
    emptyTitle: 'Không có bán thành phẩm có thể đưa vào',
    emptyDayHint: (day: string): string =>
      `Không có bán thành phẩm sản xuất ngày ${day}. Bỏ trống ngày sản xuất để xem tất cả.`,
    truncated: 'Chỉ hiển thị tối đa 200 mục. Hãy thu hẹp theo ngày sản xuất.',
    offline: 'Mất kết nối nên không mở được danh sách. Hãy quét nhãn hoặc mở lại khi đã kết nối.',
    listMark: 'Chọn từ danh sách',
  },
  wip: {
    chip: (operationSeq: number | null, processName: string | null): string =>
      operationSeq === null
        ? 'Bán thành phẩm'
        : `Bán thành phẩm · CĐ ${String(operationSeq)}${processName === null || processName === '' ? '' : ` ${processName}`}`,
    basis: (produced: string, consumed: string, remainingWithUnit: string): string =>
      `Kết quả ${produced} · Đã đưa vào ${consumed} · Số lượng còn lại ${remainingWithUnit}`,
    exceeded: (remainingWithUnit: string, produced: string, consumed: string): string =>
      `Đã đưa vào nhiều hơn số lượng còn lại (${remainingWithUnit}). Trong kết quả ${produced}, đã đưa vào ${consumed}.`,
    allInput: (item: string): string => `${item} — đã đưa vào hết số lượng bán thành phẩm còn lại.`,
    unknown: 'Không biết số lượng bán thành phẩm còn lại nên vui lòng tự nhập lượng đưa vào.',
  },
  cancelInput: {
    open: 'Hủy đưa vào',
    openLabel: (lotNo: string): string => `Hủy đưa vào ${lotNo}`,
    title: 'Hủy đưa vào',
    scope: (item: string, lotNo: string): string => `${item} ${lotNo}`,
    record: 'Lần đưa vào cần hủy',
    recordLabel: (time: string, qtyWithUnit: string): string => `${time} ${qtyWithUnit}`,
    reason: 'Lý do hủy',
    reasons: { WRONG_LOT: 'Sai LOT', WRONG_QTY: 'Sai số lượng', OTHER: 'Khác' },
    remarks: 'Nội dung lý do',
    remarksPlaceholder: 'Nhập nội dung lý do',
    hint: 'Khi đang làm việc, vẫn hủy đưa vào được kể cả sau khi đã đăng ký kết quả.',
    submit: 'Hủy đưa vào',
    close: 'Đóng',
    done: (item: string): string => `Đã hủy đưa vào ${item}.`,
    failed: 'Không hủy được. Vui lòng thử lại.',
    offline: 'Mất kết nối nên không thể hủy. Hãy thử lại khi có kết nối.',
  },
  issuedLots: {
    title: 'LOT chờ đưa vào',
    count: (count: number): string => `${String(count)}`,
    adminConfirmed: 'QL đã xác nhận',
    item: (code: string, name: string): string => (name === '' ? code : `${code} ${name}`),
    issuedAt: (at: string): string => `xuất ${at}`,
    remaining: (qtyWithUnit: string): string => `còn ${qtyWithUnit}`,
    note: 'Quét LOT trong danh sách để đưa vào. LOT không xuất cho lệnh này sẽ bị từ chối.',
    emptyTitle: 'Đã đưa vào xong vật tư đã xuất.',
    waitingCount: (count: number): string => `Chờ xuất ${String(count)}`,
    waitingStatus: { WAITING: 'Chờ xuất', REGISTERED: 'Đang lấy hàng' },
    waitingWorkDate: (date: string): string => `ngày xuất ${date}`,
    waitingRemaining: (qtyWithUnit: string): string => `chưa xuất ${qtyWithUnit}`,
    waitingNote: 'Sau khi kho xuất hàng, quét LOT để đưa vào.',
    loadFailed: 'Không tải được LOT đã xuất.',
  },
  groups: {
    lotCount: (count: number): string => `${String(count)} LOT`,
    toggle: (item: string, count: number): string => `${item} ${String(count)} LOT`,
    mixedUnit: 'Đơn vị khác nhau',
    itemLabel: 'Mặt hàng',
    lotsLabel: 'LOT',
    issuedAtLabel: 'Thời gian xuất',
    remainingLabel: 'Còn lại',
  },
};
