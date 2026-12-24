import type { ko } from '../ko';
import type { Translated } from './translated';

export const erpRefresh: Translated<typeof ko.erpRefresh> = {
  button: 'Làm mới ERP',
  busy: 'Đang kiểm tra ERP',
  targets: {
    purchaseOrder: 'Đơn mua hàng',
    productionOrder: 'ERP W/O',
    salesOrder: 'ERP S/O',
  },
  done: {
    applied: (name: string, count: number): string =>
      `Đã áp dụng ${count.toLocaleString('ko-KR')} ${name}.`,
    none: (name: string): string => `Không có thay đổi ${name}.`,
    withFailures: (name: string, applied: number, failed: number): string =>
      `Đã áp dụng ${applied.toLocaleString('ko-KR')} ${name}, ${failed.toLocaleString('ko-KR')} mục không áp dụng được.`,
    failed: (name: string): string => `Nhận ${name} thất bại. Vui lòng thử lại sau.`,
    slow: (name: string): string => `Việc nhận ${name} chưa xong. Vui lòng làm mới lại sau.`,
    running: (name: string): string => `Đang nhận ${name}. Sẽ báo lại khi xong.`,
    reloaded: 'Đã tải lại danh sách.',
  },
  requestFailed: {
    forbidden: 'Không có quyền làm mới ERP nên chỉ tải lại danh sách.',
    disabled: 'Liên kết ERP đang tắt nên chỉ tải lại danh sách.',
    other: 'Không gửi được yêu cầu tới ERP nên chỉ tải lại danh sách.',
  },
};
