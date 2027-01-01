import type { ko } from '../ko';
import type { Translated } from './translated';

export const workResult: Translated<typeof ko.workResult> = {
  withOthers: (itemCode: string, others: number) =>
    `${itemCode} và ${String(others)} mặt hàng khác`,
  received: (what: string) => `Đã nhập kho ${what}`.trim(),
  stored: (what: string) => `Đã nhập kho và cất hàng ${what}`.trim(),
  staged: (what: string) => `Đã nhận ${what} vào khu chờ cất`,
  moved: (what: string) => `Đã chuyển ${what}`.trim(),
  shipped: (what: string) => `Đã gửi ${what}`.trim(),
  issued: (what: string) => `Đã xuất kho ${what}`.trim(),
  counted: (place: string) => `Đã kiểm kê xong ${place}`.trim(),
  waiting: (what: string) => `Chờ gửi ${what}`.trim(),
  sent: (what: string) => `Đã gửi xong ${what}`.trim(),
  waitingHint: 'Sẽ gửi khi có kết nối.',
  at: (place: string) => `Vị trí ${place}`,
  atWarehouse: (place: string, warehouse: string) => `Vị trí ${place}, ${warehouse}`,
  close: 'Đóng thông báo',
};
