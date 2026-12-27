import type { ko } from '../ko';
import type { Translated } from './translated';

export const editability: Translated<typeof ko.editability> = {
  referenced: (count: number | null, capped = false): string =>
    count === null
      ? 'Dữ liệu khác đang dùng mã này nên không đổi được.'
      : capped
        ? `Có hơn ${count.toLocaleString('ko-KR')} nơi đang dùng mã này nên không đổi được.`
        : `Có ${count} nơi đang dùng mã này nên không đổi được.`,
  notCountable: (_count: number | null): string =>
    'Không xác định được có bao nhiêu dữ liệu tham chiếu mã này nên mã bị khóa. Cần thay đổi thì hãy hỏi người phụ trách.',
  receivedFromErp: (_count: number | null): string =>
    'Đây là dữ liệu nhận từ hệ thống ngoài nên không sửa được ở đây. Hãy sửa ở hệ thống gốc.',
  labelIssued: (_count: number | null): string =>
    'Nhãn phát hành bằng mã này đã ra hiện trường nên không đổi được mã. Cần thay đổi thì hãy hỏi người phụ trách.',
  systemOwned: (_count: number | null): string =>
    'Nhóm mã này do hệ thống quản lý nên không sửa được. Cần thay đổi thì hãy hỏi người phụ trách.',
  autoIssued: (_count: number | null): string => 'Mã do máy chủ cấp nên không đổi được.',
  locked: 'Hiện không đổi được mã. Cần thay đổi thì hãy hỏi người phụ trách.',
};
