import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';

import { masterName } from '../../patterns/master-name';
import { PuButton, PuDialog, PuNote } from '../../patterns/pop-uniform';

const t = messages.productionResult.flow.underReason;

type CodeValue = components['schemas']['CodeValue'];

export interface UnderReasonDialogProps {
  open: boolean;
  reasons: CodeValue[];
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  summary: { target: string; actual: string } | null;
  onPick: (code: string) => void;
  onCancel: () => void;
}

const SCAN_TAIL_MS = 500;

export const UnderReasonDialog = ({
  open,
  reasons,
  isLoading,
  isError,
  error,
  summary,
  onPick,
  onCancel,
}: UnderReasonDialogProps) => {
  const headRef = useRef<HTMLDivElement>(null);
  const openedAt = useRef(0);

  useEffect(() => {
    if (!open) return;
    openedAt.current = Date.now();
    headRef.current?.focus();
  }, [open]);

  const dropScanTail = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && Date.now() - openedAt.current < SCAN_TAIL_MS) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  if (!open) return null;

  return (
    <PuDialog
      wide
      title={t.title}
      onClose={onCancel}
      footer={<PuButton onClick={onCancel}>{t.cancel}</PuButton>}
    >
      <div
        ref={headRef}
        tabIndex={-1}
        className="pu-stack pr-reason-body"
        onKeyDownCapture={dropScanTail}
      >
        {summary !== null && (
          <dl className="pu-kv cols2">
            <dt>{t.lotQty}</dt>
            <dd>{summary.target}</dd>
            <dt>{t.actualQty}</dt>
            <dd>{summary.actual}</dd>
          </dl>
        )}
        {error !== null && <PuNote tone="bad">{error}</PuNote>}
        {isLoading ? (
          <p role="status" className="pu-dialog-text">
            {t.loading}
          </p>
        ) : isError ? (
          <PuNote tone="bad">{t.loadFailed}</PuNote>
        ) : reasons.length === 0 ? (
          <p className="pu-dialog-text">{t.empty}</p>
        ) : (
          <div className="pu-tiles" style={{ '--cols': '2' } as CSSProperties}>
            {reasons.map((reason) => (
              <button
                key={reason.code}
                type="button"
                className="pu-tile"
                onClick={() => onPick(reason.code)}
              >
                {masterName(reason, reason.codeName)}
              </button>
            ))}
          </div>
        )}
      </div>
    </PuDialog>
  );
};
