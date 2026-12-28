import { Dialog, Progress } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { rowNumberStyle } from '../../patterns/row-number';
import { retryableOf, type CloseFailure, type CloseProgress } from './close-all';
import '../../patterns/confirm-dialog.css';
import '../../patterns/list-box.css';
import '../../patterns/pda-table.css';

const t = messages.inboundReceipt.closeAll;

const stayOpen = (): void => undefined;

export const CloseProgressDialog = ({ progress }: { progress: CloseProgress }) => {
  useBackStep(true, stayOpen);

  return (
    <Dialog
      open
      onClose={stayOpen}
      title={t.progress}
      size="sm"
      className="confirm-dialog receive-close-all"
      showCloseButton={false}
      closeOnBackdropClick={false}
    >
      <p className="receive-close-all__count">
        <strong>{progress.done}</strong> {t.ofTotal(progress.total)}
      </p>
      <Progress
        value={progress.done}
        max={progress.total}
        tone="success"
        label={t.progress}
        valueText={t.progressText(progress.done, progress.total)}
      />
      <p className="receive-close-all__item">
        <span className="pda-table__code">{progress.current.itemCode}</span>
        <span className="pda-table__sub">{progress.current.itemName}</span>
      </p>
    </Dialog>
  );
};

export interface CloseResultDialogProps {
  closedCount: number;
  failures: readonly CloseFailure[];
  online: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}

export const CloseResultDialog = ({
  closedCount,
  failures,
  online,
  onRetry,
  onDismiss,
}: CloseResultDialogProps) => {
  const lockId = useId();
  const canRetry = retryableOf(failures).length > 0;

  useBackStep(true, onDismiss);

  return (
    <Dialog
      open
      onClose={onDismiss}
      title={closedCount === 0 ? t.noneClosed : t.closed(closedCount)}
      size="sm"
      className="confirm-dialog receive-close-all"
      showCloseButton={false}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button
            variant="outlined"
            size="lg"
            className="confirm-dialog__action"
            onClick={onDismiss}
          >
            {t.dismiss}
          </Button>
          {canRetry ? (
            <Button
              variant="filled"
              size="lg"
              className="confirm-dialog__action"
              disabled={!online}
              aria-describedby={online ? undefined : lockId}
              onClick={onRetry}
            >
              {t.retry}
            </Button>
          ) : null}
        </>
      }
    >
      <h3 className="list-title">
        {t.failed}
        <span className="list-title__count">{failures.length}</span>
      </h3>
      <div className="list-box">
        <table className="pda-table" style={rowNumberStyle(failures.length)}>
          <colgroup>
            <col className="pda-table__col-no" />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pda-table__no">
                {t.columns.no}
              </th>
              <th scope="col">{t.columns.item}</th>
            </tr>
          </thead>
          <tbody>
            {failures.map(({ lot, reason }, index) => (
              <tr key={lot.inboundLotId}>
                <td className="pda-table__no">{index + 1}</td>
                <td className="receive-close-all__failure">
                  <span className="pda-table__code">{lot.itemCode}</span>
                  <span className="pda-table__sub">{lot.itemName}</span>
                  <span className="pda-table__problem">{t.reasons[reason]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canRetry && !online ? (
        <p id={lockId} className="receive-close-all__lock">
          {t.retryOffline}
        </p>
      ) : null}
    </Dialog>
  );
};
