import { InfoTip } from './info-tip';
import { LockedFieldIcon } from './master/code-lock-label';

/**
 * 고칠 수 없는 값 칸 — 회색 바탕 + 오른쪽 끝 자물쇠(팝업 디자인 시안 「잠긴 칸」 · 근무조 편집 창의 공장 칸과 같은 모양).
 * 폐기 요청 · 재등록 창이 함께 쓴다(사용자 지시 2026-12-02).
 */
export const LockedValue = ({
  id,
  label,
  value,
  info,
}: {
  id: string;
  label: string;
  value: string;
  /** 이름 옆 ⓘ 안내(있을 때만). */
  info?: string;
}) => (
  <div className="field-cell">
    {info === undefined ? (
      <span className="field-label">
        <span id={id}>{label}</span>
      </span>
    ) : (
      <span className="info-label">
        <span className="field-label" id={id}>
          {label}
        </span>
        <InfoTip text={info} />
      </span>
    )}
    <p className="readonly-value locked-value" aria-labelledby={id}>
      <span className="locked-value-text">{value}</span>
      <LockedFieldIcon />
    </p>
  </div>
);
