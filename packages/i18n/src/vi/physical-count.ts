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
    none: 'Không có đợt kiểm kê đang mở',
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
    empty: 'Vị trí này không có dòng kiểm kê nào. Nếu có hàng thực tế, hãy quét LOT để thêm.',
    systemPlace: { PUTAWAY_STAGING: 'Chờ cất hàng', WAREHOUSE_WHOLE: 'Toàn kho' },
    unassigned: 'Chưa chỉ định vị trí',
    countSystemPlace: (place: string) => `Kiểm kê: ${place}`,
  },
  scan: {
    label: 'Quét vị trí hoặc LOT',
    prompt: 'Hãy quét mã QR vị trí hoặc nhãn LOT',
    notFound: (code: string) => `Không tìm thấy vị trí hoặc LOT ${code}`,
    failed: 'Không tra cứu được mã đã quét. Hãy kiểm tra kết nối rồi quét lại.',
    placeFirst: 'Hãy quét vị trí trước rồi quét LOT',
    waitLines: 'Hãy quét lại LOT sau khi tải xong các dòng kiểm kê',
    lotAdded: (lotNo: string) => `Đã thêm LOT ngoài danh sách. ${lotNo}`,
    refused: {
      waiting: (lotNo: string) => `LOT đang chờ kiểm tra nhập nên không thể thêm. ${lotNo}`,
      voided: (lotNo: string) => `LOT đã bị hủy nên không thể thêm. ${lotNo}`,
      itemType: (type: string, lotNo: string) =>
        `Không phải loại hàng (${type}) được để trong kho này nên không thể thêm. ${lotNo}`,
      otherWarehouse: (warehouses: string, lotNo: string) =>
        `LOT đang có tồn kho ở kho khác (${warehouses}) nên không thể thêm. ${lotNo}`,
      otherWarehouseAny: (lotNo: string) =>
        `LOT đang có tồn kho ở kho khác (kể cả nhà máy khác) nên không thể thêm. ${lotNo}`,
      itemTypeAny: (lotNo: string) =>
        `Không phải loại hàng được để trong kho này nên không thể thêm. ${lotNo}`,
      noStock: (lotNo: string) =>
        `LOT không còn tồn kho (đã đưa vào sản xuất · đã xuất) nên không thể thêm. ${lotNo}`,
      stockFailed:
        'Không kiểm tra được tồn kho của LOT nên chưa thêm. Vui lòng kiểm tra kết nối và quét lại.',
    },
    itemTypes: {
      FINISHED: 'Thành phẩm',
      MERCHANDISE: 'Hàng hóa',
      SEMI_FINISHED: 'Bán thành phẩm',
      RAW_MATERIAL: 'Nguyên liệu',
      SUBSIDIARY_MATERIAL: 'Vật tư phụ',
    } as Readonly<Record<string, string>>,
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
    page: {
      previous: 'Trang trước',
      next: 'Trang sau',
      at: (page: number, total: number) => `${String(page)} / ${String(total)}`,
    },
    recheck: 'Tồn kho đã thay đổi nên đã tải lại. Hãy kiểm tra số lượng và lý do chênh lệch.',
  },
  submit: 'Xong vị trí này',
  noWorker: 'Hãy xác nhận mã nhân viên trước',
  saveFailed: {
    title: 'Không lưu được số lượng thực tế',
    description: 'Chưa được ghi nhận. Hãy thử lại.',
  },
  sent: {
    partlyTitle: 'Đã lưu số lượng đã nhập',
    left: (count: string) => `Vị trí này còn ${count} dòng chưa đếm.`,
  },
  rejected: {
    title: 'Không gửi được số lượng thực tế',
  },
  keepCounting: 'Đếm tiếp',
  another: 'Vị trí tiếp theo',
  backToPlans: 'Về danh sách kiểm kê',
};
