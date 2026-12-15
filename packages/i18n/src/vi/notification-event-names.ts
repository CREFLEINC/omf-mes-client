import type { ko } from '../ko';
import type { Translated } from './translated';

/** 알림 이벤트 코드별 베트남어 이름. 서버에 베트남어 칸이 없어 화면에서 바꾼다(omf-all-around#501). */
export const notificationEventNames: Translated<typeof ko.notificationEventNames> = {
  WORK_SESSION_STARTED: 'Chạy sản xuất',
  WORK_SESSION_STOPPED: 'Dừng sản xuất',
  WORK_SESSION_ENDED: 'Kết thúc công việc',
  WORK_ORDER_CLOSED: 'Đóng sản xuất',
  EQUIPMENT_BREAKDOWN_OCCURRED: 'Thiết bị hỏng',
  APPROVAL_ACTION_REQUIRED: 'Yêu cầu phê duyệt · đến lượt duyệt',
};
