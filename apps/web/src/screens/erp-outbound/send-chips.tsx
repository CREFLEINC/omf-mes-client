import { messages } from '@omf-mes/i18n';

import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { useSendEnabled } from './queries';

const t = messages.erpOutbound;

/** ERP 송신 탭의 주소 — 다른 탭이 이리로 온다. */
export const ERP_OUTBOUND_PATH = '/master-data/erp-outbound';

/**
 * 탭 막대 오른쪽의 이 서버 **송신 켜짐 · 꺼짐**(사용자 지시 2026-10-28) — 꺼져 있으면 대기가 쌓여도 보내지 않는다.
 * 칩이 아니라 「● 송신 ON」 점 + 글자다(`.erp-link-state` · 사용자 지시 2026-11-24). 켜짐을 모르면(옛 서버) 세우지 않는다.
 *
 * 곁에 서던 건수 칩 「송신 대기 N · 송신 실패 N」은 걷었다(사용자 지시 2026-12-04 — 모든 화면의 탭 줄 오른쪽 상태 건수 칩 제거).
 * 대기 · 실패는 ERP 송신 탭의 목록이 말한다.
 */
export const ErpSendState = () => {
  const target = useHubActionsTarget();
  /* 꽂을 자리가 없으면 묻지도 않는다 — 보이지 않을 값을 부르지 않는다. */
  const sendEnabled = useSendEnabled(target !== null);

  if (target === null || sendEnabled === null) return null;

  return (
    <HubActions target={target}>
      <span className="erp-link-state" data-on={sendEnabled ? 'true' : 'false'}>
        {sendEnabled ? t.chips.sendOn : t.chips.sendOff}
      </span>
    </HubActions>
  );
};
