import { AlertBanner, Button, Chip, Radio, RadioGroup, TextArea, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import {
  AQL_LEVEL_OPTIONS,
  AQL_SAMPLING,
  AQL_VALUE_OPTIONS,
  DEFAULT_AQL_LEVEL,
  FULL_INSPECTION,
  SAMPLING_METHOD_OPTIONS,
  ensureOption,
} from './code-options';
import { FieldLabel } from './field-label';
import type { VersionStatusView } from './plan-version-status';
import { SelectField } from './select-field';
import type { SelectOption, VersionFormValues } from './types';

const t = messages.inspectionStandard;

export type VersionFormMode = 'edit' | 'create';

export interface VersionFormPaneProps {
  mode: VersionFormMode;
  planVersion: number | null;
  status: VersionStatusView | null;
  values: VersionFormValues;
  onChange: (patch: Partial<VersionFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  transitionActions?: ReactNode;
  inDialog?: boolean;
  showAql: boolean;
}

export const VersionFormPane = ({
  mode,
  planVersion,
  status,
  values,
  onChange,
  fieldErrors,
  banner,
  isDirty,
  isSaving,
  onSave,
  onCancel,
  transitionActions,
  inDialog = false,
  showAql,
}: VersionFormPaneProps) => {
  const versionLabelId = useId();
  const statusLabelId = useId();
  const samplingRatioId = useId();
  const samplingQtyId = useId();
  const samplingBasisName = useId();
  const [samplingBasis, setSamplingBasis] = useState<'ratio' | 'qty'>(
    values.samplingQty !== '' ? 'qty' : 'ratio',
  );
  useEffect(() => {
    if (values.samplingQty !== '') setSamplingBasis('qty');
    else if (values.samplingRatio !== '') setSamplingBasis('ratio');
  }, [values.samplingQty, values.samplingRatio]);

  const isLocked = status !== null && !status.isEditable;
  const isFullInspection = values.samplingMethodCode === FULL_INSPECTION;
  const isAql = values.samplingMethodCode === AQL_SAMPLING;
  const isSamplingRequired = values.samplingMethodCode !== '' && !isFullInspection;
  const changeSamplingMethod = (samplingMethodCode: string) => {
    if (samplingMethodCode === AQL_SAMPLING) {
      onChange({
        samplingMethodCode,
        samplingRatio: '',
        samplingQty: '',
        acceptanceNumber: '',
        rejectionNumber: '',
        aqlInspectionLevelCode: values.aqlInspectionLevelCode || DEFAULT_AQL_LEVEL,
        aqlValue: AQL_VALUE_OPTIONS.some(
          (option) => Number(option.value) === Number(values.aqlValue),
        )
          ? values.aqlValue
          : '',
      });
      return;
    }
    onChange({
      samplingMethodCode,
      aqlInspectionLevelCode: '',
      ...(samplingMethodCode === FULL_INSPECTION ? { samplingRatio: '', samplingQty: '' } : {}),
    });
  };
  const stateLockMessage =
    status?.status === 'obsolete' ? t.stateLock.obsolete : t.stateLock.confirmed;

  return (
    <section className="pane" aria-label={t.panes.versionForm}>
      {isLocked && (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={t.stateLock.title}>
            {stateLockMessage}
          </AlertBanner>
        </div>
      )}

      {banner}

      <div className="form-grid">
        {!inDialog && planVersion !== null && (
          <div>
            <span className="field-label" id={versionLabelId}>
              {t.fields.planVersion}
            </span>
            <p aria-labelledby={versionLabelId}>{t.values.version(planVersion)}</p>
          </div>
        )}

        {!inDialog && status !== null && (
          <div className="field-cell">
            <span className="field-label" id={statusLabelId}>
              {t.fields.status}
            </span>
            <p aria-labelledby={statusLabelId}>
              <Chip variant="status" status={status.tone}>
                {status.label}
              </Chip>
            </p>
          </div>
        )}

        <SelectField
          label={t.fields.samplingMethod}
          required
          options={ensureOption(
            showAql
              ? SAMPLING_METHOD_OPTIONS
              : SAMPLING_METHOD_OPTIONS.filter((option) => option.value !== AQL_SAMPLING),
            values.samplingMethodCode,
          )}
          value={values.samplingMethodCode}
          placeholder={inDialog ? t.dialog.versionPlaceholders.samplingMethod : undefined}
          onChange={changeSamplingMethod}
          disabled={isLocked}
          error={fieldErrors.samplingMethodCode}
        />

        {isAql ? (
          <SelectField
            label={t.fields.aqlInspectionLevel}
            required
            options={ensureOption(AQL_LEVEL_OPTIONS, values.aqlInspectionLevelCode)}
            value={values.aqlInspectionLevelCode}
            placeholder={inDialog ? t.dialog.versionPlaceholders.aqlInspectionLevel : undefined}
            onChange={(aqlInspectionLevelCode) => onChange({ aqlInspectionLevelCode })}
            disabled={isLocked}
            error={fieldErrors.aqlInspectionLevelCode}
          />
        ) : (
          <div className="field-cell">
            <div className="inspection-standard-sampling-head">
              <FieldLabel
                htmlFor={samplingBasis === 'ratio' ? samplingRatioId : samplingQtyId}
                label={samplingBasis === 'ratio' ? t.fields.samplingRatio : t.fields.samplingQty}
                required={isSamplingRequired}
              />
              <span title={isFullInspection ? t.versionSection.samplingBasisLocked : undefined}>
                <RadioGroup
                  name={samplingBasisName}
                  orientation="horizontal"
                  className="inspection-standard-basis-radio"
                  aria-label={t.versionSection.samplingBasis}
                  value={samplingBasis}
                  disabled={isLocked || isFullInspection}
                  onChange={(next) => {
                    const value = next === 'qty' ? 'qty' : 'ratio';
                    setSamplingBasis(value);
                    onChange(value === 'ratio' ? { samplingQty: '' } : { samplingRatio: '' });
                  }}
                >
                  <Radio value="ratio">{t.versionSection.samplingByRatio}</Radio>
                  <Radio value="qty">{t.versionSection.samplingByQty}</Radio>
                </RadioGroup>
              </span>
            </div>
            {samplingBasis === 'ratio' ? (
              <TextField
                id={samplingRatioId}
                type="number"
                max={100}
                step="any"
                value={values.samplingRatio}
                placeholder={inDialog ? t.dialog.versionPlaceholders.samplingRatio : undefined}
                onChange={(event) => onChange({ samplingRatio: event.target.value })}
                disabled={isLocked || isFullInspection}
                aria-required={isSamplingRequired || undefined}
                error={fieldErrors.samplingRatio}
              />
            ) : (
              <TextField
                id={samplingQtyId}
                type="number"
                min={1}
                step={1}
                value={values.samplingQty}
                placeholder={inDialog ? t.dialog.versionPlaceholders.samplingQty : undefined}
                onChange={(event) => onChange({ samplingQty: event.target.value })}
                disabled={isLocked || isFullInspection}
                aria-required={isSamplingRequired || undefined}
                error={fieldErrors.samplingQty ?? fieldErrors.samplingRatio}
              />
            )}
          </div>
        )}

        {isAql ? (
          <SelectField
            label={t.fields.aqlValue}
            required
            options={ensureOption(AQL_VALUE_OPTIONS, values.aqlValue)}
            value={values.aqlValue}
            placeholder={inDialog ? t.dialog.versionPlaceholders.aqlValueSelect : undefined}
            onChange={(aqlValue) => onChange({ aqlValue })}
            disabled={isLocked}
            error={fieldErrors.aqlValue}
          />
        ) : (
          showAql && (
            <TextField
              type="number"
              label={t.fields.aqlValue}
              value={values.aqlValue}
              placeholder={inDialog ? t.dialog.versionPlaceholders.aqlValue : undefined}
              onChange={(event) => onChange({ aqlValue: event.target.value })}
              disabled={isLocked}
              error={fieldErrors.aqlValue}
            />
          )
        )}

        <TextField
          type="number"
          min={0}
          label={t.fields.acceptanceNumber}
          value={values.acceptanceNumber}
          placeholder={inDialog ? t.dialog.versionPlaceholders.acceptanceNumber : undefined}
          onChange={(event) => onChange({ acceptanceNumber: event.target.value })}
          disabled={isLocked || isAql}
          error={fieldErrors.acceptanceNumber}
        />

      </div>

      <div className="form-actions">
        {transitionActions}

        <Button
          variant="outlined"
          disabled={mode !== 'create' && !inDialog && (!isDirty || isLocked)}
          onClick={onCancel}
        >
          {messages.common.cancel}
        </Button>

        <Button disabled={!isDirty || isSaving || isLocked} loading={isSaving} onClick={onSave}>
          {mode === 'create' ? t.actions.createVersion : messages.common.save}
        </Button>
      </div>
    </section>
  );
};
