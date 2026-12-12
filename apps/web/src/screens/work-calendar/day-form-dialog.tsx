import { Button, Dialog, Radio, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import type { DayFormValues } from './types';

const t = messages.workCalendar;

const DAY_TYPES = [
  { value: 'WORKING', label: t.grid.status.working },
  { value: 'HOLIDAY', label: t.grid.status.holiday },
  { value: 'PARTIAL', label: t.grid.status.partial },
] as const;

export interface DayFormDialogProps {
  calendarDate: string;
  values: DayFormValues;
  onChange: (patch: Partial<DayFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const DayFormDialog = ({
  calendarDate,
  values,
  onChange,
  fieldErrors,
  banner,
  isSaving,
  onClose,
  onSave,
}: DayFormDialogProps) => {
  const groupId = useId();
  const onPartial = values.dayTypeCode === 'PARTIAL';

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={t.dayForm.title(calendarDate)}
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

        <div className="form-grid-full">
          <fieldset className="field-cell" aria-describedby={groupId}>
            <legend className="field-label">
              {t.dayForm.dayType}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </legend>
            <div className="check-group">
              {DAY_TYPES.map((type) => (
                <Radio
                  key={type.value}
                  name={groupId}
                  value={type.value}
                  checked={values.dayTypeCode === type.value}
                  onChange={() => onChange({ dayTypeCode: type.value })}
                >
                  {type.label}
                </Radio>
              ))}
            </div>
            {fieldErrors.dayTypeCode !== undefined && (
              <span className="field-error">{fieldErrors.dayTypeCode}</span>
            )}
          </fieldset>
        </div>

        <TextField
          label={t.dayForm.startTime}
          required={onPartial}
          placeholder="08:00"
          value={values.startTime}
          onChange={(event) => onChange({ startTime: event.target.value })}
          disabled={!onPartial}
          error={fieldErrors.startTime}
        />

        <TextField
          label={t.dayForm.endTime}
          required={onPartial}
          placeholder="12:00"
          value={values.endTime}
          onChange={(event) => onChange({ endTime: event.target.value })}
          disabled={!onPartial}
          error={fieldErrors.endTime}
        />

        <TextField
          label={t.dayForm.reason}
          placeholder={t.dayForm.reasonPlaceholder}
          value={values.reasonCode}
          onChange={(event) => onChange({ reasonCode: event.target.value })}
          error={fieldErrors.reasonCode}
        />

        <TextField
          label={t.dayForm.remarks}
          placeholder={t.dayForm.remarksPlaceholder}
          value={values.remarks}
          onChange={(event) => onChange({ remarks: event.target.value })}
          error={fieldErrors.remarks}
        />
      </div>
    </Dialog>
  );
};
