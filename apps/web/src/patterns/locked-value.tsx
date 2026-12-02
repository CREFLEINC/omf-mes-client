import { LockedFieldIcon } from './master/code-lock-label';

/**
 * 고칠 수 없는 값 칸 — 회색 바탕 + 오른쪽 끝 자물쇠(팝업 디자인 시안 「잠긴 칸」 · 근무조 편집 창의 공장 칸과 같은 모양).
 * 폐기 요청 · 재등록 창이 함께 쓴다(사용자 지시 2026-12-02).
 */
export const LockedValue = ({ id, label, value }: { id: string; label: string; value: string }) => (
  <div className="field-cell">
    <span className="field-label">
      <span id={id}>{label}</span>
    </span>
    <p className="readonly-value locked-value" aria-labelledby={id}>
      <span className="locked-value-text">{value}</span>
      <LockedFieldIcon />
    </p>
  </div>
);
