import type { ko } from '../ko';
import type { Translated } from './translated';

export const login: Translated<typeof ko.login> = {
  title: 'Đăng nhập',
  fields: {
    loginId: 'Tên đăng nhập',
    password: 'Mật khẩu',
  },
  actions: {
    submit: 'Đăng nhập',
    showPassword: 'Hiện mật khẩu',
    hidePassword: 'Ẩn mật khẩu',
  },
  hints: {
    capsLock: 'Caps Lock đang bật',
  },
  actionReasons: {
    submitting: 'Đang chờ phản hồi.',
  },
  banner: {
    credentialsTitle: 'Sai thông tin đăng nhập',
    credentials: 'Tên đăng nhập hoặc mật khẩu không đúng. Hãy kiểm tra lại.',
    serverTitle: 'Lỗi máy chủ',
    server:
      'Máy chủ không xử lý được đăng nhập. Hãy thử lại sau, nếu vẫn vậy thì báo cho quản trị viên.',
  },
};
