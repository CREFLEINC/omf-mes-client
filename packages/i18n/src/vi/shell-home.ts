import type { ko } from '../ko';
import type { Translated } from './translated';

export const shellHome: Translated<typeof ko.shellHome> = {
  label: 'Danh sách màn hình',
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
  version: (name: string) => `Phiên bản ${name}`,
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
    label: (name: string, count: number) => `${name}, còn ${String(count)} việc`,
    basisPlant: 'Toàn nhà máy',
  },
};
