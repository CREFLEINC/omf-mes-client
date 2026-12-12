import type { ko } from '../ko';
import type { Translated } from './translated';

export const pendingCode: Translated<typeof ko.pendingCode> = {
  note: 'Đang chuẩn bị lựa chọn. Khi danh sách mã được chốt thì mục này sẽ chọn được.',
  placeholder: 'Đang chuẩn bị lựa chọn',
};
