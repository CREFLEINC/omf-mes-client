import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import type { LookupSource } from '../../patterns/lookup-display';
import { CodeLockTextField } from '../../patterns/master';

import {
  PM_CYCLE_UNIT_OPTIONS,
  PM_TRIGGER_OPTIONS,
  type CodeOption,
  ensureOption,
  selectableOptions,
  usesDateAxis,
  usesShotAxis,
} from './code-options';
import { SelectField } from './select-field';
import type { ToolFormValues } from './types';

const t = messages.toolMaster;

export interface ToolFormDialogProps {
  mode: 'create' | 'edit';
  values: ToolFormValues;
  onChange: (patch: Partial<ToolFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  plantOptions: CodeOption[];
  typeSource: LookupSource;
  typeNote?: string;
  optionsNote?: string;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const ToolFormDialog = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  plantOptions,
  typeSource,
  typeNote,
  optionsNote,
  isSaving,
  onClose,
  onSave,
}: ToolFormDialogProps) => {
  const sectionId = useId();
  const emptyRequired = (value: string, required: boolean, disabled = false): string | undefined =>
    required && !disabled && value.trim() === '' ? 'tool-form-empty-required' : undefined;

  const onDateAxis = usesDateAxis(values.pmTriggerTypeCode);
  const onShotAxis = usesShotAxis(values.pmTriggerTypeCode);
  const guaranteedShotId = useId();

  const cycleUnitOptions = ensureOption([...PM_CYCLE_UNIT_OPTIONS], values.pmCycleUnitCode);
  const triggerOptions = ensureOption([...PM_TRIGGER_OPTIONS], values.pmTriggerTypeCode);
  const typeOptions = selectableOptions(typeSource, values.toolTypeCode);

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      size="lg"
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
      <div className="dialog-scroll tool-form">
        {banner}

        <section className="tool-form-section" aria-labelledby={`${sectionId}-basic`}>
          <h3 id={`${sectionId}-basic`} className="tool-form-section-title">
            {t.form.sections.basic}
          </h3>
          <div className="form-grid tool-form-grid">
            <CodeLockTextField
              lockReason={codeLockReason}
              label={t.fields.toolCode}
              placeholder={t.form.codePlaceholder}
              required
              value={values.moldCode}
              onChange={(event) => onChange({ moldCode: event.target.value })}
              containerClassName={emptyRequired(values.moldCode, true, codeLockReason !== null)}
              error={fieldErrors.moldCode}
            />

            <TextField
              label={t.fields.toolName}
              placeholder={t.form.namePlaceholder}
              required
              value={values.moldName}
              onChange={(event) => onChange({ moldName: event.target.value })}
              containerClassName={emptyRequired(values.moldName, true)}
              error={fieldErrors.moldName}
            />

            <SelectField
              label={t.fields.toolType}
              required
              options={typeOptions}
              value={values.toolTypeCode}
              onChange={(value) => onChange({ toolTypeCode: value })}
              error={fieldErrors.toolTypeCode}
              note={typeNote}
              placeholder={t.form.typePlaceholder}
            />

            <TextField
              label={t.fields.cavityCount}
              placeholder={t.form.cavityCountPlaceholder}
              required
              inputMode="numeric"
              value={values.cavityCount}
              onChange={(event) => onChange({ cavityCount: event.target.value })}
              containerClassName={emptyRequired(values.cavityCount, true)}
              error={fieldErrors.cavityCount}
            />

            <TextField
              label={t.fields.activeCavityCount}
              placeholder={t.form.activeCavityCountPlaceholder}
              inputMode="numeric"
              value={values.activeCavityCount}
              onChange={(event) => onChange({ activeCavityCount: event.target.value })}
              error={fieldErrors.activeCavityCount}
            />
            <TextField
              label={t.fields.activeCavityReason}
              placeholder={t.form.activeCavityReasonPlaceholder}
              maxLength={200}
              disabled={
                values.activeCavityCount.trim() === '' ||
                Number(values.activeCavityCount) >= Number(values.cavityCount)
              }
              value={values.activeCavityReason}
              onChange={(event) => onChange({ activeCavityReason: event.target.value })}
              error={fieldErrors.activeCavityReason}
            />

            {onShotAxis ? (
              <div className="field-cell">
                <InfoLabel
                  htmlFor={guaranteedShotId}
                  label={t.fields.guaranteedShotCount}
                  info={t.form.guaranteedShotCountInfo}
                />
                <TextField
                  id={guaranteedShotId}
                  placeholder={t.form.guaranteedShotCountPlaceholder}
                  inputMode="numeric"
                  value={values.guaranteedShotCount}
                  onChange={(event) => onChange({ guaranteedShotCount: event.target.value })}
                  error={fieldErrors.guaranteedShotCount}
                />
              </div>
            ) : (
              <TextField
                label={t.fields.guaranteedShotCount}
                placeholder={t.form.guaranteedShotCountPlaceholder}
                inputMode="numeric"
                value={values.guaranteedShotCount}
                onChange={(event) => onChange({ guaranteedShotCount: event.target.value })}
                error={fieldErrors.guaranteedShotCount}
              />
            )}

            {mode === 'create' && (
              <SelectField
                label={t.fields.plant}
                required
                options={plantOptions}
                value={values.plantId}
                onChange={(value) => onChange({ plantId: value })}
                error={fieldErrors.plantId}
                note={optionsNote}
                placeholder={t.form.plantPlaceholder}
              />
            )}
          </div>
        </section>

        <section className="tool-form-section" aria-labelledby={`${sectionId}-pm`}>
          <h3 id={`${sectionId}-pm`} className="tool-form-section-title">
            {t.form.sections.pm}
          </h3>
          <div className="form-grid tool-form-grid tool-form-pm-grid">
            <SelectField
              label={t.fields.pmTriggerType}
              placeholder={t.form.pmTriggerTypePlaceholder}
              required
              options={triggerOptions}
              value={values.pmTriggerTypeCode}
              onChange={(value) => onChange({ pmTriggerTypeCode: value })}
              error={fieldErrors.pmTriggerTypeCode}
            />

            <TextField
              label={t.fields.pmCycleInterval}
              placeholder={t.form.pmCycleIntervalPlaceholder}
              required={onDateAxis}
              inputMode="numeric"
              value={values.pmCycleInterval}
              onChange={(event) => onChange({ pmCycleInterval: event.target.value })}
              containerClassName={emptyRequired(values.pmCycleInterval, onDateAxis, !onDateAxis)}
              disabled={!onDateAxis}
              error={fieldErrors.pmCycleInterval}
            />

            <SelectField
              label={t.fields.pmCycleUnit}
              required={onDateAxis}
              options={cycleUnitOptions}
              value={values.pmCycleUnitCode}
              onChange={(value) => onChange({ pmCycleUnitCode: value })}
              disabled={!onDateAxis}
              error={fieldErrors.pmCycleUnitCode}
              placeholder={t.form.cycleUnitPlaceholder}
            />
          </div>
        </section>
      </div>
    </Dialog>
  );
};
