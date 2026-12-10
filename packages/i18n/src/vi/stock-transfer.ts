import type { ko } from '../ko';
import type { Translated } from './translated';

/** M-01-10 재고 이동. 반출과 도착 사이에 남은 이동을 먼저 보인다. */
export const stockTransfer: Translated<typeof ko.stockTransfer> = {
  title: 'Chuyển tồn kho',
  record: {
    shipped: 'Chuyển tồn kho - xuất đi',
    arrived: 'Chuyển tồn kho - đã đến',
    moved: 'Chuyển vị trí tồn kho',
  },
  unfinished: {
    legend: 'Lượt chuyển còn chờ đến nơi',
    loading: 'Đang tìm lượt chuyển còn chờ đến nơi',
    loadFailed: 'Không xác nhận được lượt chuyển còn chờ đến nơi. Hãy kiểm tra kết nối.',
    none: 'Không có lượt chuyển nào còn chờ đến nơi',
    item: (no: string, count: number) => `${no} (${String(count)} dòng)`,
    resume: 'Làm tiếp',
    noMatch: 'Không có lượt chuyển chờ đến nơi nào chứa LOT này',
    offline: 'Không có kết nối nên không thấy lượt chuyển do máy khác xuất đi.',
  },
  tabs: { label: 'Chuyển tồn kho', send: 'Gửi đi', receive: 'Nhận' },
  scan: {
    label: 'Quét nhãn LOT vật tư',
    prompt: 'Hãy quét nhãn LOT vật tư cần xuất',
    receivePrompt: 'Hãy quét nhãn LOT vật tư cần nhận',
    manualLabel: 'Nhập tay',
    manualSubmit: 'Đưa vào',
    checking: 'Đang kiểm tra nhãn',
    unknown: 'Nhãn chưa được đăng ký',
    close: 'Đóng thông báo',
  },
  type: {
    legend: 'Loại chuyển',
    normal: 'Chuyển thường',
    defect: 'Xuất hàng lỗi',
  },
  from: {
    legend: 'Quét xuất đi',
    scanLabel: 'Quét LOT xuất đi',
    scanPlaceholder: 'Hãy quét mã QR của LOT',
    manualLabel: 'Nhập tay',
    manualSubmit: 'Đưa vào',
    loading: 'Đang tải LOT',
    notFound: (code: string) => `Không tìm thấy LOT ${code}`,
    loadFailed: 'Không xác nhận được LOT. Hãy kiểm tra kết nối.',
    already: 'LOT này đã được thêm',
    noStock: 'LOT này không còn tồn kho để chuyển',
    inTransit: 'LOT này đang trên đường chuyển, chưa đến nơi',
    inTransitWhy: 'Hãy xác nhận đến ở tab [Nhận] rồi mới chuyển.',
    unknownBusinessUnit: 'Không xác nhận được đơn vị kinh doanh của chỗ này',
    unknownBusinessUnitWhy:
      'Vẫn còn tồn kho. Phải có thông tin kho mới chuyển được, hãy báo quản trị viên.',
    mixedWarehouse: 'Không chuyển cùng lúc LOT của các kho khác nhau. Hãy tách theo từng kho.',
    name: (item: string, lotNo: string) => (item === '' ? lotNo : `${item} · ${lotNo}`),
    onHand: (qty: string, unit: string) => `Tồn kho ${[qty, unit].join(' ').trim()}`,
    previousLine: 'Dòng trước',
    nextLine: 'Dòng sau',
    qtyLabel: (name: string) => `Số lượng xuất đi của ${name}`,
    remove: 'Bỏ ra',
    problem: {
      notNumber: 'Hãy ghi số lượng bằng chữ số',
      notPositive: 'Số lượng phải lớn hơn 0',
      overStock: (limit: string) => `Không được vượt tồn kho ${limit}`,
    },
  },
  hold: {
    title: (count: number) => `Có ${String(count)} vật tư đang bị tạm giữ`,
    description: 'Vẫn chuyển được. Lý do tạm giữ do bộ phận chất lượng gỡ.',
  },
  to: {
    warehouseLabel: 'Kho đến',
    warehousePlaceholder: 'Hãy chọn kho',
    warehouseLoadFailed: 'Không tải được danh sách kho. Hãy kiểm tra kết nối.',
    arrivedScanLabel: 'Quét vị trí đến',
    scanPlaceholder: 'Hãy quét mã QR của vị trí',
    manualLabel: 'Nhập tay',
    manualSubmit: 'Đưa vào',
    loading: 'Đang tải vị trí',
    loadFailed: 'Không tải được vị trí của kho đến. Hãy kiểm tra kết nối.',
    notFound: (code: string) => `Vị trí ${code} chưa được đăng ký`,
    otherWarehouse: (warehouse: string) => `Không phải vị trí của ${warehouse}`,
    picked: (place: string) => `Vị trí đến ${place}`,

    sameWarehouse: 'Không thể gửi đến kho đang chứa vật tư',
    sameWarehouseWhy: 'Trong cùng một kho, hãy chuyển ở màn hình Chuyển vị trí.',
  },
  submitShip: (count: number) => (count === 0 ? 'Xuất đi' : `Xuất đi (${String(count)})`),
  submitArrive: 'Xong chuyển kho',
  noWorker: 'Hãy xác nhận mã nhân viên trước',
  noLine: 'Hãy quét LOT cần xuất đi và ghi số lượng',
  saveFailed: {
    title: 'Không lưu được lượt chuyển',
    description: 'Chưa được ghi nhận. Hãy thử lại.',
  },
  shipped: {
    title: 'Đã xuất đi',
  },
  sent: {
    title: 'Đã xong lượt chuyển',
  },
  held: {
    title: 'Đã đưa lượt chuyển vào hàng chờ gửi',
    description: 'Sẽ gửi khi có kết nối. Xuất đi và đến nơi sẽ gửi theo đúng thứ tự.',
  },
  rejected: {
    title: 'Không gửi được lượt chuyển',
    description: 'Hãy xem lý do trong bản ghi gửi thất bại. ',
    action: 'Xem bản ghi gửi thất bại',
  },
  another: 'Lượt chuyển tiếp theo',
  result: {
    added: (itemCode: string, qty: string) => `Đã thêm ${itemCode} ${qty} vào danh sách xuất`,
    duplicate: (no: number) => `Vật tư này đã được thêm (No ${String(no)})`,
  },
  tally: {
    title: 'Vật tư đã thêm',
    total: (count: number) => `${String(count)}`,
    columns: { no: 'No', item: 'Mặt hàng', qty: 'Số lượng' },
    open: (itemCode: string, lotNo: string) => `Mở ${itemCode} ${lotNo}`,
  },
  sheet: {
    title: 'LOT xuất',
    fields: {
      itemCode: 'Mã hàng',
      itemName: 'Tên hàng',
      lot: 'LOT',
      from: 'Đi từ',
      onHand: 'Tồn kho',
      qty: 'Số lượng xuất',
    },
    remove: 'Bỏ khỏi danh sách',
  },
  destination: {
    change: 'Đổi',
  },
  arrive: {
    route: (from: string, to: string) => `${from} → ${to}`,
    lots: 'LOT sẽ đến',
  },
  summary: {
    count: (count: number) => `${String(count)} LOT`,
  },
};
