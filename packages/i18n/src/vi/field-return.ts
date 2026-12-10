import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * P-02-16 Xử lý trả vật tư (POP · tính năng 020). 「현장 반납」 = `trả tại xưởng` (không đổi tồn kho), khác với
 * 「반납 입고」 = `nhập trả vật tư` (019, kho nhận).
 */
export const fieldReturn: Translated<typeof ko.fieldReturn> = {
  title: 'Xử lý trả vật tư',
  chooseTitle: 'Hãy chọn lệnh sản xuất cần trả vật tư',
  searchLabel: 'Số W/O',
  searchPlaceholder: 'Quét hoặc tìm số W/O',
  chooseNote:
    'Lệnh sản xuất đang tiến hành hoặc đã đóng (chưa quyết toán vật tư). Khi chuyển từ dòng công đoạn, bước này được bỏ qua.',
  noWorkOrders: 'Không có lệnh sản xuất nào có thể trả vật tư.',
  noWorkOrdersHint: 'Hãy đổi số W/O rồi tìm lại.',
  loadingWorkOrders: 'Đang tải lệnh sản xuất.',
  workOrdersFailed: 'Không tải được lệnh sản xuất.',
  workOrdersPartial:
    'Không tải được một phần lệnh sản xuất. Nếu không có trong danh sách, hãy chuyển từ dòng công đoạn.',
  workOrderFailed: 'Không tải được thông tin lệnh sản xuất.',
  next: 'Tiếp',
  band: {
    workOrder: 'Lệnh SX',
    process: 'Công đoạn',
    item: 'Mặt hàng',
    status: 'Trạng thái',
  },
  states: {
    open: 'Đang tiến hành',
    notFinalized: 'Đã đóng · chưa quyết toán vật tư',
    finalized: 'Đã đóng · đã quyết toán vật tư',
  },
  chips: { notFinalized: 'Chưa quyết toán vật tư', open: 'Đang tiến hành' },
  changeWorkOrder: 'Đổi lệnh',
  scanLabel: 'Quét LOT vật tư',
  manualLabel: 'Số LOT vật tư',
  lotsTitle: 'LOT đã xuất cho lệnh này',
  lotLine: (item: string, issued: string, returned: string): string =>
    `${item} xuất ${issued} đã trả ${returned}`,
  lotReceived: (qty: string): string => `nhận chuyển ${qty}`,
  lotTransferred: (qty: string): string => `chuyển đi ${qty}`,
  returnable: (qtyWithUnit: string): string => `Có thể trả ${qtyWithUnit}`,
  noLots: 'Không có LOT vật tư nào xuất cho lệnh này.',
  lotsFailed: 'Không tải được LOT vật tư.',
  lotsLoading: 'Đang tải LOT vật tư. Hãy quét lại sau giây lát.',
  qtyLabel: 'Số lượng trả',
  qtyHint: (qtyWithUnit: string): string => `Có thể trả ${qtyWithUnit}. Tồn kho không thay đổi.`,
  noLot: 'Hãy quét LOT vật tư hoặc chọn trong danh sách.',
  over: (qty: string): string =>
    `Không thể trả lại/hủy nhiều hơn lượng đã xuất cho lệnh này (có thể ${qty})`,
  notIssued: 'Không phải LOT vật tư đã xuất cho lệnh này.',
  notIssuedDetail: (lotNo: string, workOrderNo: string): string =>
    workOrderNo.trim() === ''
      ? `${lotNo} không được xuất cho lệnh này.`
      : `${lotNo} không được xuất cho ${workOrderNo}.`,
  submit: 'Đăng ký trả',
  submitting: 'Đang đăng ký trả',
  done: (lotNo: string, qtyWithUnit: string): string => `Đã đăng ký trả. ${lotNo} ${qtyWithUnit}`,
  doneDetail: 'Tồn kho giữ nguyên. Nếu mang vật tư về kho, hãy nhập trả tại kho.',
  finalized: 'Lệnh sản xuất đã quyết toán vật tư nên không thể đăng ký trả.',
  finalizedDetail: 'Vật tư được kho nhận bằng nhập trả (không tính vào tiêu hao của lệnh này).',
  offline: 'Không thể đăng ký trả khi ngoại tuyến.',
  offlineDetail:
    'Hãy làm lại khi có kết nối. Nếu gấp, quản lý có thể đăng ký thay tại màn hình quyết toán vật tư trên Web quản trị.',
  failed: 'Không đăng ký trả được. Hãy thử lại.',
  mineTitle: 'Trả vừa đăng ký trên máy này',
  mineLine: (lotNo: string, qtyWithUnit: string): string => `${lotNo} ${qtyWithUnit}`,
  cancel: 'Hủy bỏ',
  cancelOf: (lotNo: string): string => `Hủy bỏ trả ${lotNo}`,
  cancelTitle: 'Hủy bỏ đăng ký trả?',
  cancelBody: (lotNo: string, qtyWithUnit: string): string =>
    `Bỏ ${lotNo} ${qtyWithUnit} khỏi tiêu hao của lệnh này. Tồn kho không thay đổi.`,
  cancelConfirm: 'Hủy bỏ trả',
  /* 「Đóng」 là 「마감」 trên màn hình này — nút đóng hộp thoại dùng 「Quay lại」. */
  cancelClose: 'Quay lại',
  cancelled: (lotNo: string): string => `Đã hủy bỏ trả ${lotNo}.`,
  cancelFailed: 'Không hủy bỏ được. Hãy thử lại.',
  workerMissing: 'Hãy xác nhận mã nhân viên rồi đăng ký trả.',

  /* 「이관」 = `chuyển sang lệnh khác` (vật tư còn lại ở chuyền chuyển cho lệnh kế tiếp, tồn kho không đổi). */
  transfer: {
    open: 'Chuyển sang lệnh kế tiếp',
    title: 'Lệnh sản xuất nhận vật tư',
    lotLabel: 'LOT vật tư chuyển đi',
    lotItem: 'Mặt hàng',
    remaining: 'Còn lại',
    loading: 'Đang tải danh sách lệnh nhận vật tư.',
    loadFailed: 'Không tải được danh sách lệnh nhận vật tư.',
    empty: 'Không có lệnh sản xuất nào có thể nhận vật tư này.',
    emptyHint: 'Chỉ hiện các lệnh đã phát hành trên cùng chuyền có dùng vật tư này.',
    plannedStart: (text: string): string => `Bắt đầu KH ${text}`,
    required: (qtyWithUnit: string): string => `Cần ${qtyWithUnit}`,
    qtyLabel: 'Số lượng chuyển',
    qtyHint: (qtyWithUnit: string): string => `Còn lại ${qtyWithUnit}`,
    over: (qty: string): string => `Không thể chuyển nhiều hơn lượng còn lại (có thể ${qty})`,
    back: 'Chọn lại LOT',
    submit: 'Chuyển',
    submitting: 'Đang chuyển',
    done: (lotNo: string, qtyWithUnit: string, workOrderNo: string): string =>
      `Đã chuyển sang lệnh ${workOrderNo}. ${lotNo} ${qtyWithUnit}`,
    failed: 'Không chuyển được. Hãy thử lại.',
    listTitle: 'Lịch sử chuyển vật tư',
    sent: 'Chuyển đi',
    received: 'Nhận chuyển',
    toWorkOrder: (workOrderNo: string): string => `Lệnh nhận ${workOrderNo}`,
    fromWorkOrder: (workOrderNo: string): string => `Lệnh chuyển ${workOrderNo}`,
    cancelOf: (lotNo: string): string => `Hủy bỏ chuyển ${lotNo}`,
    cancelTitle: 'Hủy bỏ lần chuyển này?',
    cancelBody: (lotNo: string, qtyWithUnit: string): string =>
      `Hủy chuyển ${lotNo} ${qtyWithUnit} và đưa về lại vật tư còn lại của lệnh này.`,
    cancelConfirm: 'Hủy bỏ chuyển',
    cancelled: (lotNo: string): string => `Đã hủy bỏ chuyển ${lotNo}.`,
    cancelFailed: 'Không hủy bỏ được. Hãy thử lại.',
  },
  leftover: {
    title: 'Vật tư còn lại',
    lotCount: (count: number): string => `${String(count)} LOT`,
    closed:
      'Đã đóng lệnh sản xuất. Hãy chọn chuyển vật tư còn lại sang lệnh kế tiếp hoặc trả lại.',
    target: 'Lệnh sản xuất nhận vật tư',
    noTarget: 'Không có lệnh sản xuất nào có thể nhận vật tư.',
    changeTarget: 'Đổi',
    pickTarget: 'Chọn lệnh nhận vật tư',
    columns: {
      item: 'Mặt hàng',
      lot: 'LOT vật tư',
      left: 'Còn lại',
      action: 'Xử lý',
      qty: 'Số lượng chuyển',
    },
    actionLabel: (lotNo: string): string => `Xử lý ${lotNo}`,
    actions: { transfer: 'Chuyển', return: 'Trả lại' },
    toWarehouse: 'Trả về kho',
    inputTitle: 'Nhập',
    unit: (uom: string): string => `Đơn vị ${uom}`,
    qtyOf: (item: string): string => `Số lượng chuyển ${item}`,
    summaryTransfer: (count: number): string => `Chuyển ${String(count)}`,
    summaryReturn: (count: number): string => `Trả lại ${String(count)}`,
    later: 'Để sau',
    confirm: 'Xác nhận',
    confirming: 'Đang xử lý',
    loading: 'Đang tải vật tư còn lại.',
    loadFailed: 'Không tải được vật tư còn lại.',
    needQty: (lotNo: string): string => `Hãy nhập số lượng chuyển của ${lotNo}.`,
    failed: 'Không chuyển được. Hãy thử lại.',
    resultTitle: 'Kết quả xử lý',
    resultDone: (workOrderNo: string, count: number): string =>
      `Đã chuyển ${String(count)} LOT sang lệnh ${workOrderNo}.`,
    resultNone: 'Không có LOT nào được chuyển.',
    transferList: 'Lịch sử chuyển vật tư',
    returnList: 'LOT trả về kho',
    cases: (count: number): string => `${String(count)} lần`,
    lots: (count: number): string => `${String(count)} LOT`,
    toList: 'Danh sách lệnh sản xuất',
    nothingLeft: (workOrderNo: string): string =>
      `Đã đóng ${workOrderNo}. Không còn vật tư, quay lại danh sách lệnh sản xuất.`,
  },
};
