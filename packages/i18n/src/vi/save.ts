import type { ko } from '../ko';
import type { Translated } from './translated';

export const save: Translated<typeof ko.save> = {
  staleToken: 'Đang tải thông tin mới nhất. Lát nữa hãy lưu lại.',
};
