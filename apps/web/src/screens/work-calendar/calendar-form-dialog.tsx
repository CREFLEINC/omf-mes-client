import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { CodeLockTextField } from '../../patterns/master';
import type { ActionAvailability } from './retire-actions';
import type { CalendarFormValues } from './types';

const t = messages.workCalendar;

export interface CalendarFormDialogProps {
  mode: 'create' | 'edit';
  values: CalendarFormValues;
  onChange: (patch: Partial<CalendarFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  codeIsAuto: boolean;
  applicationCount: number | null;
  isSaving: boolean;
  deactivate: ActionAvailability;
  onClose: () => void;
  onSave: () => void;
  onDeactivate: () => void;
}

export const CalendarFormDialog = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  codeIsAuto,
  applicationCount,
  isSaving,
  deactivate,
  onClose,
  onSave,
  onDeactivate,
}: CalendarFormDialogProps) => {
  const countLabelId = useId();
  const codeId = useId();

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={mode === 'create' ? t.form.createTitle : t.form.editTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button disabled={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner}

        {mode === 'create' ? (
          <div className="field-cell">
            <span className="field-label work-calendar-code-label">
              <label htmlFor={codeId}>{t.fields.calendarCode}</label>
              <span className="required-mark" aria-hidden="true">
                {' '}
                *
              </span>
              {codeIsAuto && (
                <span className="work-calendar-auto-mark">
                  {messages.screenPatterns.autoValue.chip}
                </span>
              )}
            </span>
            <TextField
              id={codeId}
              placeholder={t.form.codePlaceholder}
              required
              value={values.calendarCode}
              onChange={(event) => onChange({ calendarCode: event.target.value })}
              error={fieldErrors.calendarCode}
            />
          </div>
        ) : (
          <CodeLockTextField
            lockReason={codeLockReason}
            label={t.fields.calendarCode}
            placeholder={t.form.codePlaceholder}
            required
            value={values.calendarCode}
            onChange={(event) => onChange({ calendarCode: event.target.value })}
            error={fieldErrors.calendarCode}
          />
        )}

        <TextField
          label={t.fields.calendarName}
          placeholder={t.form.namePlaceholder}
          required
          value={values.calendarName}
          onChange={(event) => onChange({ calendarName: event.target.value })}
          error={fieldErrors.calendarName}
        />

        {mode === 'edit' && (
          <div className="field-cell">
            <span className="field-label" id={countLabelId}>
              {t.fields.applicationCount}
            </span>
            <p aria-labelledby={countLabelId}>
              {applicationCount === null
                ? t.form.applicationUnknown
                : applicationCount === 0
                  ? t.form.applicationNone
                  : t.form.applicationCount(applicationCount)}
            </p>
          </div>
        )}

        {mode === 'edit' && (
          <div className="field-cell">
            <Button
              variant="outlined"
              disabled={isSaving || !deactivate.enabled}
              onClick={onDeactivate}
            >
              {messages.workCalendar.retire.confirm}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
};
