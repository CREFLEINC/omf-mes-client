import { Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts, InfoLong, type InfoFact } from '../../patterns/info-facts';

const t = messages.dispositionDecision;

export interface DecisionConfirmRow {
  label: string;
  value: string;
  strong?: boolean;
}

export interface DecisionConfirmDialogProps {
  rows: DecisionConfirmRow[];
  isSaving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const DecisionConfirmDialog = ({
  rows,
  isSaving,
  onConfirm,
  onCancel,
}: DecisionConfirmDialogProps) => {
  const facts: InfoFact[] = rows
    .filter((row) => row.strong === true)
    .map((row) => ({ label: row.label, value: row.value }));
  const [key, ...rest] = facts;
  const longRows = rows.filter((row) => row.strong !== true);

  return (
    <Dialog
      open
      onClose={onCancel}
      size="md"
      title={t.confirm.title}
      className="dialog-icon-check"
      showCloseButton={false}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button
            variant="outlined"
            className="app-button-neutral"
            disabled={isSaving}
            onClick={onCancel}
          >
            {messages.common.cancel}
          </Button>
          <Button disabled={isSaving} loading={isSaving} onClick={onConfirm}>
            {t.confirm.save}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog">
        {key === undefined ? null : <InfoFacts rows={[[{ ...key, isKey: true }], rest]} />}
        {longRows.map((row) => (
          <InfoLong key={row.label} label={row.label} value={row.value} />
        ))}
        <p>{t.confirm.question}</p>
        <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.confirm.direct}
        </p>
      </div>
    </Dialog>
  );
};
