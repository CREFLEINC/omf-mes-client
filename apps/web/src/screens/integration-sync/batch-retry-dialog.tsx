import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { BatchResultView } from './batch-result';

const t = messages.integrationSync;

export interface BatchRetryDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  selectedCount: number;
  isSaving: boolean;
  result: BatchResultView | null;
  banner: ReactNode;
}

export const BatchRetryDialog = ({
  open,
  onClose,
  onConfirm,
  selectedCount,
  isSaving,
  result,
  banner,
}: BatchRetryDialogProps) => {
  const isResultPhase = result !== null;

  return (
    <Dialog
      className="dialog-icon-refresh"
      open={open}
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={isResultPhase ? t.batch.resultTitle : t.batch.confirmTitle(selectedCount)}
      footer={
        isResultPhase ? (
          <Button variant="outlined" onClick={onClose}>
            {messages.common.close}
          </Button>
        ) : (
          <>
            <Button variant="outlined" onClick={onClose}>
              {messages.common.cancel}
            </Button>
            <Button loading={isSaving} onClick={onConfirm}>
              {t.actions.batchRetry}
            </Button>
          </>
        )
      }
    >
      {banner}

      {result === null ? (
        <>
          <p className="integration-sync-confirm-target">
            <strong>{t.batch.targetLabel}</strong>
            <span className="integration-sync-confirm-chip">
              {messages.common.paneList.count(selectedCount)}
            </span>
          </p>
          <p>{t.batch.confirmDescription}</p>
        </>
      ) : (
        <div className="dialog-stack">
          {result.summary !== null && <p>{result.summary}</p>}

          {result.failed.length > 0 && (
            <section className="field-cell" aria-label={t.batch.failedListLabel}>
              <span className="field-label">{t.batch.failedListLabel}</span>
              <ul className="iqc-inbound-confirm-lines">
                {result.failed.map((item, index) => (
                  <li key={`${String(index)}-${item.label}`}>
                    <strong>{item.label}</strong>
                    {item.reasons.map((reason) => (
                      <span key={reason} className="parts-iqc-muted">
                        {reason}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
};
