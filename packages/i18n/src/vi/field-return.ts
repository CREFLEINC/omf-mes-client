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
    'Lệnh sản xuất đang tiến hành hoặc đã đóng (chưa chốt cuối). Khi chuyển từ dòng công đoạn, bước này được bỏ qua.',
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
    notFinalized: 'Đã đóng · chưa chốt cuối',
    finalized: 'Đã đóng · đã chốt cuối',
  },
  chips: { notFinalized: 'Chưa chốt cuối', open: 'Đang tiến hành' },
  changeWorkOrder: 'Đổi lệnh',
  scanLabel: 'Quét LOT vật tư',
  manualLabel: 'Số LOT vật tư',
  lotsTitle: 'LOT đã xuất cho lệnh này',
  lotLine: (item: string, issued: string, returned: string): string =>
    `${item} xuất ${issued} đã trả ${returned}`,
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
  done: (lotNo: string, qtyWithUnit: string): string => `Đã đăng ký trả — ${lotNo} ${qtyWithUnit}`,
  doneDetail: 'Tồn kho giữ nguyên. Nếu mang vật tư về kho, hãy nhập trả tại kho.',
  finalized: 'Lệnh sản xuất đã chốt cuối nên không thể đăng ký trả.',
  finalizedDetail: 'Vật tư được kho nhận bằng nhập trả (không tính vào tiêu hao của lệnh này).',
  offline: 'Không thể đăng ký trả khi ngoại tuyến.',
  offlineDetail:
    'Hãy làm lại khi có kết nối. Nếu gấp, quản lý có thể đăng ký thay tại màn hình chốt cuối trên web quản lý.',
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
};
