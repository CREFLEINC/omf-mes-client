import { useSession } from '../../patterns/session';
import { MaterialIssueStatusScreen } from './screen';

/**
 * 만들기 권한 — 추가 출고 요청(W-02-10)의 화면 코드. 「출고 요청」 탭은 출고 요청 현황(W-02-11)만 있어도 보이므로
 * (`WEB_SCREEN_MERGED`), 그 사람에게는 「+ 출고 요청」 · 「보충 요청」을 두지 않는다. 막는 것은 서버다(403).
 */
const CREATE_SCREEN_CODE = 'W-02-10';

/** 0시 자동 배포 켜고 끄기 권한 — 생산 창고 보충(W-02-12). 서버 PUT 이 같은 권한을 본다(서버 선행 계약 12-10). */
const RELEASE_TOGGLE_SCREEN_CODE = 'W-02-12';

/** 「출고 요청」 탭 — 세션의 권한으로 만들기 단추를 정해 화면에 넘긴다(재고 현황 관리 탭과 같은 방식). */
export const MaterialIssueRoute = () => {
  const { session } = useSession();
  /* 권한 목록을 모르면(세션이 주지 않았다) 막지 않는다 — `toWebAccess` 와 같은 규칙. */
  const canCreate =
    session?.permissions === undefined || session.permissions.includes(CREATE_SCREEN_CODE);

  const canToggleRelease =
    session?.permissions === undefined || session.permissions.includes(RELEASE_TOGGLE_SCREEN_CODE);

  return <MaterialIssueStatusScreen canCreate={canCreate} canToggleRelease={canToggleRelease} />;
};
