import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { ExistingRequestView } from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.materialIssueRequest;

/**
 * 서버가 준 시각을 사람이 읽는 꼴로 다듬는다 — `2026-09-01T14:00:00+09:00` → `2026-09-01 12:00`.
 *
 * **공장 시각으로 보인다**(`patterns/plant-time` · omf-all-around#20). 보는 사람(실행 환경)의
 * 시간대로 옮기지 않는다 — 서버가 UTC 로 보내므로 글자만 자르면 7시간 이르게 찍힌다.
 *
 * 꼴이 다르면 **건드리지 않고 그대로 보인다** — 못 알아본 값을 잘라 내면 없는 시각을 지어낸다.
 */
export const formatRequiredAt = (value: string | null): string => {
  if (value === null) return t.values.empty;

  return formatPlantDateTime(value) ?? value;
};

/** 한 줄에 적을 요청 수 — 넘으면 「외 N건」. */
const SHOWN = 2;

export interface ExistingRequestBannerProps {
  requests: readonly ExistingRequestView[];
  /** 전체 건수. 목록은 첫 쪽뿐이라 길이로 대신하지 않는다 */
  total: number;
  /** 「목록에서 보기」 — 왼쪽 요청 목록을 이 W/O 로 거른다. 없으면 단추를 두지 않는다. */
  onShow?: () => void;
}

/**
 * 같은 W/O 앞으로 이미 발행된 요청 경고 — **막지 않는다**(스펙 §6은 중복 요청을 허용한다).
 *
 * **한 줄이다**(사용자 지시 2026-12-09 「띠를 한 줄로」) — 예전엔 제목 · 설명 · 목록이 든 노란 띠였다. 「출고 요청」 탭에 요청
 * 목록이 옆에 있으니 건수와 앞 두 건만 적고, 전체는 「목록에서 보기」로 왼쪽 목록을 이 W/O 로 걸러 본다.
 *
 * ⚠ **「미출고 요청」이라 적지 않는다.** 스펙 §6은 미출고 요청만 경고하라고 했지만 화면은 그것을
 * 가려낼 수 없다 — 목록 응답에는 라인(`issuedQty`)이 실리지 않는다(계약 실측). 발행된 요청 전부를 세고,
 * 상태 글자를 서버가 준 그대로 붙여 사용자가 판단하게 한다.
 *
 * ⚠ **건수는 쪽 길이가 아니라 전체(`total`)다** — 첫 쪽 길이로 말하면 요청이 쌓인 W/O 에서 실제보다 적게 단언한다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const ExistingRequestBanner = ({ requests, total, onShow }: ExistingRequestBannerProps) => {
  if (total === 0) return null;

  const shown = requests.slice(0, SHOWN).map((request) =>
    /* 피처 003 — 표시 상태 5종 라벨(없으면 서버 원문, screens/W-02-10.md 「상태 표시」). */
    t.warnings.existingRequestItem(request.issueRequestNo, request.statusLabel),
  );
  const rest = total - shown.length;
  const list = [...shown, ...(rest > 0 ? [t.warnings.existingRequestsMore(rest)] : [])].join(', ');
  const text = t.warnings.existingRequests(total, list);

  return (
    <p className="material-issue-request-existing" role="status">
      <Icon name="warning" size={16} aria-hidden />
      <span className="material-issue-request-existing-text" title={text}>
        {text}
      </span>
      {onShow !== undefined && (
        <button type="button" className="action-link-button" onClick={onShow}>
          {t.warnings.existingRequestsShow}
        </button>
      )}
    </p>
  );
};
