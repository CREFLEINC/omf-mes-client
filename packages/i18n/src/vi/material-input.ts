import type { ko } from '../ko';
import type { Translated } from './translated';

export const materialInput: Translated<typeof ko.materialInput> = {
  title: 'Đưa vật tư vào',
  menuDescription: 'Đưa LOT vật tư vào W/O đang làm',
  amount: (qty: string, uom: string) => `${qty} ${uom}`,

  list: {
    heading: 'W/O đang làm',
    scan: 'Vui lòng quét mã thiết bị',
    scanSub: 'Mở W/O đang làm tại thiết bị',
    loading: 'Đang tải W/O.',
    loadFailed: 'Không tải được W/O.',
    none: 'Không có W/O đang làm',
    columns: { line: 'Chuyền', day: 'Ngày KH', shift: 'Ca', product: 'Mặt hàng SX' },
    filter: {
      equipment: 'Thiết bị',
      item: 'Mặt hàng',
      allEquipments: 'Tất cả thiết bị',
      allItems: 'Tất cả mặt hàng',
    },
    noMatch: 'Không có W/O phù hợp điều kiện',
    notStarted: (count: number) => `Chưa bắt đầu ${String(count)}`,
    open: (workOrderNo: string) => `Mở ${workOrderNo}`,
    equipmentNotFound: (code: string) => `Không tìm thấy thiết bị ${code}`,
    equipmentIdle: (equipment: string) => `${equipment} không có W/O đang làm`,
    equipmentMany: (equipment: string, count: number) =>
      `${equipment} có ${String(count)} W/O đang làm. Vui lòng chọn trong danh sách`,
    showAll: 'Xem tất cả',
  },

  order: {
    scan: 'Vui lòng quét LOT vật tư',
    scanWithMold: 'Vui lòng quét LOT vật tư hoặc khuôn',
    scanSub: 'Quét xong sẽ đăng ký đưa vào ngay',
    loading: 'Đang tải tình hình đưa vật tư vào.',
    loadFailed: 'Không tải được tình hình đưa vật tư vào.',
    checking: 'Đang kiểm tra LOT.',
    notStartedTitle: 'W/O chưa bắt đầu công việc',
    notStartedBody: 'Vui lòng bắt đầu công việc trên POP rồi đưa vật tư vào',
    offlineTitle: 'Mất kết nối nên không thể đưa vật tư vào',
    offlineBody: 'Vui lòng quét lại khi có kết nối',
    needWorker: 'Vui lòng xác nhận mã nhân viên rồi đưa vật tư vào',
  },

  table: {
    item: 'Vật tư cần nạp',
    progress: (done: number, total: number) => `${String(done)}/${String(total)}`,
    short: 'Còn thiếu',
    done: 'Hoàn tất',
    waiting: 'Chờ xuất kho',
    usedOf: (used: string, need: string) => `${used}/${need}`,
    used: (used: string) => `Đã nạp ${used}`,
    cancelColumn: 'Hủy đưa vào',
    cancel: (item: string) => `Hủy đưa vào ${item}`,
    none: 'Không có vật tư cần nạp',
  },

  mold: {
    title: 'Khuôn cần lắp',
    state: 'Trạng thái',
    toScan: 'Cần quét',
    mounted: 'Đã lắp',
    confirmed: (mold: string) => `Đã xác nhận lắp khuôn ${mold}`,
    other: 'Khuôn khác với kế hoạch',
    failed: 'Không xác nhận được việc lắp khuôn',
    planned: (mold: string) => `Khuôn kế hoạch ${mold}`,
    scanned: (mold: string) => `Khuôn đã quét ${mold}`,
    shotCountExceeded: 'Khuôn đã vượt số nhát dập đảm bảo. Vui lòng xem xét thay khuôn',
    notFound: (code: string) => `Không tìm thấy LOT hoặc khuôn ${code}`,
  },

  result: {
    lot: (item: string, lotNo: string) => `${item} ${lotNo}`,
    done: (qty: string) => `Đã đưa vào ${qty}`,
    earlier: (date: string, qty: string) =>
      `Hãy dùng trước vật tư nhập sớm hơn. Ngày nhập hàng ${date}, tồn kho ${qty}`,
    notFound: (code: string) => `Không tìm thấy LOT ${code}`,
    already: 'LOT này đã được đưa vào rồi',
    rejected: 'Không thể đưa LOT này vào',
    qtyUnknown: 'Vui lòng nhập số lượng đưa vào',
    failed: 'Đăng ký đưa vào thất bại. Vui lòng quét lại',
    edit: 'Sửa số lượng',
    undo: 'Hủy đưa vào',
    cancelled: (item: string) => `Đã hủy đưa vào ${item}`,
    cancelFailed: 'Hủy đưa vào thất bại',
    changeFailed: 'Sửa số lượng thất bại. Vui lòng quét lại',
  },

  qty: {
    label: 'Số lượng đưa vào',
    padHead: (item: string) => `Số lượng đưa vào ${item}`,
    save: 'Lưu số lượng',
    back: 'Đóng',
    invalid: 'Vui lòng nhập số lượng lớn hơn 0',
  },

  cancelDialog: {
    title: 'Hủy đưa vào',
    choose: (lotNo: string) => `Chọn ${lotNo}`,
    back: 'Đóng',
    proceed: 'Hủy đưa vào',
    proceedCount: (count: number) => `Hủy đưa vào ${String(count)}`,
    working: 'Đang hủy đưa vào.',
  },
};
