import type { ko } from '../ko';
import type { Translated } from './translated';

export const physicalCount: Translated<typeof ko.physicalCount> = {
  title: 'Kiểm kê tồn kho',
  record: {
    counted: 'Kiểm kê tồn kho',
  },
  plan: {
    legend: 'Chọn đợt kiểm kê',
    rowNo: 'No',
    loading: 'Đang tìm đợt kiểm kê đang chạy',
    loadFailed: 'Không tải được danh sách kiểm kê. Hãy kiểm tra kết nối.',
    none: 'Không có đợt kiểm kê nào đang chạy',
    noLabel: 'Số kiểm kê',
    warehouseLabel: 'Kho',
    typeLabel: 'Loại',
    plannedLabel: 'Ngày kế hoạch',
    blind: 'Đợt kiểm kê này ẩn số lượng sổ sách. Hãy đếm thực tế rồi ghi.',
    remaining: (codes: string) => `Vị trí kiểm kê ${codes}`,
    remainingMore: (codes: string, rest: string) => `Vị trí kiểm kê ${codes} và ${rest} nơi khác`,
  },
  location: {
    legend: 'Quét vị trí',
    scanLabel: 'Quét vị trí',
    scanPlaceholder: 'Hãy quét mã QR vị trí',
    loading: 'Đang tải các dòng của vị trí này',
    loadFailed: 'Không tải được các dòng. Hãy kiểm tra kết nối.',
    notFound: (code: string) => `Không tìm thấy vị trí ${code}`,
    label: 'Vị trí',
    empty:
      'Vị trí này không có dòng kiểm kê nào. Hàng không có trong sổ sách được thêm ở Web quản trị.',
  },
  lines: {
    legend: 'Số lượng thực tế',
    name: (item: string, lotNo: string) => [item, lotNo].filter((part) => part !== '').join(' · '),
    columns: {
      item: 'Mặt hàng',
      system: 'Sổ sách',
      previous: 'Lần trước',
      counted: 'Thực tế',
    },
    none: '–',
    qtyLabel: (name: string) => `Nhập số lượng thực tế của ${name}`,
    diffOver: (qty: string, unit: string) => `Chênh lệch thừa ${[qty, unit].join(' ').trim()}`,
    diffShort: (qty: string, unit: string) => `Chênh lệch thiếu ${[qty, unit].join(' ').trim()}`,
    add: 'Tồn kho ngoài danh sách',
    addOffline: 'Có thể thêm khi có kết nối',
    reasonLabel: (name: string) => `Lý do chênh lệch của ${name}`,
    reasonPlaceholder: 'Chọn lý do',
    problem: {
      notNumber: 'Hãy ghi số lượng bằng chữ số',
      negative: 'Số lượng không được nhỏ hơn 0',
    },
    atHere: (counted: string, total: string) => `${counted}/${total}`,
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
  },
  another: 'Vị trí tiếp theo',
};
