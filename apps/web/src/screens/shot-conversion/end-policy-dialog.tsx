import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { FieldLabel } from './field-label';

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
}: EndPolicyDialogProps) => {
  const endOnId = useId();
  const endOnErrorId = `${endOnId}-error`;

  return (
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

        <div className="field-cell">
          <FieldLabel htmlFor={endOnId} label={t.dateLabel} required />
          <DatePicker
            id={endOnId}
            placeholder={messages.common.selectDate}
            aria-required
            clearable
            value={endOn === '' ? null : endOn}
            invalid={dateError !== null}
            aria-describedby={dateError === null ? undefined : endOnErrorId}
            onChange={(value) => onChangeEndOn(value ?? '')}
          />
          {dateError !== null && (
            <span id={endOnErrorId} className="field-error">
              {dateError}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  );
};
