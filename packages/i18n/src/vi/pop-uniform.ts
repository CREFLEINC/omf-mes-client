import type { ko } from '../ko';
import type { Translated } from './translated';

export const popUniform: Translated<typeof ko.popUniform> = {
  scan: {
    ready: 'Chờ quét',
    done: 'Đã quét',
    checking: 'Đang kiểm tra',
    checkingMore: (count: number): string => `Đang kiểm tra, chờ ${String(count)}`,
    timedOut: 'Máy chủ không phản hồi nên đã dừng tra cứu. Vui lòng quét lại.',
    missed: (count: number, codes: string): string =>
      `${String(count)} lượt quét chưa xử lý được: ${codes}`,
    dismissMissed: 'Xác nhận',
    manual: 'Nhập tay',
    search: 'Tìm',
    clear: 'Xóa giá trị quét',
    manualTitle: (label: string): string => `Nhập ${label}`,
    manualPlaceholder: (label: string): string => `Hãy nhập ${label}`,
  },
  keypad: {
    noTarget: 'Hãy chạm vào ô cần nhập',
    clearAll: 'Xóa hết',
    backspace: 'Xóa một ký tự',
    region: 'Bàn phím số',
    enter: 'Enter',
    enterLabel: 'Sang ô tiếp theo',
  },
  textKeyboard: {
    region: 'Bàn phím chữ',
    shift: 'Chữ hoa',
    shiftLocked: 'Khóa chữ hoa',
    lang: 'EN/VI/한',
    symbols: 'Ký hiệu',
    space: 'Dấu cách',
  },
  search: {
    clear: 'Xóa từ khóa',
  },
  pager: {
    total: (total: number): string => `Tổng ${String(total)}`,
    position: (page: number, pages: number): string =>
      `${String(page)} / ${String(Math.max(pages, 1))}`,
    prev: 'Trang trước',
    next: 'Trang sau',
  },
  scrollList: {
    region: (label: string): string => `Di chuyển ${label}`,
    position: (first: number, last: number, total: number, unit = ''): string =>
      `${String(first)}~${String(last)} / ${String(total)}${unit === '' ? '' : ` ${unit}`}`,
    up: 'Lên',
    down: 'Xuống',
  },
  workState: {
    label: 'Công việc',
    running: 'Đang làm',
    stopped: 'Tạm dừng',
    notStarted: 'Chưa bắt đầu',
    none: 'Không có công việc đang thực hiện',
    startedAt: (time: string): string => `bắt đầu ${time}`,
  },
  dialog: {
    cancel: 'Hủy',
    close: 'Đóng',
    confirm: 'Xác nhận',
  },
  pick: {
    search: (title: string): string => `Tìm ${title}`,
    empty: 'Không có mục phù hợp',
  },
  fold: {
    fold: (name: string): string => `Thu gọn ${name}`,
    open: (name: string): string => `Mở ${name}`,
  },
  order: {
    label: 'Sắp xếp',
    newest: 'Mới nhất',
    oldest: 'Cũ nhất',
  },
  help: 'Trợ giúp',
  remove: 'Bỏ',
};
