import type { ko } from '../ko';
import type { Translated } from './translated';

export const notificationCenter: Translated<typeof ko.notificationCenter> = {
  panes: {
    list: 'Danh sách thông báo',
  },
  loading: {
    list: 'Đang tải thông báo',
  },
  fields: {
    periodFrom: 'Ngày bắt đầu tra cứu',
    periodTo: 'Ngày kết thúc tra cứu',
    datePlaceholder: 'Hãy chọn ngày',
    unreadOnly: 'Chỉ chưa xem',
    eventCode: 'Loại thông báo',
  },
  filters: {
    all: 'Tất cả',
    eventsFailed: 'Không tải được danh sách loại thông báo. Không thể lọc theo loại.',
    eventGroup: 'Sự kiện',
    handoverGroup: 'Công việc bàn giao',
  },
  actions: {
    goFirstPage: 'Về trang đầu',
    markAllRead: 'Đánh dấu tất cả đã xem',
    openTarget: (targetTitle: string, action: string): string => `${targetTitle} — ${action}`,
    targetActions: {
      approval: 'Phê duyệt',
      iqcInspection: 'Đánh giá IQC',
      inboundSchedule: 'Mở quản lý nhập kho',
    },
  },
  actionReasons: {
    nothingUnread: 'Đánh dấu tất cả đã xem chỉ dùng được khi có thông báo chưa xem.',
    markingAllRead: 'Đánh dấu tất cả đã xem đang chờ phản hồi. Có phản hồi rồi thì dùng lại được.',
  },
  toast: {
    allRead: (count: number): string => `Đã chuyển ${String(count)} mục sang đã xem`,
  },
  writeError: {
    readTitle: 'Không chuyển được sang đã xem',
    allReadTitle: 'Không chuyển được tất cả sang đã xem',
    readFeedbackTitle: 'Đã chuyển sang đã xem nhưng chưa phản ánh lên màn hình',
    allReadFeedbackTitle: 'Đã chuyển tất cả sang đã xem nhưng chưa phản ánh lên màn hình',
    feedbackDescription: 'Tra cứu lại khoảng thời gian thì sẽ thấy trạng thái mới nhất.',
    notFound: 'Không tìm thấy thông báo đó. Hãy tra cứu lại khoảng thời gian.',
  },
  reasons: {
    periodInvalid:
      'Khoảng thời gian không phải ngày hợp lệ. Hãy chọn lại ngày bắt đầu và ngày kết thúc.',
    periodReversed: 'Ngày kết thúc không được đứng trước ngày bắt đầu.',
  },
  empty: {
    blockedTitle: 'Không tra cứu được với khoảng thời gian này',
    noneTitle: 'Chưa nhận thông báo nào',
    noneDescription:
      'Hãy nới khoảng thời gian hoặc bỏ điều kiện «Chỉ chưa xem» · loại rồi tìm lại.',
    beyondLastTitle: 'Trang này không có thông báo',
    beyondLastDescription: 'Kết quả nằm ở trang trước. Hãy về trang đầu.',
  },
  sort: {
    label: 'Sắp xếp theo thời điểm phát sinh',
    newest: 'Mới nhất',
    oldest: 'Cũ nhất',
  },
  card: {
    read: 'Đã xem',
    unread: 'Chưa xem',
    emptyMessage: 'Thông báo không có nội dung.',
  },
};
