import type { ko } from '../ko';

import type { Translated } from './translated';

/**
 * 화면 구성 규범 6장 공용 부품의 문구(`ko/screen-patterns.ts`). 목록 화면 전부가 쓰는 쪽 이동이
 * 여기 있어, 빠지면 베트남어 화면 아래에 한국어가 남는다(#1908).
 */
export const screenPatterns: Translated<typeof ko.screenPatterns> = {
  pageNav: {
    label: 'Chuyển trang',
    /* 칸이 좁은 목록 판에서도 한 줄에 들도록 짧은 말(「Trang đầu」는 두 줄로 접히고 끝이 잘렸다). */
    first: 'Đầu',
    prev: 'Trước',
    next: 'Sau',
    last: 'Cuối',
    position: (page: number, totalPages: number): string =>
      `${String(page)} / ${String(Math.max(totalPages, 1))}`,
    total: (total: number): string => `Tổng ${String(total)} mục`,
    pageSize: 'Số mục mỗi trang',
    pageSizeOption: (size: number): string => `${String(size)} mục`,
  },
  actionBar: {
    region: 'Thao tác cuối trang',
    prev: 'Trước',
    next: (stepName: string): string => `Tiếp: ${stepName}`,
  },
  processPage: {
    steps: 'Các bước xử lý',
    pastSummary: 'Tóm tắt các bước đã qua',
    stepDone: (stepName: string): string => `Quay lại bước ${stepName}`,
  },
  effectList: {
    title: (task: string): string => `Nội dung được áp dụng khi ${task}`,
    excluded: 'Loại trừ',
  },
  bulkResult: {
    summary: (processed: number, partial: number, skipped: number, failed: number): string =>
      `Đã xử lý ${String(processed)} mục, xử lý một phần ${String(partial)} mục, chưa xử lý ${String(skipped)} mục, thất bại ${String(failed)} mục`,
    items: (name: string, done: number, left: number): string =>
      `${name}: đã xử lý ${String(done)} mục, còn lại ${String(left)} mục`,
    outcome: {
      processed: 'Đã xử lý',
      partial: 'Xử lý một phần',
      skipped: 'Chưa xử lý',
      failed: 'Thất bại',
    },
    onlyPartial: 'Chỉ xem xử lý một phần',
    onlySkipped: 'Chỉ xem chưa xử lý',
    onlyFailed: 'Chỉ xem thất bại',
    showAll: 'Xem tất cả',
    close: 'Đóng kết quả',
    fix: 'Mở chỗ cần sửa',
    fixFor: (label: string): string => `Mở chỗ cần sửa của ${label}`,
    narrowed: (label: string): string => `Đang chỉ hiển thị mục ${label}`,
  },
  referencePicker: {
    open: 'Nhấn để tìm',
    select: (label: string): string => `Hãy chọn ${label}`,
    clear: (label: string): string => `Xóa ${label}`,
    keyword: 'Từ khóa',
    keywordPlaceholder: 'Nhập mã hoặc tên',
    search: 'Tìm',
    pick: 'Chọn',
    pickReason: 'Hãy chọn một mục trong danh sách',
    searching: 'Đang tìm',
    empty: (term: string): string =>
      term === '' ? 'Không có kết quả' : `Không có kết quả cho 「${term}」`,
    failed: 'Không tải được danh sách. Hãy tìm lại.',
  },
  dateTimeField: {
    time: (label: string): string => `Giờ ${label}`,
    timePlaceholder: '00:00',
    hour: (label: string): string => `${label} (giờ)`,
    minute: (label: string): string => `${label} (phút)`,
    hourLabel: 'giờ',
    minuteLabel: 'phút',
  },
  timeField: {
    open: (label: string): string => `Chọn ${label}`,
    clear: 'Xóa',
    cancel: 'Hủy',
    confirm: 'Xác nhận',
  },
  autoValue: {
    chip: 'Tự động',
  },
};
