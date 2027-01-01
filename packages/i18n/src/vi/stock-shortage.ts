import type { ko } from '../ko';
import type { Translated } from './translated';

export const stockShortage: Translated<typeof ko.stockShortage> = {
  name: 'Thiếu thực tế',
  title: 'Thiếu hàng thực tế',
  card: (item: string) => `Vị trí của ${item}`,
  at: (place: string, qty: string) => `${place}, tồn hệ thống ${qty}`,
  reasons: { NOT_FOUND: 'Không có hàng', DEFECTIVE: 'Hàng lỗi, không dùng' },
  cancel: 'Hủy',
  loadFailed: 'Không kiểm tra được tồn hệ thống. Hãy đóng cửa sổ rồi mở lại.',
  unknown: 'Không xác nhận được đã lưu hay chưa. Hãy bấm lại.',
  failed: 'Không lưu được. Hãy bấm lại.',
  recorded: (qty: string) => `Đã ghi thiếu thực tế ${qty}`,
  atPlace: (qty: string) => `Thiếu thực tế ${qty}`,
  found: {
    title: 'Hàng đã ghi thiếu thực tế',
    at: (place: string, qty: string) => `${place}, ${qty}`,
    ask: 'Hủy ghi nhận và lấy hàng?',
    close: 'Đóng',
    proceed: 'Hủy và lấy hàng',
  },
};
