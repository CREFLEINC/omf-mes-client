import type { ko } from '../ko';
import type { Translated } from './translated';

export const autoCloseSetting: Translated<typeof ko.autoCloseSetting> = {
  tableLabel: 'Tự động chốt theo nhà máy',
  columns: {
    plant: 'Nhà máy',
    inbound: 'Tự động chốt nhập kho',
    inboundStart: 'Ngày bắt đầu áp dụng',
    manualClose: 'Nhập kho cần chốt tay',
    workOrder: 'Tự động chốt W/O',
    lastChanged: 'Thay đổi gần nhất',
  },
  options: {
    on: 'Sử dụng',
    off: 'Không sử dụng',
  },
  groupLabel: (plant: string, column: string): string => `${plant} ${column}`,
  values: {
    count: (count: number): string => `${count.toLocaleString('ko-KR')} mục`,
  },
  tags: {
    changed: 'Đã sửa',
  },
  actions: {
    revert: 'Hủy thay đổi',
    save: 'Lưu',
    reload: 'Tải lại',
  },
  state: {
    saved: 'Đã lưu.',
    conflict: 'Người khác đã lưu trước. Hãy tải lại rồi sửa.',
    noPlants: 'Không có nhà máy để thiết lập.',
  },
  discard: {
    title: 'Thay đổi chưa lưu',
    body: 'Nếu rời đi mà không lưu, các thay đổi sẽ bị mất.',
    keep: 'Tiếp tục chỉnh sửa',
    confirm: 'Rời đi không lưu',
  },
  workspace: {
    filter: 'Điều kiện tra cứu',
    list: 'Danh sách nhà máy',
    search: 'Tìm tên nhà máy',
    searchPlaceholder: 'Nhập tên nhà máy',
    apply: 'Tra cứu',
    clear: 'Đặt lại',
    empty: 'Không có nhà máy phù hợp với điều kiện.',
  },
};
