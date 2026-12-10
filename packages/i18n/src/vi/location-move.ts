import type { ko } from '../ko';
import type { Translated } from './translated';

/** 위치 이동. 이 PDA 에 지정된 창고 안에서 자재 LOT 의 위치를 바꾼다. */
export const locationMove: Translated<typeof ko.locationMove> = {
  title: 'Chuyển vị trí',
  scan: {
    label: 'Quét nhãn LOT vật tư hoặc nhãn vị trí',
    prompt: 'Hãy quét nhãn LOT vật tư hoặc nhãn vị trí đến',
    manualLabel: 'Nhập tay',
    manualSubmit: 'Nhập',
    checking: 'Đang kiểm tra nhãn',
    unknown: 'Nhãn chưa được đăng ký',
    close: 'Đóng thông báo',
  },
  place: {
    label: 'Vị trí đến',
    empty: 'Hãy quét nhãn vị trí',
    picked: (place: string) => `Đã chọn vị trí đến ${place}`,
    loadFailed: 'Không xác nhận được vị trí. Hãy kiểm tra kết nối.',
  },
  tally: {
    title: 'Danh sách chuyển',
    empty: 'Hãy quét LOT vật tư cần chuyển',
    from: 'Vị trí hiện tại',
    qtyLabel: (name: string) => `Số lượng chuyển ${name}`,
  },
  added: (itemCode: string, qty: string) => `Đã thêm ${itemCode} ${qty} vào danh sách chuyển`,
  submit: (count: number) => (count === 0 ? 'Chuyển vị trí' : `Chuyển vị trí (${String(count)})`),
  sheet: {
    title: 'LOT chuyển',
    qty: 'Số lượng chuyển',
  },
  problem: {
    otherWarehouse: 'Không phải vị trí của kho này',
    otherWarehouseWhy: 'Hãy chuyển sang kho khác ở màn hình Chuyển tồn kho.',
    notStockable: 'Không thể đặt vật tư tại vị trí này',
    notStockableWhy: 'Hãy quét nhãn của vị trí dùng để đặt vật tư.',
    samePlace: (no: number) => `Vật tư đã ở vị trí này (No ${String(no)})`,
    alreadyThere: 'Vật tư này đã ở vị trí đến',
    notMyWarehouse: 'Không phải vật tư của kho này',
    notMyWarehouseWhy: 'Chỉ chuyển vị trí được trong kho đã gán cho thiết bị này.',
    noWarehouse: 'Thiết bị này chưa được gán kho',
    noWarehouseWhy: 'Chỉ chuyển vị trí được trên thiết bị đã gán kho. Hãy báo cho quản trị viên.',
    unknownWarehouse: 'Không xác nhận được kho của thiết bị này',
    unknownWarehouseWhy: 'Vui lòng thử lại sau.',
    inTransitWhy: 'Hãy xử lý đến nơi ở tab Nhận của Chuyển tồn kho rồi chuyển.',
  },
  held: {
    title: 'Đã lưu lượt chuyển vào hàng chờ gửi',
    description: 'Sẽ gửi khi có kết nối.',
  },
};
