import type { ko } from '../ko';
import type { Translated } from './translated';

/** M-01-11 실물 카운트. 0 과 빈칸이 다르다는 것이 이 화면의 핵심이다. */
export const physicalCount: Translated<typeof ko.physicalCount> = {
  title: 'Kiểm kê tồn kho',
  record: {
    counted: 'Kiểm kê tồn kho',
  },
  plan: {
    legend: 'Chọn đợt kiểm kê',
    loading: 'Đang tìm đợt kiểm kê đang chạy',
    loadFailed: 'Không tải được danh sách kiểm kê. Hãy kiểm tra kết nối.',
    none: 'Không có đợt kiểm kê nào đang chạy',
    noLabel: 'Số kiểm kê',
    warehouseLabel: 'Kho',
    typeLabel: 'Loại',
    plannedLabel: 'Ngày kế hoạch',
    blind: 'Đợt kiểm kê này ẩn số lượng sổ sách. Hãy đếm thực tế rồi ghi.',
    progress: (counted: string, planned: string) => `Tiến độ ${counted} / ${planned}`,
    progressLabel: 'Tiến độ kiểm kê',
    remaining: (codes: string) => `Vị trí kiểm kê ${codes}`,
    remainingMore: (codes: string, rest: string) => `Vị trí kiểm kê ${codes} và ${rest} nơi khác`,
  },
  location: {
    legend: 'Quét vị trí',
    scanLabel: 'Quét vị trí',
    scanPlaceholder: 'Hãy quét mã QR vị trí',
    manualLabel: 'Nhập tay',
    manualSubmit: 'Đưa vào',
    loading: 'Đang tải các dòng của vị trí này',
    loadFailed: 'Không tải được các dòng. Hãy kiểm tra kết nối.',
    notFound: (code: string) => `Không tìm thấy vị trí ${code}`,
    picked: (code: string) => `Vị trí ${code}`,
    empty:
      'Vị trí này không có dòng kiểm kê nào. Hàng không có trong sổ sách được thêm ở Web quản trị.',
  },
  lines: {
    legend: 'Số lượng thực tế',
    name: (item: string, lotNo: string) => [item, lotNo].filter((part) => part !== '').join(' · '),
    qty: 'Nhập số lượng thực tế',
    qtyLabel: (name: string) => `Nhập số lượng thực tế của ${name}`,
    systemQty: (qty: string, unit: string) => `Tồn hệ thống ${[qty, unit].join(' ').trim()}`,
    masked: '▪▪▪',
    diffOver: (qty: string, unit: string) => `Chênh lệch thừa ${[qty, unit].join(' ').trim()}`,
    diffShort: (qty: string, unit: string) => `Chênh lệch thiếu ${[qty, unit].join(' ').trim()}`,
    already: (qty: string, unit: string) => `Giá trị kiểm kê trước ${[qty, unit].join(' ').trim()}`,
    uncounted: 'Dòng hàng này chưa đếm',
    add: 'Tồn kho ngoài danh sách',
    addOffline: 'Có thể thêm khi có kết nối',
    previousLine: 'Dòng trước',
    nextLine: 'Dòng sau',
    reason: 'Lý do chênh lệch',
    reasonLabel: (name: string) => `Lý do chênh lệch của ${name}`,
    reasonPlaceholder: 'Chọn lý do chênh lệch',
    problem: {
      notNumber: 'Hãy ghi số lượng bằng chữ số',
      negative: 'Số lượng không được nhỏ hơn 0',
    },
    atHere: (counted: string, total: string) => `Tiến độ ${counted} / ${total}`,
    atHereLabel: 'Tiến độ',
    zeroHint: 'Nếu không có hàng thực tế thì ghi 0. Để trống nghĩa là chưa đếm.',
  },
  submit: 'Xong vị trí này',
  noWorker: 'Hãy xác nhận mã nhân viên trước',
  saveFailed: {
    title: 'Không lưu được số lượng thực tế',
    description: 'Chưa được ghi nhận. Hãy thử lại.',
  },
  sent: {
    title: 'Đã xong vị trí này',
  },
  held: {
    title: 'Đã đưa số lượng thực tế vào hàng chờ gửi',
    description: 'Sẽ gửi khi có kết nối.',
  },
  rejected: {
    title: 'Không gửi được số lượng thực tế',
    description: 'Hãy xem lý do trong bản ghi gửi thất bại. ',
    action: 'Xem bản ghi gửi thất bại',
  },
  another: 'Vị trí tiếp theo',
};
