import type { ko } from '../ko';
import type { Translated } from './translated';

export const temporaryPutaway: Translated<typeof ko.temporaryPutaway> = {
  title: 'Cất hàng vào vị trí tạm',
  record: 'Cất hàng tạm',
  noTask: {
    title: 'Hãy chọn lệnh cất hàng trước',
    description: 'Hãy chọn lệnh ở màn hình cất hàng và hoàn tất nhập kho rồi quay lại.',
    action: 'Đến cất hàng và hoàn tất nhập kho',
  },
  task: {
    legend: 'Lệnh cần làm',
    qty: (qty: string) => `Số lượng ${qty}`,
    itemLabel: 'Mặt hàng',
    taskNoLabel: 'Số lệnh',
    qtyLabel: 'Số lượng',
    origin: (code: string) => `Lệnh gốc ${code}`,
    anywhere: 'Bất kỳ vị trí nào trong kho',
    already: 'Đã cất hàng tạm rồi',
    alreadyAt: (code: string) => `Vị trí hiện tại ${code}`,
    queued: 'Lệnh này đã có bản ghi cất hàng tạm đang chờ gửi',
    queuedWhy: 'Sẽ gửi khi có kết nối. Ghi thêm lần nữa sẽ thành hai bản ghi.',
  },
  location: {
    legend: 'Vị trí tạm',
    scanLabel: 'Quét mã vị trí tạm',
    scanPlaceholder: 'Hãy quét nhãn vị trí',
    pickLabel: 'Chọn từ danh sách',
    pickPlaceholder: 'Hãy chọn vị trí',
    loading: 'Đang tải vị trí',
    loadFailed: 'Không xác nhận được vị trí. Hãy kiểm tra kết nối.',
    none: 'Kho này chưa đăng ký vị trí nào',
    notFound: (code: string) => `Không tìm thấy vị trí ${code} trong kho này`,
    pickAction: 'Chọn từ danh sách',
    standby: 'Vị trí khác: quét lại',
    locked: 'Quét hoặc chọn vị trí tạm trong danh sách để tiếp tục',
  },
  reason: {
    legend: 'Lý do cất hàng',
    label: 'Lý do',
    loading: 'Đang tải lý do',
    loadFailed: 'Không tải được lý do',
    empty: 'Chưa có lý do nào để chọn. Hãy ghi vào ghi chú.',
    remarksLabel: 'Ghi chú',
    needsOne: 'Hãy chọn lý do hoặc ghi chú',
  },
  submit: 'Đăng ký cất hàng tạm',
  sent: {
    title: 'Đã ghi nhận cất hàng tạm',
    description: 'Hãy chuyển về đúng vị trí ở bước riêng.',
  },
  queued: {
    title: 'Đã đưa cất hàng tạm vào hàng chờ gửi',
    description: 'Sẽ gửi khi có kết nối. Hiện chưa gửi.',
  },
  rejected: {
    title: 'Không gửi được cất hàng tạm',
  },
  saveFailed: {
    title: 'Không lưu được cất hàng tạm',
    description: 'Chưa được ghi nhận. Hãy thử lại.',
  },
  noWorker: 'Hãy xác nhận mã nhân viên trước',
  done: 'Đến màn hình cất hàng',
  lot: {
    open: 'Cất tạm',
    warehouseLegend: 'Kho',
    designatedCount: (count: string) => `${count} vị trí chỉ định`,
    noDesignated: 'Mặt hàng này chưa có vị trí chỉ định',
    defectOnly: 'LOT lỗi chỉ được chọn kho hàng lỗi.',
    none: 'Không có kho nào để chọn',
    chosen: (warehouse: string, qty: string) => `${warehouse}, vị trí toàn kho ${qty}`,
    locked: 'Chọn kho để tiếp tục',
    row: (lotNo: string, warehouse: string, qty: string) =>
      `${lotNo} → ${warehouse}, toàn kho ${qty}`,
    receipt: (receiptNo: string) => `Nhập kho ${receiptNo}`,
  },
};
