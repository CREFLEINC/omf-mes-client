import type { ko } from '../ko';
import type { Translated } from './translated';

export const deviceRegistration: Translated<typeof ko.deviceRegistration> = {
  title: 'Đăng ký máy',
  checking: 'Đang kiểm tra trạng thái đăng ký',
  unregistered: {
    title: 'Máy này chưa được đăng ký',
  },
  code: {
    label: 'Mã đăng ký',
    submit: 'Đăng ký bằng mã',
    switch: 'Nhập mã đăng ký trực tiếp',
  },
  camera: {
    start: 'Quay lại quét QR',
    preparing: 'Đang chuẩn bị camera',
    unsupported: 'Máy này không dùng được nhận dạng camera',
    failed: 'Tạm thời không dùng được camera',
    stalled: 'Nếu màn hình camera bị đen, hãy thử lại',
    denied: 'Không có quyền camera nên không đọc được mã QR đăng ký',
  },
  localNetwork: {
    denied: 'Không có quyền Thiết bị ở gần nên có thể không kết nối được trong mạng nội bộ',
  },
  offline: {
    title: 'Không có kết nối nên không thể đăng ký',
  },
  receiving: {
    title: 'Đang nhận thông tin nhân viên',
  },
  rejected: {
    title: 'Không xác nhận được mã đăng ký',
  },
  wrongType: {
    title: 'Không phải mã đăng ký dành cho máy di động',
  },
  retry: 'Thử lại',
  terminal: {
    label: 'Máy',
  },
  registered: {
    title: 'Đã đăng ký',
    confirm: 'Xác nhận',
  },
  signIn: {
    title: 'Xác nhận mã nhân viên',
    label: 'Mã nhân viên',
    confirm: 'Xác nhận',
    change: 'Đổi người dùng',
    toWork: 'Đến danh sách công việc',
    unknown: 'Mã nhân viên chưa đăng ký hoặc đã nghỉ việc',
    noDirectory: 'Chưa nhận được thông tin nhân viên',
    keypad: {
      label: 'Nhập mã nhân viên',
      backspace: 'Xóa một ký tự',
      clear: 'Xóa hết',
    },
    unregister: {
      open: 'Hủy đăng ký thiết bị',
      title: 'Hủy đăng ký thiết bị này?',
      notice:
        'Sau khi hủy đăng ký, không thể sử dụng thiết bị này.\nĐể dùng lại, cần xin mã QR đăng ký mới từ quản trị viên.',
      pending: (count: string) => `${count} bản ghi chưa gửi sẽ mất`,
      returned: (count: string) => `${count} bản ghi gửi thất bại cũng sẽ mất`,
      counting: 'Đang đếm các bản ghi chưa gửi',
      failed: 'Không thể hủy đăng ký. Hãy thử lại',
      blocked: {
        title: 'Không thể hủy đăng ký thiết bị',
        pending: (count: string) => `Còn ${count} bản ghi chưa gửi`,
        returned: (count: string) => `Còn ${count} bản ghi gửi thất bại`,
        notice:
          'Hãy gửi hết các bản ghi đang chờ gửi và bỏ các bản ghi gửi thất bại khỏi danh sách, rồi thử lại.',
        close: 'Đóng',
      },
      code: {
        label: 'Mã thiết bị',
        prompt: (code: string) => `Để hủy đăng ký, hãy nhập mã thiết bị này (${code}).`,
      },
      confirm: 'Hủy đăng ký',
      cancel: 'Quay lại',
    },
    current: {
      label: 'Nhân viên hiện tại',
      notice: 'Mọi ghi nhận trên máy này sẽ mang mã nhân viên đó.',
    },
  },
  device: {
    label: 'Thông tin máy',
    unknown: 'Không đọc được thông tin máy',
  },
};
