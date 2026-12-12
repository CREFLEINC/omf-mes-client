import type { ko } from '../ko';
import type { Translated } from './translated';

export const passwordChange: Translated<typeof ko.passwordChange> = {
  title: 'Đổi mật khẩu',
  fields: {
    currentPassword: 'Mật khẩu hiện tại',
    newPassword: 'Mật khẩu mới',
    confirmPassword: 'Xác nhận mật khẩu mới',
  },
  notice: (minLength: number): string =>
    `Phải dài từ ${String(minLength)} ký tự trở lên và phải khác mật khẩu hiện tại. Không có quy tắc bắt buộc trộn nhiều loại ký tự.`,
  actions: {
    submit: 'Đổi',
  },
  toast: {
    changed: 'Đã đổi mật khẩu. Từ lần đăng nhập sau hãy dùng mật khẩu mới.',
  },
  banner: {
    failureTitle: 'Không đổi được mật khẩu',
    unconfirmedTitle: 'Chưa xác nhận được mật khẩu đã đổi hay chưa',
    networkUnconfirmed:
      'Không có phản hồi nên chưa xác nhận được là đã đổi hay chưa. Có thể đã đổi rồi — thử lại cũng là cùng một yêu cầu nên không áp dụng hai lần.',
  },
  actionReasons: {
    incomplete:
      'Đổi chỉ dùng được khi đã nhập đủ mật khẩu hiện tại, mật khẩu mới và xác nhận mật khẩu mới.',
    submitting: 'Đổi đang chờ phản hồi. Có phản hồi rồi thì dùng lại được.',
    invalid: 'Đổi dùng được khi đã sửa các lỗi hiện ở từng ô.',
  },
  validation: {
    tooShort: (minLength: number): string =>
      `Mật khẩu mới phải dài từ ${String(minLength)} ký tự trở lên.`,
    sameAsCurrent: 'Mật khẩu mới trùng với mật khẩu hiện tại. Hãy nhập giá trị khác.',
    confirmMismatch: 'Mật khẩu mới và giá trị xác nhận khác nhau.',
    currentMismatch: 'Mật khẩu hiện tại không đúng.',
  },
};
