import type { ko } from '../ko';
import type { Translated } from './translated';

export const session: Translated<typeof ko.session> = {
  restoring: 'Đang kiểm tra trạng thái đăng nhập.',
  unknown: {
    title: 'Không kiểm tra được trạng thái đăng nhập',
    body: 'Không kết nối được máy chủ nên chưa rõ hiện có đang đăng nhập hay không. Hãy thử lại sau.',
    retry: 'Thử lại',
  },
  actions: {
    signOut: 'Đăng xuất',
    changePassword: 'Đổi mật khẩu',
  },
  signOutFailure: {
    title: 'Chưa đăng xuất được',
    body: 'Vẫn đang ở trạng thái đăng nhập. Hãy thử lại.',
  },
};
