import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.defectCauseCode;

export interface FoldAllHeaderProps {
  /** 하위를 가진 대분류 중 하나라도 펼쳐 있는가 — 그러면 단추가 「전체 접기」다. */
  anyOpen: boolean;
  /** 하위를 가진 대분류가 없어 접고 펼 것이 없다. */
  disabled: boolean;
  onCollapseAll: () => void;
  onExpandAll: () => void;
  /** 열 제목(불량코드). */
  children: ReactNode;
}

/**
 * 코드 열 머리 — 줄의 접기 단추 자리에 전체 접기 · 펼치기(사용자 지시 2026-12-09). 창고 위치 표 머리와 같은 규칙:
 * 하나라도 펼쳐 있으면 접기, 다 접혀 있으면 펼치기. 제목은 가운데에 둔다(머리칸 가운데 규칙).
 */
export const FoldAllHeader = ({
  anyOpen,
  disabled,
  onCollapseAll,
  onExpandAll,
  children,
}: FoldAllHeaderProps) => {
  const label = anyOpen ? t.tree.collapseAll : t.tree.expandAll;

  return (
    <span className="defect-cause-fold-head">
      <button
        type="button"
        className="defect-cause-fold"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={anyOpen ? onCollapseAll : onExpandAll}
      >
        <Icon name={anyOpen ? 'unfold_less' : 'unfold_more'} size={18} />
      </button>
      <span className="defect-cause-fold-head-title">{children}</span>
    </span>
  );
};
