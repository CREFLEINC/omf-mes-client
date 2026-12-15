import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { InfoTip } from '../../patterns/info-tip';
import { FieldLabel } from './field-label';
import type { CodeOption } from './options';
import { ratioWarning } from './ratio-validation';
import { SelectField } from './select-field';
import { SCOPE_AXES, type RatioFormValues, type ScopeAxis } from './types';

const t = messages.shotConversion;

export type ScopeOptions = Record<Exclude<ScopeAxis, 'itemId'>, CodeOption[]>;

interface ReadOnlyFieldProps {
  label: string;
  value: string;
  info: string;
}

const ReadOnlyField = ({ label, value, info }: ReadOnlyFieldProps) => {
  const labelId = useId();

  return (
    <div className="field-cell">
      <span className="info-label">
        <span className="field-label" id={labelId}>
          {label}
        </span>
        <InfoTip text={info} />
      </span>
      <p aria-labelledby={labelId}>{value}</p>
    </div>
  );
};

export interface RatioFormDialogProps {
  mode: 'create' | 'edit';
  values: RatioFormValues;
  onChange: (patch: Partial<RatioFormValues>) => void;
  onChangeScope: (axis: ScopeAxis, value: string) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  scopeOptions: ScopeOptions;
  scopeText: string;
  optionsNote?: string;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const RatioFormDialog = ({
  mode,
  values,
  onChange,
  onChangeScope,
  fieldErrors,
  banner,
  scopeOptions,
  scopeText,
  optionsNote,
  isSaving,
  onClose,
  onSave,
}: RatioFormDialogProps) => {
  const isCreate = mode === 'create';
  const warning = ratioWarning(values);
  const ratioId = useId();
  const effectiveFromId = useId();
  const effectiveToId = useId();
  const effectiveFromErrorId = `${effectiveFromId}-error`;
  const effectiveToErrorId = `${effectiveToId}-error`;
  const isFilled = values.ratio.trim() !== '' && values.effectiveFrom !== '';
  const scopeInfo =
    optionsNote === undefined ? t.form.scopeNote : `${t.form.scopeNote} ${optionsNote}`;

  return (
    <Dialog
      className={isCreate ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      size="lg"
      title={isCreate ? t.form.createTitle : t.form.editTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose} disabled={isSaving}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onSave} loading={isSaving} disabled={!isFilled}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner !== null && banner !== undefined && <div className="form-grid-full">{banner}</div>}

        {isCreate ? (
          <div className="form-grid-full">
            <fieldset
              className="picker-group shot-conversion-scope"
              aria-label={t.form.scopeLegend}
            >
              <legend className="field-label">
                <span className="info-label">
                  {t.form.scopeLegend}
                  <InfoTip text={scopeInfo} />
                </span>
              </legend>

              <div className="form-grid">
                {SCOPE_AXES.map((axis) => (
                  <SelectField
                    key={axis}
                    label={t.scope[axis]}
                    options={[
                      { value: '', label: t.form.scopeAll },
                      ...(axis === 'itemId' ? [] : scopeOptions[axis]),
                    ]}
                    searchItems={axis === 'itemId'}
                    value={values.scope[axis]}
                    onChange={(value) => onChangeScope(axis, value)}
                    error={fieldErrors[axis]}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        ) : (
          <ReadOnlyField label={t.form.scopeLegend} value={scopeText} info={t.form.scopeFixed} />
        )}

        <div className="field-cell">
          <FieldLabel htmlFor={ratioId} label={t.fields.ratio} required info={t.form.ratioNote} />
          <TextField
            id={ratioId}
            required
            value={values.ratio}
            onChange={(event) => onChange({ ratio: event.target.value })}
            placeholder={t.form.ratioPlaceholder}
            error={fieldErrors.valueNumeric}
          />
        </div>

        {warning !== null && (
          <div className="form-grid-full">
            <div className="banner-slot">
              <AlertBanner variant="warning">{warning}</AlertBanner>
            </div>
          </div>
        )}

        <div className="field-cell">
          <FieldLabel htmlFor={effectiveFromId} label={t.form.effectiveFrom} required />
          <DatePicker
            id={effectiveFromId}
            mode="single"
            placeholder={messages.common.selectDate}
            value={values.effectiveFrom === '' ? null : values.effectiveFrom}
            invalid={fieldErrors.effectiveFrom !== undefined}
            aria-describedby={
              fieldErrors.effectiveFrom === undefined ? undefined : effectiveFromErrorId
            }
            onChange={(value) => onChange({ effectiveFrom: value })}
          />
          {fieldErrors.effectiveFrom !== undefined && (
            <span id={effectiveFromErrorId} className="field-error">
              {fieldErrors.effectiveFrom}
            </span>
          )}
        </div>

        <div className="field-cell">
          <FieldLabel
            htmlFor={effectiveToId}
            label={t.form.effectiveTo}
            info={t.form.effectiveToNote}
          />
          <DatePicker
            id={effectiveToId}
            mode="single"
            clearable
            placeholder={messages.common.selectDate}
            value={values.effectiveTo === '' ? null : values.effectiveTo}
            invalid={fieldErrors.effectiveTo !== undefined}
            aria-describedby={
              fieldErrors.effectiveTo === undefined ? undefined : effectiveToErrorId
            }
            onChange={(value) => onChange({ effectiveTo: value ?? '' })}
          />
          {fieldErrors.effectiveTo !== undefined && (
            <span id={effectiveToErrorId} className="field-error">
              {fieldErrors.effectiveTo}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  );
};
