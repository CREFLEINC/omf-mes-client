import type { ko } from '../ko';
import type { Translated } from './translated';

export const masterChange: Translated<typeof ko.masterChange> = {
  title: 'Quản lý thay đổi dữ liệu gốc',
  breadcrumbRoot: 'Dữ liệu gốc',
  fields: {
    periodFrom: 'Ngày bắt đầu tra cứu',
    periodTo: 'Ngày kết thúc tra cứu',
    targetType: 'Loại đối tượng',
    targetId: 'Đối tượng',
    eventType: 'Loại sự kiện',
    performedBy: 'Người thực hiện',
    correlationId: 'Mã tương quan',
  },
  actions: {
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
    viewDiff: 'Xem',
    viewDiffRow: (occurredAt: string): string => `Xem nội dung thay đổi ${occurredAt}`,
    newRevision: 'Phát hành bản sửa đổi mới',
  },
  reasons: {
    searchNeedsPeriod:
      'Tra cứu chỉ dùng được sau khi điền đủ kỳ. Hãy chọn ngày bắt đầu và ngày kết thúc.',
    periodReversed: 'Kết thúc kỳ không được sớm hơn bắt đầu kỳ.',
    newRevisionElsewhere:
      'Không phát hành bản sửa đổi mới ở màn hình này được. Bản sửa đổi được phát hành ở từng màn hình dữ liệu gốc.',
  },
  loading: {
    events: 'Đang tải danh sách lịch sử thay đổi',
  },
  table: {
    occurredAt: 'Thời điểm phát sinh',
    targetType: 'Loại đối tượng',
    targetId: 'Đối tượng',
    eventType: 'Loại sự kiện',
    performedBy: 'Người thực hiện',
    changedKeys: 'Mục đã đổi',
    diff: 'Nội dung thay đổi',
  },
  diff: {
    title: 'Nội dung thay đổi',
    auditEventId: 'Số lịch sử',
    terminalId: 'Máy quét',
    reason: 'Lý do',
    noValuesTitle: 'Không nhận được giá trị trước và sau',
    noValuesDescription: 'Sự kiện này không chứa mục trước và sau thay đổi.',
  },
  filters: {
    all: 'Tất cả',
    optionsNote:
      'Loại đối tượng · loại sự kiện là danh sách tạm, chưa được chốt. Danh sách tạo từ bản ghi trong kỳ đã tra cứu nên giá trị chưa từng được ghi hoặc không có trong kỳ này thì không nằm trong danh sách.',
    chipTargetType: (value: string): string => `Loại đối tượng: ${value}`,
    chipTargetId: (value: string): string => `Đối tượng: ${value}`,
    chipEventType: (value: string): string => `Loại sự kiện: ${value}`,
    chipPerformedBy: (value: string): string => `Người thực hiện: ${value}`,
    chipCorrelationId: (value: string): string => `Mã tương quan: ${value}`,
    chipRemoveTargetType: 'Bỏ điều kiện loại đối tượng',
    chipRemoveTargetId: 'Bỏ điều kiện đối tượng',
    chipRemoveEventType: 'Bỏ điều kiện loại sự kiện',
    chipRemovePerformedBy: 'Bỏ điều kiện người thực hiện',
    chipRemoveCorrelationId: 'Bỏ điều kiện mã tương quan',
  },
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / Tổng ${String(total)}`,
    totalOnly: (total: number): string => `Tổng ${String(total)}`,
  },
  empty: {
    noResultTitle: 'Không có lịch sử thay đổi khớp điều kiện',
    noResultDescription: 'Hãy mở rộng kỳ hoặc giảm bớt điều kiện rồi tra cứu lại.',
    noPeriodTitle: 'Hãy chọn kỳ rồi tra cứu',
    noPeriodDescription: 'Lịch sử thay đổi chỉ tra cứu được khi đã định kỳ.',
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy chuyển về trang đầu.',
  },
  values: {
    empty: '—',
  },
};
