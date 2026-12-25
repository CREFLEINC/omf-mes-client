import type { ko } from '../ko';
import type { Translated } from './translated';

export const stockInquiry: Translated<typeof ko.stockInquiry> = {
  title: 'Tra cứu tồn kho',
  scan: {
    label: 'Quét nhãn LOT hoặc vị trí',
    prompt: 'Hãy quét nhãn LOT hoặc vị trí',
    notFound: (code: string) => `LOT hoặc vị trí chưa được đăng ký. Số vừa đọc: ${code}`,
  },
  search: {
    label: 'Mã hàng, tên hàng, LOT No.',
    notFound: (value: string) => `Không có mặt hàng hoặc LOT nào khớp với ${value}`,
  },
  noWarehouse:
    'Thiết bị chưa được gán kho. Hãy gán kho tại mục quản lý thiết bị trên web quản trị.',
  noWarehouseHint: 'Quét nhãn LOT hoặc nhãn vị trí để tra cứu tồn kho.',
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
    legend: 'LOT trong kho này',
    sameItem: 'LOT cùng mặt hàng trong kho này',
    loading: 'Đang tải LOT',
    loadFailed: 'Không xác nhận được LOT. Hãy kiểm tra kết nối.',
    none: 'Kho này không có tồn kho của mặt hàng này',
    columns: {
      no: 'No',
      lot: 'LOT',
      location: 'Vị trí',
      status: 'Trạng thái',
      qty: 'Số lượng',
    },
    noLot: 'Không theo LOT',
  },
  status: {
    defective: 'Lỗi',
    scrapped: 'Hủy',
    inspectionPending: 'Chờ kiểm tra',
    held: 'Tạm giữ',
    partlyHeld: 'Giữ một phần',
    blocked: 'Bị chặn',
  },
  elsewhere: {
    legend: 'Tồn kho ở kho khác',
    none: 'Không có tồn kho ở kho khác',
    loadFailed: 'Không tải được tồn kho ở kho khác',
    columns: { warehouse: 'Kho', onHand: 'Tồn kho', available: 'Khả dụng' },
  },
  location: {
    place: 'Vị trí',
    warehouse: 'Kho',
    legend: 'LOT đang lưu',
    none: 'Vị trí này không có tồn kho',
    systemPlace: { PUTAWAY_STAGING: 'Chờ cất hàng', WAREHOUSE_WHOLE: 'Toàn kho' },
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
