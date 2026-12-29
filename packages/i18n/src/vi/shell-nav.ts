import type { ko } from '../ko';
import type { Translated } from './translated';

export const shellNav: Translated<typeof ko.shellNav> = {
  search: {
    label: 'Tìm menu',
    placeholder: 'Tìm menu',
    empty: 'Không có màn hình nào khớp. Hãy thử nhập một phần của tên.',
  },
  iqcPending: (count: number) => `IQC chờ ${String(count)}`,
  pqcPending: (count: number) => `PQC chờ ${String(count)}`,
  oqcPending: (count: number) => `OQC chờ ${String(count)}`,
  inspectionPending: (count: number) => `Chờ kiểm tra ${String(count)}`,
  inboundNeedsCheck: (count: number) => `Chốt nhập kho cần kiểm tra ${String(count)}`,
  approvalPending: (count: number) => `Chờ phê duyệt ${String(count)}`,
  notificationUnread: (count: number) => `Thông báo chưa xác nhận ${String(count)}`,
  group: {
    name: (label: string, count: number) => `${label} (${String(count)} màn hình)`,
    hasWork: 'Có việc đang chờ',
  },
  version: {
    release: (version: string) => `Phiên bản ${version}`,
    dev: 'Bản dựng phát triển',
  },
  openScreens: {
    label: 'Màn hình đang mở',
    close: (name: string) => `Đóng ${name}`,
    closeOthers: 'Đóng các màn hình khác',
  },
};
