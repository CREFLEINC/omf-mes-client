import { Button, Checkbox, Chip, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import { SHOWN_OPERATION_FLAG_KEYS } from './operation-order';
import type { OperationDraft, SelectOption } from './types';

const t = messages.routing;

export interface OperationFormDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  values: OperationDraft;
  onChange: (patch: Partial<OperationDraft>) => void;
  fieldErrors: Record<string, string>;
  processOptions: SelectOption[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}

interface ProcessSelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

const ProcessSelectField = ({
  label,
  options,
  value,
  onChange,
  error,
}: ProcessSelectFieldProps) => {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="field-cell">
      <FieldLabel htmlFor={id} label={label} required />
      <Select
        id={id}
        options={options}
        value={value === '' ? null : value}
        onChange={onChange}
        placeholder={t.dialog.processPlaceholder}
        invalid={error !== undefined || value === ''}
        aria-required
        aria-describedby={error === undefined ? undefined : errorId}
      />
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
};

export const OperationFormDialog = ({
  open,
  mode,
  values,
  onChange,
  fieldErrors,
  processOptions,
  isSubmitting,
  onClose,
  onSubmit,
}: OperationFormDialogProps) => {
  const operationNameId = useId();
  const flagTitleId = useId();
  const selectedFlagCount = SHOWN_OPERATION_FLAG_KEYS.filter((key) => values[key]).length;

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open={open}
      onClose={onClose}
      size="lg"
      title={mode === 'create' ? t.dialog.operationCreateTitle : t.dialog.operationEditTitle}
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSubmitting} disabled={isSubmitting} onClick={onSubmit}>
            {messages.common.confirm}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <ProcessSelectField
          label={t.fields.process}
          options={processOptions}
          value={values.processId}
          onChange={(processId) => onChange({ processId })}
          error={fieldErrors.processId}
        />

        <div className="field-cell">
          <FieldLabel htmlFor={operationNameId} label={t.fields.operationName} required />
          <TextField
            id={operationNameId}
            placeholder={t.dialog.operationNamePlaceholder}
            value={values.operationName}
            onChange={(event) => onChange({ operationName: event.target.value })}
            error={fieldErrors.operationName}
            aria-required
            containerClassName={
              values.operationName.trim() === '' ? 'routing-required-empty' : undefined
            }
          />
        </div>

        <TextField
          type="number"
          min={1}
          label={t.fields.standardCycleTimeSec}
          placeholder={t.dialog.cycleTimePlaceholder}
          value={values.standardCycleTimeSec}
          onChange={(event) => onChange({ standardCycleTimeSec: event.target.value })}
          error={fieldErrors.standardCycleTimeSec}
        />

        <TextField
          type="number"
          min={0}
          max={100}
          step={0.01}
          label={t.fields.standardYieldRate}
          placeholder={t.dialog.yieldRatePlaceholder}
          value={values.standardYieldRate}
          onChange={(event) => onChange({ standardYieldRate: event.target.value })}
          error={fieldErrors.standardYieldRate}
        />
      </div>

      <section className="routing-flag-section" aria-labelledby={flagTitleId}>
        <div className="routing-flag-head">
          <h3 className="pane-title" id={flagTitleId}>
            {t.dialog.flagsTitle}
          </h3>
          <Chip variant="status" size="sm" status="idle">
            {t.dialog.flagsSelected(selectedFlagCount)}
          </Chip>
        </div>
        <div className="routing-flag-grid">
          {SHOWN_OPERATION_FLAG_KEYS.map((key) => (
            <Checkbox
              key={key}
              checked={values[key]}
              onChange={(event) => onChange({ [key]: event.target.checked })}
            >
              {t.operationFlags[key]}
            </Checkbox>
          ))}
        </div>
        <p className="field-note routing-input-scan-help">{t.dialog.inputScanHelp}</p>
      </section>
    </Dialog>
  );
};
