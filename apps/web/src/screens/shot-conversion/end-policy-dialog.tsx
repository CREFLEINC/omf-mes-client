import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.shotConversion.end;

export interface EndPolicyDialogProps {
  scopeLabel: string;
  endOn: string;
  onChangeEndOn: (endOn: string) => void;
  dateError: string | null;
  isSaving: boolean;
  banner: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export const EndPolicyDialog = ({
  scopeLabel,
  endOn,
  onChangeEndOn,
  dateError,
  isSaving,
  banner,
  onClose,
  onConfirm,
}: EndPolicyDialogProps) => (
  <Dialog
    className="dialog-icon-settings"
    open
    onClose={onClose}
    closeOnBackdropClick={false}
    showCloseButton={false}
    size="sm"
    title={t.title}
    footer={
      <>
        <Button variant="outlined" onClick={onClose} disabled={isSaving}>
          {messages.common.cancel}
        </Button>
        <Button onClick={onConfirm} loading={isSaving}>
          {t.action}
        </Button>
      </>
    }
  >
    <div className="form-grid dialog-scroll">
      {banner !== null && banner !== undefined && <div className="form-grid-full">{banner}</div>}

      <div className="form-grid-full">
        <p>{t.target(scopeLabel)}</p>
        <p className="dialog-lead">{t.notDeleted}</p>
        <p className="dialog-lead">{t.afterNote}</p>
      </div>

      <TextField
        type="date"
        label={t.dateLabel}
        required
        value={endOn}
        onChange={(event) => onChangeEndOn(event.target.value)}
        error={dateError ?? undefined}
      />
    </div>
  </Dialog>
);
