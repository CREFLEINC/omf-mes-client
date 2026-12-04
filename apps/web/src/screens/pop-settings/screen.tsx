import { useLocation } from 'react-router';

import { popSettingsTabOf } from '../../patterns/pop-screen-catalog';
import { PuScreen } from '../../patterns/pop-uniform';
import { PrinterTab } from './printer-tab';
import { TerminalTab } from './terminal-tab';
import './uniform.css';

/**
 * **POP 설정**(사용자 지시 2026-12-04) — [프린터] [단말](서버 연결 · 프로그램 종료 포함). 탭 줄은 공통 이동 메뉴가
 * 그린다(`pop-screen-nav` `SettingsTabs`) — 화면은 `?tab=` 에 맞는 본문만 세운다.
 *
 * ⭐ 사번 없이 열린다(셸 `pop-chrome` 이 홈으로 돌려보내지 않는다) — 서버 주소가 틀리면 사번도 넣을 수 없다.
 * ⛔ 권한 코드가 없는 단말 설정이라 화면 목록(`POP_SCREENS`)에 담지 않는다.
 */
export const PopSettingsScreen = () => {
  const { search } = useLocation();
  const tab = popSettingsTabOf(search);

  return (
    <PuScreen className="settings-u">
      {tab === 'printer' ? <PrinterTab /> : <TerminalTab />}
    </PuScreen>
  );
};
