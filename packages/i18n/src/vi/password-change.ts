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
    `Từ ${String(minLength)} ký tự trở lên, khác với mật khẩu hiện tại`,
  forcedNotice: 'Bạn đã đăng nhập bằng mật khẩu tạm thời. Hãy đổi sang mật khẩu mới.',
  actions: {
    submit: 'Đổi',
    show: (fieldLabel: string): string => `Hiện ${fieldLabel}`,
    hide: (fieldLabel: string): string => `Ẩn ${fieldLabel}`,
  },
  hints: {
    capsLock: 'Caps Lock đang bật',
  },
  toast: {
    changed: 'Đã đổi mật khẩu. Từ lần đăng nhập sau hãy dùng mật khẩu mới.',
  },
  banner: {
    failureTitle: 'Không đổi được mật khẩu',
    unconfirmedTitle: 'Chưa xác nhận được mật khẩu đã đổi hay chưa',
    networkUnconfirmed:
      'Không có phản hồi nên chưa xác nhận được là đã đổi hay chưa. Có thể đã đổi rồi. Thử lại cũng là cùng một yêu cầu nên không áp dụng hai lần.',
  },
  validation: {
    currentRequired: 'Hãy nhập mật khẩu hiện tại.',
    newRequired: 'Hãy nhập mật khẩu mới.',
    confirmRequired: 'Hãy nhập lại mật khẩu mới.',
    tooShort: (minLength: number): string => `Hãy nhập từ ${String(minLength)} ký tự trở lên.`,
    sameAsCurrent: 'Hãy nhập giá trị khác với mật khẩu hiện tại.',
    confirmMismatch: 'Khác với mật khẩu mới.',
    currentMismatch: 'Mật khẩu hiện tại không đúng.',
  },
};
