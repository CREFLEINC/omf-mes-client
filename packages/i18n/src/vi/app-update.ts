import type { ko } from '../ko';
import type { Translated } from './translated';

export const appUpdate: Translated<typeof ko.appUpdate> = {
  available: 'Đã có phiên bản mới',
  update: 'Cập nhật',
  later: 'Để sau',
  requiredTitle: 'Cần cập nhật để tiếp tục sử dụng',
  sendFirst: (count: number) => `Hãy gửi ${String(count)} bản ghi chưa gửi trước`,
  sendNow: 'Gửi',
  rejectedKept: (count: number) =>
    `${String(count)} bản ghi bị từ chối vẫn được giữ sau khi cập nhật`,
  downloading: (percent: number) => `Đang tải ${String(percent)}%`,
  retryDownload: 'Tải lại',
  damaged: 'Tệp tải về bị lỗi. Vui lòng tải lại.',
  allowInstall: 'Hãy bật cho phép cài đặt cho ứng dụng này',
  openSettings: 'Mở cài đặt',
  installing: 'Đang mở màn hình cài đặt…',
  installFailed: 'Không cài đặt được',
  retryInstall: 'Cài lại',
};
