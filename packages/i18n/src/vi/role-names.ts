import type { ko } from '../ko';
import type { Translated } from './translated';

/** 기본 역할 코드별 베트남어 이름. 서버에 베트남어 칸이 없어 화면에서 바꾼다(omf-all-around#501). */
export const roleNames: Translated<typeof ko.roleNames> = {
  ROLE_EXEC_MGR: 'Quản lý điều hành',
  ROLE_SITE_MGR: 'Quản lý hiện trường',
  ROLE_SYS_ADMIN: 'Quản trị hệ thống',
  ROLE_WORKER: 'Nhân viên thực hiện',
};
