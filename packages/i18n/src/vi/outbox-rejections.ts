import type { ko } from '../ko';
import type { Translated } from './translated';

export const outboxRejections: Translated<typeof ko.outboxRejections> = {
  title: 'Bản ghi gửi thất bại',
  listTitle: 'Bản ghi chưa được đăng ký',
  columns: {
    time: 'Giờ',
    item: 'Mã hàng',
    content: 'Nội dung',
    qty: 'SL',
    reason: 'Lý do',
  },
  clearAll: 'Xóa tất cả',
  clearConfirm: {
    title: 'Xóa tất cả bản ghi gửi thất bại?',
    body: 'Không thể xem lại bản ghi đã xóa. Vật tư và số lượng tồn kho không thay đổi.',
    cancel: 'Hủy',
    proceed: 'Xóa',
  },
  pieces: (count: number): string => `${String(count)} gói`,
  shortReason: {
    taken: 'Đã lấy đủ',
    noStock: 'LOT hết tồn',
  },
  empty: 'Không có bản ghi gửi thất bại.',
  cascaded: 'Bản ghi trước thất bại nên bản ghi này cũng không gửi được',
  dismiss: 'Bỏ khỏi danh sách',
  details: {
    pane: 'Chi tiết',
    open: (label: string) => `Xem chi tiết ${label}`,
    summary: 'Nội dung',
    occurredAt: 'Thời điểm ghi',
    request: 'Yêu cầu',
    status: 'Mã phản hồi',
    code: 'Mã lỗi',
    scope: 'Trường bị lỗi',
    message: 'Thông báo nhận về',
    key: 'Mã yêu cầu',
    rejectedAt: 'Thời điểm bị trả về',
    none: 'Không có',
  },
  reason: {
    invalid: 'Nội dung đã ghi có vấn đề.',
    conflict: 'Nơi khác đã thay đổi trước.',
    stateLocked: 'Trạng thái hiện tại không cho phép làm việc này.',
    noLeader: 'Bản ghi trước chưa đi nên không có chỗ để gắn vào.',
    unknown: 'Đã gửi nhưng không được đăng ký.',
    cartIssued: 'Xe đẩy này đã xuất kho rồi.',
    issueCancelled: 'Phiếu xuất kho này đã hủy hoặc đang yêu cầu hủy.',
  },
};
