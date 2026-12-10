import type { ko } from '../ko';
import type { Translated } from './translated';

/** P-05-03 Phát hành nhãn QR khuôn. 「툴」은 `công cụ`, 금형 QR 자리만 `khuôn`(tool-usage 와 같다). */
export const popToolLabel: Translated<typeof ko.popToolLabel> = {
  title: 'Phát hành nhãn QR khuôn',

  tabs: {
    label: 'Chế độ xem',
    unprinted: 'Chờ phát hành',
    printed: 'Phát hành lại',
  },
  search: {
    label: 'Mã hoặc tên công cụ',
    filtered: (query: string) => `Kết quả tìm theo ${query}.`,
    clearFilter: 'Xem tất cả',
    notFound: 'Không phải công cụ đã đăng ký. Hãy kiểm tra mã công cụ.',
  },
  table: {
    label: 'Danh sách công cụ',
    select: 'Chọn',
    toolCode: 'Mã công cụ',
    toolName: 'Tên công cụ',
    toolType: 'Loại công cụ',
    cavityCount: 'Số khoang',
    issueCount: 'Số lần phát hành',
    lastIssuedAt: 'Lần phát hành gần nhất',
    issueCountValue: (count: number) => `${String(count)} lần`,
    printFailed: 'In lỗi',
    choose: (toolCode: string) => `Chọn ${toolCode}`,
  },
  empty: {
    unprintedTitle: 'Không có công cụ nào cần phát hành nhãn.',
    unprintedBody: 'Đã phát hành nhãn cho tất cả công cụ đã đăng ký.',
    printedTitle: 'Không có công cụ nào đã phát hành nhãn.',
    printedBody: 'Phát hành nhãn ở mục Chờ phát hành thì công cụ sẽ hiện ở đây.',
    searchTitle: (tab: string) => `Không có công cụ cần tìm trong ${tab}.`,
    searchNone: 'Hãy kiểm tra mã hoặc tên công cụ.',
    loadFailedTitle: 'Không tải được danh sách công cụ.',
    loadFailedBody: 'Hãy kiểm tra kết nối rồi tải lại.',
    retry: 'Tải lại',
  },
  reasons: {
    label: 'Lý do in lại',
    title: 'Chọn lý do in lại',
    need: 'Hãy chọn lý do',
    confirm: (count: number) => `In lại ${String(count)} tờ`,
  },
  bar: {
    label: 'Thao tác',
    selectAll: (count: number) => `Chọn tất cả (${String(count)})`,
    clearSelection: 'Bỏ chọn',
    print: (count: number) => `Phát hành ${String(count)} nhãn`,
    printNone: 'Phát hành nhãn',
    reprint: (count: number) => `In lại ${String(count)} tờ`,
    reprintNone: 'In lại',
    running: (done: number, total: number) => `Đang in nhãn ${String(done)} / ${String(total)}`,
  },
  result: {
    printed: (count: number) => `Đã phát hành ${String(count)} nhãn. Hãy dán lên khuôn.`,
    reprinted: (count: number) =>
      `Đã in lại ${String(count)} nhãn. Hãy gỡ nhãn cũ và dán nhãn mới.`,
    partial: (total: number, printed: number, failed: number) =>
      `Trong ${String(total)} tờ: in được ${String(printed)}, không in được ${String(failed)}. Hãy kiểm tra kết nối máy in và giấy.`,
    notSent: (count: number) => ` ${String(count)} tờ chưa gửi vẫn còn nguyên.`,
    forbidden: 'Thiết bị này không có quyền phát hành nhãn. Hãy báo cho quản trị viên.',
    issueFailed: (count: number, reason: string) =>
      `${String(count)} tờ không phát hành được${reason === '' ? '' : ` (${reason})`}.`,
  },
};
