import type { ko } from '../ko';
import type { Translated } from './translated';

/** 작업 목록의 묶음 이름. 현장은 무슨 일을 하러 왔나로 찾는다. */
export const shellHome: Translated<typeof ko.shellHome> = {
  label: 'Danh sách màn hình',
  areas: {
    label: 'Nghiệp vụ',
    inbound: { label: 'Nhập', summary: 'Nhập hàng · LOT vật tư · Sai lệch nhập hàng' },
    warehouse: { label: 'Kho', summary: 'Cất hàng · Chuyển kho · Xuất vật tư · Kiểm kê' },
    shopfloor: {
      label: 'Hiện trường sản xuất',
      summary: 'Nhập kho sản xuất · Chuyển công đoạn · Thiết bị',
    },
    shipping: { label: 'Xuất thành phẩm', summary: 'Nhập thành phẩm · Lấy hàng' },
    count: (count: number) => `${String(count)} màn hình`,
    open: (label: string) => `Xem công việc ${label}`,
  },
  screens: {
    inboundReceipt: 'Quét nhãn LOT quản lý vật tư là đăng ký ngay',
    inboundClose: 'Chốt hoặc hủy chốt LOT nhập hàng đang nhập',
    inboundVariance: 'Ghi nhận nhập hàng khác dự kiến · Không sửa sau khi đăng ký',
    recycleEntry: 'Đăng ký vật liệu tái chế thành lô vật tư',
    putaway: 'Đưa vật tư đã nhập vào vị trí cất và hoàn tất nhập kho',
    temporaryPutaway: 'Để tạm ở vị trí tạm khi chưa cất được vào vị trí',
    putawayHistory: 'Xem lại các lần cất hàng của tôi hoặc của thiết bị này theo ngày',
    stockTransfer: 'Chuyển tồn kho sang kho khác · Quét khi đến nơi',
    locationMove: 'Đổi vị trí vật tư trong kho này',
    materialPicking: 'Xuất kho vật tư, bổ sung kho sản xuất',
    physicalCount: 'Đếm và ghi nhận hàng thực tế tại vị trí',
    materialLocation: 'Tra cứu LOT · mặt hàng đang ở vị trí nào',
    stockInquiry: 'Tra cứu tồn kho theo mặt hàng · LOT của kho này',
    shopfloorReceipt: 'Nhận vật tư vào kho sản xuất',
    repairRoundtrip: 'Quét hàng gửi sửa và hàng sửa xong trở về',
    equipmentInspection: 'Ghi nhận hạng mục kiểm tra thiết bị',
    equipmentFailure: 'Báo cáo hiện tượng hỏng và ảnh',
    productReceipt: 'Nhập kho · cất thành phẩm',
    productPicking: 'Lấy thành phẩm theo chỉ thị xuất hàng',
    productLotSplitConfirm: 'Quét hai nhãn đã tách trên POP để xác nhận',
  },
  settings: {
    label: 'Cài đặt',
    device: 'Thiết bị',
    terminalCode: 'Mã thiết bị',
    language: {
      device: 'Theo ngôn ngữ thiết bị',
      cancel: 'Hủy',
      save: 'Lưu',
    },
    server: {
      label: 'Địa chỉ máy chủ',
      change: 'Đổi địa chỉ',
      placeholder: 'IP:cổng',
      cancel: 'Hủy',
      save: 'Lưu',
      saveAnyway: 'Vẫn lưu',
      checking: 'Đang thử kết nối đến địa chỉ này.',
      invalid: 'Không đọc được địa chỉ',
      unreachable: 'Không kết nối được đến địa chỉ này',
      restore: (address: string) => `Trở về địa chỉ ban đầu (${address})`,
    },
  },
  resume: {
    label: 'Làm tiếp',
    open: (title: string) => `Làm tiếp ${title}`,
  },
  status: {
    label: 'Tình trạng gửi',
    pending: 'Chờ gửi',
    rejected: 'Gửi thất bại',
    count: (count: number) => `${String(count)} bản ghi`,
  },
  workCount: {
    left: 'Việc còn lại',
    label: (name: string, count: number) => `${name}, còn ${String(count)} việc`,
    basisPlant: 'Toàn nhà máy',
  },
};
