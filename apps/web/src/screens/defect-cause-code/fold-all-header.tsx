import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.defectCauseCode;

export interface FoldAllHeaderProps {
  anyOpen: boolean;
  disabled: boolean;
  onCollapseAll: () => void;
  onExpandAll: () => void;
  children: ReactNode;
}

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
