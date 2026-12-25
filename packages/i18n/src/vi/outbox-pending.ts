import type { ko } from '../ko';
import type { Translated } from './translated';

export const outboxPending: Translated<typeof ko.outboxPending> = {
  title: 'Bản ghi chờ gửi',
  listTitle: 'Chờ gửi',
  columns: {
    no: 'No',
    task: 'Công việc',
    occurredAt: 'Ghi lúc',
    worker: 'Mã NV',
  },
  empty: 'Không có bản ghi chờ gửi.',
  sendNow: 'Gửi ngay',
  sendLocked: 'Có kết nối mới gửi được',
  result: {
    sent: (count: number) => `Đã gửi ${String(count)} bản ghi`,
    unreachable: 'Không gửi được. Kiểm tra kết nối rồi bấm lại.',
    rejected: (count: number) =>
      `${String(count)} bản ghi không được đăng ký, đã chuyển sang bản ghi gửi thất bại`,
  },
};
