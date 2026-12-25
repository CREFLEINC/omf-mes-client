import type { ko } from '../ko';
import type { Translated } from './translated';

export const stockInquiry: Translated<typeof ko.stockInquiry> = {
  title: 'Tra cứu tồn kho',
  scan: {
    label: 'Quét nhãn LOT',
    prompt: 'Hãy quét nhãn LOT',
    notFound: (lotNo: string) => `LOT chưa được đăng ký. Số vừa đọc: ${lotNo}`,
  },
  search: {
    label: 'Mã hàng, tên hàng, LOT No.',
    notFound: (value: string) => `Không có mặt hàng hoặc LOT nào khớp với ${value}`,
  },
  noWarehouse:
    'Thiết bị chưa được gán kho. Hãy gán kho tại mục quản lý thiết bị trên web quản trị.',
  noWarehouseHint: 'Quét nhãn LOT để tra cứu vị trí đang lưu.',
  warehouseLoading: 'Đang xác nhận kho của thiết bị này',
  items: {
    legend: 'Mặt hàng tồn kho',
    loading: 'Đang tải tồn kho',
    loadFailed: 'Không xác nhận được tồn kho. Hãy kiểm tra kết nối.',
    none: 'Kho này không có tồn kho',
    noMatch: (query: string) => `Không có mặt hàng ${query}`,
    placesFailed: 'Không tải được tồn kho theo vị trí nên chỉ hiển thị tổng của mặt hàng',
    columns: {
      no: 'No',
      item: 'Mặt hàng',
      location: 'Vị trí',
      qty: 'Tồn kho',
    },
    inTransit: (qty: string) => `Đang chuyển ${qty}`,
    total: (qty: string) => `Tổng ${qty}`,
    noPlace: '—',
    open: (label: string) => `Xem LOT của ${label}`,
  },
  head: { item: 'Mặt hàng', itemName: 'Tên hàng', onHand: 'Tồn kho' },
  lots: {
    legend: 'LOT',
    sameItem: 'LOT cùng mặt hàng trong kho này',
    loading: 'Đang tải LOT',
    loadFailed: 'Không xác nhận được LOT. Hãy kiểm tra kết nối.',
    none: 'Mặt hàng này không có tồn kho theo LOT',
    columns: { no: 'No', lot: 'LOT', location: 'Vị trí', qty: 'Số lượng' },
    noLot: 'Không theo LOT',
  },
  place: {
    head: {
      item: 'Mặt hàng',
      itemName: 'Tên mặt hàng',
      lotNo: 'LOT No.',
    },
    lot: {
      noLot: '(không theo LOT)',
    },
    location: {
      title: 'Vị trí',
      total: (count: number): string => `${String(count)} nơi`,
      depleted: 'Đã hết',
      emptyTitle: 'Không có vị trí nào còn tồn kho',
      emptyDescription: 'LOT đã đăng ký nhưng hiện không có vị trí nào giữ tồn kho.',
    },
    quantity: {
      onHand: 'Tồn',
      available: 'Khả dụng',
      reserved: 'Đã giữ',
      negativeNotice: 'Số lượng tồn đang âm',
    },
    hold: {
      title: 'Đang tạm giữ',
      checking: 'Đang kiểm tra tình trạng tạm giữ',
      unconfirmed: 'Không kiểm tra được tình trạng tạm giữ',
      unconfirmedDescription: 'Có thể đang bị giữ, hãy kiểm tra sau khi có kết nối rồi mới chuyển.',
      unconfirmedCaution: 'Có thể đang bị giữ, hãy kiểm tra rồi mới chuyển.',
      wholeLot: 'Tạm giữ toàn bộ',
      quantity: (amount: string): string => `Tạm giữ ${amount}`,
      releaseCondition: (condition: string): string => `Điều kiện gỡ: ${condition}`,
    },
    loading: 'Đang tra cứu',
    loadFailed: {
      title: 'Không tra cứu được',
      retry: 'Thử lại',
    },
    offline: {
      title: 'Ngoại tuyến nên không tra cứu được',
      description: 'Không có dữ liệu lưu sẵn. Hãy thử lại khi có kết nối.',
      retry: 'Thử lại',
    },
  },
  retry: 'Tra cứu lại',
};
