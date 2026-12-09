import type { ko } from '../ko';
import type { Translated } from './translated';

export const defectReason: Translated<typeof ko.defectReason> = {
  title: 'Lý do không đạt',
  code: 'Mã lỗi',
  qty: 'Số lượng',
  description: 'Nội dung',
  descriptionPlaceholder: 'Vị trí · hình dạng',
  codePlaceholder: 'Chọn mã lỗi',
  add: 'Lỗi',
  remove: (index: number): string => `Xóa lỗi thứ ${String(index)}`,
  noPlan: 'Không có tiêu chuẩn kiểm tra nên hiển thị toàn bộ mã lỗi.',
  emptyList: 'Tiêu chuẩn kiểm tra chưa có mã lỗi nên hiển thị toàn bộ mã lỗi.',
  incomplete: 'Nhập cùng lúc mã lỗi và số lượng (lớn hơn 0).',
  loadFailed: 'Không tải được mã lỗi.',
};
