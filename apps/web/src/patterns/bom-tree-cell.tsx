import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { BomTreeRow } from './bom-tree';
import { OneLine } from './po-board';

export interface BomTreeCellLabels {
  loading: string;
  failed: string;
  cycle: string;
  depthLimit: string;
  expand: (label: string) => string;
  collapse: (label: string) => string;
  retry: (label: string) => string;
}

export interface BomTreeCellProps {
  row: BomTreeRow;
  code: string | null;
  name: string;
  labels: BomTreeCellLabels;
  onToggle: (key: string) => void;
  onRetry: () => void;
}

export const BomTreeCell = ({ row, code, name, labels, onToggle, onRetry }: BomTreeCellProps) => {
  const label = code === null ? name : `${code} · ${name}`;
  const canToggle = row.state === 'expanded' || row.state === 'collapsed';
  const note =
    row.state === 'loading'
      ? labels.loading
      : row.state === 'failed'
        ? labels.failed
        : row.state === 'cycle'
          ? labels.cycle
          : row.state === 'depthLimit'
            ? labels.depthLimit
            : null;

  return (
    <span className="bom-tree-cell">
      {row.rails.map((pass, level) => (
        <span
          key={level}
          className="bom-tree-rail"
          data-line={pass ? 'pass' : 'none'}
          aria-hidden="true"
        />
      ))}
      {row.depth > 0 && (
        <span
          className="bom-tree-rail"
          data-line={row.isLast ? 'elbow' : 'tee'}
          aria-hidden="true"
        />
      )}
      {canToggle ? (
        <button
          type="button"
          className="bom-tree-toggle"
          aria-expanded={row.state === 'expanded'}
          aria-label={row.state === 'expanded' ? labels.collapse(label) : labels.expand(label)}
          onClick={() => {
            onToggle(row.key);
          }}
        >
          <Icon name={row.state === 'expanded' ? 'expand_more' : 'chevron_right'} size={18} />
        </button>
      ) : (
        <span
          className="bom-tree-spacer"
          data-branch={row.depth > 0 ? 'true' : undefined}
          aria-hidden="true"
        />
      )}
      {code !== null && <span className="bom-tree-code">{code}</span>}
      <OneLine text={code === null ? name : `· ${name}`} />
      {note !== null && <span className="field-note bom-tree-note">{note}</span>}
      {row.state === 'failed' && (
        <Button variant="text" size="sm" aria-label={labels.retry(label)} onClick={onRetry}>
          {messages.common.retry}
        </Button>
      )}
    </span>
  );
};
