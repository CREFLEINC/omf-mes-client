import type { ko } from '../ko';
import type { Translated } from './translated';

export const stateLocked: Translated<typeof ko.stateLocked> = {
  title: 'Trạng thái hiện tại không cho phép lưu',
  description:
    'Trạng thái hiện tại của mục này không cho phép thay đổi. Hãy kiểm tra trạng thái trước.',
};
