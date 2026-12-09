import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import type { CreatedShipmentRequestView } from './types';

const t = messages.shipmentRequestCreate;

export interface HeaderActionsProps {
  /** 왼쪽 요약 — 「27줄 · 배정 합 4,103 EA」. */
  summary: string;
  /** 가용 부족 줄 수 글 — 없으면 `null`. */
  shortage: string | null;
  /** 검사를 켰지만 OQC 기준이 없어 생략될 줄 수 글(사용자 결정 2026-12-09 안 A) — 없으면 `null`. */
  inspectionSkipped?: string | null;
  /** 편성이 막힌 사유. `null`이면 열려 있다. */
  submitBlockReason: string | null;
  /** 저장 실패 배너. 인라인으로 소화하지 못한 오류만 남는다(`patterns/master`) */
  banner: ReactNode;
  /** 방금 만든 편성. `null`이면 아직 성공하지 않았다 */
  created: CreatedShipmentRequestView | null;
  onSubmit: () => void;
}

/**
 * 편성 단추 줄 — 상세 칸 바닥에 붙어 늘 보인다(사용자 결정 2026-12-08 출하작업지시 상세 개선안 A).
 *
 * 왼쪽은 줄 수 · 배정 합 · 가용 부족 · 검사 생략, 오른쪽은 막힌 사유 하나와 「출하작업지시 편성」. 종전에는 단추가 줄 표 맨 아래에 있어
 * 27줄 S/O 에서 3,000px 을 내려야 보였고, 막힌 사유는 「라인 1, 2, … 27」처럼 번호를 늘어놓았다.
 *
 * **성공 뒤에도 결과를 지우지 않는다.** 편성에는 되돌릴 경로가 없어(계약 설명 「편성 취소를 두지 않는다」) 방금 만든 번호를
 * 단추 줄에 남겨 두는 것이 그 값을 잃지 않는 길이다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const HeaderActions = ({
  summary,
  shortage,
  inspectionSkipped = null,
  submitBlockReason,
  banner,
  created,
  onSubmit,
}: HeaderActionsProps) => {
  const reasonId = useId();

  return (
    <div className="sr-create-actions">
      {banner}
      <div className="sr-create-actions-row">
        <span className="sr-create-summary">{summary}</span>
        {shortage !== null && <span className="sr-create-shortage">{shortage}</span>}
        {inspectionSkipped !== null && (
          <span className="sr-create-skipped">{inspectionSkipped}</span>
        )}
        {created !== null ? (
          <span role="status" className="sr-create-action-note is-done">
            <span>{t.result.title}</span>
            <span>{t.result.shipmentRequestNo(created.shipmentRequestNo)}</span>
            <span>{t.result.lineCount(created.lineCount)}</span>
          </span>
        ) : (
          /*
           * 잠긴 사유는 늘 보이는 글로 두고 `aria-describedby`로 잇는다(배치 규범 4) — 잠긴 단추는 포커스를 받지 못해
           * 툴팁만으로는 닿을 수 없다.
           */
          submitBlockReason !== null && (
            <span id={reasonId} className="sr-create-action-note">
              {submitBlockReason}
            </span>
          )
        )}
        <Button
          disabled={submitBlockReason !== null}
          aria-describedby={submitBlockReason === null || created !== null ? undefined : reasonId}
          onClick={onSubmit}
        >
          {t.actions.submit}
        </Button>
      </div>
    </div>
  );
};
