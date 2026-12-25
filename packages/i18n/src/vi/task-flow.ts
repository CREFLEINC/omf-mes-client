import type { ko } from '../ko';
import type { Translated } from './translated';

export const taskFlow: Translated<typeof ko.taskFlow> = {
  header: {
    label: 'Công việc đang xử lý',
    more: 'Chi tiết',
    less: 'Thu gọn',
    progress: (done: number, total: number) => `Xong ${String(done)}/${String(total)}`,
  },
  scanZone: 'SCAN',
  rejectedNotice: {
    action: 'Xem bản ghi',
    actionLabel: 'Xem bản ghi gửi thất bại',
  },
  step: (index: number, total: number) => `Bước ${String(index)}/${String(total)}`,
  record: {
    andMore: (first: string, rest: number) => `${first} và ${String(rest)} mục khác`,
    count: (count: number) => `${String(count)} mục`,
  },
  discard: {
    title: 'Xóa nội dung đang làm?',
    body: 'Nội dung đã quét hoặc đã nhập sẽ không được lưu.',
    cancel: 'Hủy',
    proceed: 'Xóa',
  },
};
