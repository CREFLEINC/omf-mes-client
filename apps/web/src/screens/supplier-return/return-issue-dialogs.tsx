import type { ApiError } from '@omf-mes/api-client';
import { AlertBanner, Button, Dialog, TextArea, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { InfoFacts } from '../../patterns/info-facts';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { toOccurredAt } from './issue-request';
import { useCancelReturn, useConfirmReturn } from './queries';
import type { ReturnIssueView } from './types';

const t = messages.supplierReturn.history;

const REASON_MAX = 500;

export interface ReturnActionDialogProps {
  issue: ReturnIssueView;
  isRegistered: boolean;
  onRejected: () => void;
  onClose: () => void;
}

const useReloadOnRejection = (error: ApiError | null, onRejected: () => void): void => {
  useEffect(() => {
    if (error !== null && error.kind !== 'network') onRejected();
  }, [error]);
};

const targetFacts = (issue: ReturnIssueView) => [
  { label: t.facts.goodsIssueNo, value: issue.goodsIssueNo, isKey: true },
  { label: t.facts.supplier, value: issue.supplierName },
];

const ActionFeedback = ({
  error,
  isRegistered,
  unknownText,
}: {
  error: ApiError | null;
  isRegistered: boolean;
  unknownText: string;
}) => (
  <>
    <SaveErrorBanner error={error} />
    {error?.kind === 'network' && <p className="field-error">{unknownText}</p>}
    {!isRegistered && (
      <p className="field-error" role="status">
        {t.alreadyHandled}
      </p>
    )}
  </>
);

export const ConfirmReturnDialog = ({
  issue,
  lotCount,
  isRegistered,
  onRejected,
  onClose,
}: ReturnActionDialogProps & { lotCount: number }) => {
  const toast = useToast();
  const [body] = useState(() => {
    const now = new Date();

    return { businessDate: plantToday(now), occurredAt: toOccurredAt(now) };
  });
  const confirm = useConfirmReturn(issue.goodsIssueId, () => {
    toast.show({ variant: 'success', description: t.confirmDialog.done(issue.goodsIssueNo) });
    onClose();
  });

  useReloadOnRejection(confirm.error, onRejected);

  return (
    <Dialog
      className="dialog-icon-check"
      open
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.confirmDialog.title}
      onClose={() => {
        if (!confirm.isSaving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={confirm.isSaving} onClick={onClose}>
            {t.actions.close}
          </Button>
          <Button
            loading={confirm.isSaving}
            disabled={!isRegistered || confirm.isSaving}
            onClick={() => {
              confirm.write(body);
            }}
          >
            {t.actions.confirm}
          </Button>
        </>
      }
    >
      <InfoFacts
        rows={[
          targetFacts(issue),
          [{ label: t.confirmDialog.totalLots, value: t.confirmDialog.lotCount(lotCount) }],
        ]}
      />
      <AlertBanner variant="warning">
        <span>{t.confirmDialog.effects}</span>
        <br />
        <span>{t.confirmDialog.noUndo}</span>
      </AlertBanner>
      <ActionFeedback
        error={confirm.error}
        isRegistered={isRegistered}
        unknownText={t.confirmDialog.unknown}
      />
    </Dialog>
  );
};

export const CancelReturnDialog = ({
  issue,
  versionNo,
  isRegistered,
  onRejected,
  onClose,
}: ReturnActionDialogProps & { versionNo: number }) => {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const cancelReason = reason.trim();
  const cancel = useCancelReturn(issue.goodsIssueId, () => {
    toast.show({ variant: 'success', description: t.cancelDialog.done(issue.goodsIssueNo) });
    onClose();
  });

  useReloadOnRejection(cancel.error, onRejected);

  return (
    <Dialog
      className="dialog-icon-warning"
      open
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.cancelDialog.title}
      onClose={() => {
        if (!cancel.isSaving) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={cancel.isSaving} onClick={onClose}>
            {t.actions.close}
          </Button>
          <Button
            loading={cancel.isSaving}
            disabled={!isRegistered || cancel.isSaving}
            onClick={() => {
              setTried(true);
              if (cancelReason === '') return;
              cancel.write({ versionNo, cancelReason });
            }}
          >
            {t.actions.cancel}
          </Button>
        </>
      }
    >
      <InfoFacts rows={[targetFacts(issue)]} />
      <p>{t.cancelDialog.effects}</p>
      <TextArea
        label={t.cancelDialog.reason}
        placeholder={t.cancelDialog.reasonPlaceholder}
        value={reason}
        required
        fullWidth
        rows={3}
        maxLength={REASON_MAX}
        disabled={cancel.isSaving}
        error={tried && cancelReason === '' ? t.cancelDialog.reasonRequired : undefined}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <ActionFeedback
        error={cancel.error}
        isRegistered={isRegistered}
        unknownText={t.cancelDialog.unknown}
      />
    </Dialog>
  );
};
