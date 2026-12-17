import type { ko } from '../ko';
import type { Translated } from './translated';

export const xrfMaterial: Translated<typeof ko.xrfMaterial> = {
  paneTitle: 'Danh sách vật liệu',
  tableLabel: 'Danh sách vật liệu XRF',
  addTarget: 'Vật liệu',
  filters: {
    searchLabel: 'Tìm vật liệu',
    searchPlaceholder: 'Mã vật liệu · Tên vật liệu',
  },
  fields: {
    materialCode: 'Mã vật liệu',
    materialName: 'Tên vật liệu',
    nameVi: 'Tên tiếng Việt',
    elementCount: 'Số nguyên tố',
    isActive: 'Sử dụng',
    element: 'Nguyên tố',
    upperLimit: 'Giới hạn trên (ppm)',
  },
  loading: {
    list: 'Đang tải danh sách vật liệu',
    detail: 'Đang tải chi tiết vật liệu',
  },
  empty: {
    noneTitle: 'Chưa có vật liệu',
    noneDescription: 'Tạo nhóm giới hạn XRF bằng [+ Vật liệu].',
    noMatchTitle: 'Không có vật liệu phù hợp',
    noMatchDescription: 'Đổi từ khóa tìm kiếm hoặc đặt lại.',
  },
  detail: {
    title: 'Chi tiết vật liệu',
    limitsTitle: 'Giới hạn trên theo nguyên tố',
    limitsLabel: 'Danh sách giới hạn trên theo nguyên tố',
    notSelectedTitle: 'Chọn vật liệu',
    notSelectedDescription: 'Chọn vật liệu trong danh sách để xem giới hạn theo nguyên tố.',
    edit: 'Sửa',
    deactivate: 'Ngừng sử dụng',
    activate: 'Dùng lại',
  },
  form: {
    createTitle: 'Đăng ký vật liệu',
    editTitle: 'Sửa vật liệu',
    basic: 'Thông tin cơ bản',
    limits: 'Giới hạn trên theo nguyên tố',
    codePlaceholder: 'VD: RESIN-PE',
    namePlaceholder: 'VD: Nhựa · PE',
    nameViPlaceholder: 'VD: Nhựa · PE',
    limitAdd: 'Nguyên tố',
    limitsNote: 'Đạt nếu hàm lượng không vượt giới hạn trên hoặc là ND.',
    elementPlaceholder: 'Chọn nguyên tố',
    ppmPlaceholder: 'Giới hạn',
    elementLabel: (n: number) => `Nguyên tố thứ ${String(n)}`,
    ppmLabel: (n: number) => `Giới hạn trên (ppm) của nguyên tố thứ ${String(n)}`,
    limitRemove: (n: number) => `Bỏ nguyên tố thứ ${String(n)}`,
    required: 'Bắt buộc nhập.',
    limitsEmpty: 'Hãy thêm ít nhất một nguyên tố.',
    duplicateElement: 'Nguyên tố này đã có.',
    ppmInvalid: 'Nhập số từ 0 trở lên.',
    elementsLoadFailed: 'Không tải được danh sách nguyên tố.',
    editNote:
      'Giới hạn đã sửa áp dụng cho các lần kiểm tra lưu · xác nhận sau đó; kết quả đã xác nhận giữ nguyên.',
  },
  deactivate: {
    title: 'Ngừng sử dụng vật liệu',
    caption: 'Vật liệu ngừng sử dụng',
    question: 'Ngừng sử dụng vật liệu này?',
    impact:
      'Vật liệu ngừng sử dụng không thể chọn mới cho hạng mục XRF của tiêu chuẩn kiểm tra. Tiêu chuẩn và kết quả đã lưu vẫn dùng giới hạn của vật liệu này.',
    reversible: 'Có thể khôi phục bằng [Dùng lại].',
    confirm: 'Ngừng sử dụng',
  },
};
