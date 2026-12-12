import { AlertBanner, Button, Checkbox, Dialog, Radio, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { WEEKDAY_NUMBERS } from './bulk-days';
import type { BulkFormValues, DayFormValues } from './types';

const t = messages.workCalendar;

const DAY_TYPES = [
  { value: 'WORKING', label: t.grid.status.working },
  { value: 'HOLIDAY', label: t.grid.status.holiday },
  { value: 'PARTIAL', label: t.grid.status.partial },
] as const;

export interface BulkFormDialogProps {
  values: BulkFormValues;
  onChange: (patch: Partial<BulkFormValues>) => void;
  onChangeDay: (patch: Partial<DayFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  affectedCount: number;
  isSaving: boolean;
  onClose: () => void;
  onApply: () => void;
}

export const BulkFormDialog = ({
  values,
  onChange,
  onChangeDay,
  fieldErrors,
  banner,
  affectedCount,
  isSaving,
  onClose,
  onApply,
}: BulkFormDialogProps) => {
  const groupId = useId();
  const nothingId = useId();
  const onPartial = values.day.dayTypeCode === 'PARTIAL';
  const nothingToChange = affectedCount === 0;

  const toggleWeekday = (weekday: number): void => {
    onChange({
      weekdays: values.weekdays.includes(weekday)
        ? values.weekdays.filter((value) => value !== weekday)
        : [...values.weekdays, weekday],
    });
  };

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={t.bulk.title}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            loading={isSaving}
            disabled={isSaving || nothingToChange}
            aria-describedby={nothingToChange ? nothingId : undefined}
            onClick={onApply}
          >
            {t.bulk.apply}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner}

        <TextField
          label={t.bulk.from}
          required
          placeholder="2026-08-01"
          value={values.from}
          onChange={(event) => onChange({ from: event.target.value })}
          error={fieldErrors.from}
        />

        <TextField
          label={t.bulk.to}
          required
          placeholder="2026-08-31"
          value={values.to}
          onChange={(event) => onChange({ to: event.target.value })}
          error={fieldErrors.to}
        />

        <div className="form-grid-full">
          <fieldset className="field-cell" aria-label={t.bulk.weekdays}>
            <legend className="field-label">
              <span className="info-label">
                {t.bulk.weekdays}
                <InfoTip text={t.bulk.weekdaysNote} />
              </span>
            </legend>
            <div className="filter-bar">
              {WEEKDAY_NUMBERS.map((weekday) => (
                <Checkbox
                  key={weekday}
                  checked={values.weekdays.includes(weekday)}
                  onChange={() => toggleWeekday(weekday)}
                >
                  {t.grid.weekdays[weekday]}
                </Checkbox>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="form-grid-full">
          <fieldset className="field-cell">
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
                  checked={values.day.dayTypeCode === type.value}
                  onChange={() => onChangeDay({ dayTypeCode: type.value })}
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
          value={values.day.startTime}
          onChange={(event) => onChangeDay({ startTime: event.target.value })}
          disabled={!onPartial}
          error={fieldErrors.startTime}
        />

        <TextField
          label={t.dayForm.endTime}
          required={onPartial}
          placeholder="12:00"
          value={values.day.endTime}
          onChange={(event) => onChangeDay({ endTime: event.target.value })}
          disabled={!onPartial}
          error={fieldErrors.endTime}
        />

        <TextField
          label={t.dayForm.reason}
          placeholder={t.dayForm.reasonPlaceholder}
          value={values.day.reasonCode}
          onChange={(event) => onChangeDay({ reasonCode: event.target.value })}
          error={fieldErrors.reasonCode}
        />

        <TextField
          label={t.dayForm.remarks}
          placeholder={t.dayForm.remarksPlaceholder}
          value={values.day.remarks}
          onChange={(event) => onChangeDay({ remarks: event.target.value })}
          error={fieldErrors.remarks}
        />

        <div className="form-grid-full">
          {nothingToChange ? (
            <AlertBanner variant="warning">
              <span id={nothingId}>{t.bulk.nothingToChange}</span>
            </AlertBanner>
          ) : (
            <AlertBanner variant="warning" title={t.bulk.willChange(affectedCount)}>
              {t.bulk.notReversible}
            </AlertBanner>
          )}
        </div>
      </div>
    </Dialog>
  );
};
