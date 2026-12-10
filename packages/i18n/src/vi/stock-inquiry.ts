import type { ko } from '../ko';
import type { Translated } from './translated';

/** PDA tra cứu tồn kho — tồn kho của kho được gán cho PDA này. */
export const stockInquiry: Translated<typeof ko.stockInquiry> = {
  title: 'Tra cứu tồn kho',
  search: {
    label: 'Mã hàng · Tên hàng · Nhãn LOT',
    notFound: (value: string) => `${value} không có tồn kho trong kho này`,
    lookupFailed: 'Không xác nhận được LOT. Hãy kiểm tra kết nối.',
  },
  noWarehouse:
    'Thiết bị chưa được gán kho. Hãy gán kho tại mục quản lý thiết bị trên web quản trị.',
  warehouseLoading: 'Đang xác nhận kho của thiết bị này',
  items: {
    legend: 'Mặt hàng tồn kho',
    loading: 'Đang tải tồn kho',
    loadFailed: 'Không xác nhận được tồn kho. Hãy kiểm tra kết nối.',
    none: 'Kho này không có tồn kho',
    noMatch: (query: string) => `Không có mặt hàng ${query}`,
    columns: { no: 'No', item: 'Mặt hàng', qty: 'Tồn kho' },
    open: (label: string) => `Xem LOT của ${label}`,
  },
  head: { item: 'Mặt hàng', itemName: 'Tên hàng', onHand: 'Tồn kho' },
  lots: {
    legend: 'LOT',
    loading: 'Đang tải LOT',
    loadFailed: 'Không xác nhận được LOT. Hãy kiểm tra kết nối.',
    none: 'Mặt hàng này không có tồn kho theo LOT',
    columns: { no: 'No', lot: 'LOT', location: 'Vị trí', qty: 'Số lượng' },
    noLot: 'Không theo LOT',
  },
  retry: 'Tra cứu lại',
};
