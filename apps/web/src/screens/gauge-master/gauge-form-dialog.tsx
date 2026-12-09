import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { CodeLockTextField } from '../../patterns/master';
import { Select } from '../../patterns/select';
import type { CodeOption } from './code-options';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';
import type { GaugeFormValues } from './types';

const t = messages.gaugeMaster;

/** 검교정 칸 첫 선택 — 대상 · 대상 아님(스위치와 흐린 칸 상자를 걷었다 · 2026-12-09 안 B). */
const CALIBRATION_TARGET_OPTIONS: CodeOption[] = [
  { value: 'Y', label: t.form.calibrationTarget },
  { value: 'N', label: t.form.calibrationNotTarget },
];

export interface GaugeFormDialogProps {
  typeOptions: CodeOption[];
  typeOptionsNote?: string;
  mode: 'create' | 'edit';
  values: GaugeFormValues;
  onChange: (patch: Partial<GaugeFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  plantOptions: CodeOption[];
  plantFixed: boolean;
  cycleOptions: CodeOption[];
  uomOptions: CodeOption[];
  optionsNote?: string;
  isSaving: boolean;
  canSave: boolean;
  onClose: () => void;
  onSave: () => void;
}

/**
 * 계측기 등록 · 수정 창. 짝 칸은 한 줄로 — 정밀도 [값][단위], 검교정 [대상][간격][단위] 마다(2026-12-09 안 B).
 * 상태 · 검교정 날짜는 상세에 있어 창에 다시 두지 않는다. 날짜는 상세의 [+ 검교정] 기록이 바꾼다.
 */
export const GaugeFormDialog = ({
  mode,
  values,
  onChange,
  typeOptions,
  typeOptionsNote,
  fieldErrors,
  banner,
  codeLockReason,
  plantOptions,
  plantFixed,
  cycleOptions,
  uomOptions,
  optionsNote,
  isSaving,
  canSave,
  onClose,
  onSave,
}: GaugeFormDialogProps) => {
  const precisionId = useId();
  const calibrationId = useId();
  const precisionError = fieldErrors.precisionValue ?? fieldErrors.precisionUomId;
  const cycleError = fieldErrors.calibrationCycleInterval ?? fieldErrors.calibrationCycleTypeCode;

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
          <Button disabled={isSaving || !canSave} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner}

        <CodeLockTextField
          lockReason={codeLockReason}
          label={t.fields.gaugeCode}
          placeholder={t.form.codePlaceholder}
          required
          value={values.equipmentCode}
          onChange={(event) => onChange({ equipmentCode: event.target.value })}
          error={fieldErrors.equipmentCode}
        />

        <SelectField
          label={t.fields.gaugeType}
          required
          options={typeOptions}
          value={values.equipmentTypeCode}
          onChange={(value) => onChange({ equipmentTypeCode: value })}
          error={fieldErrors.equipmentTypeCode}
          placeholder={t.form.typePlaceholder}
          note={typeOptionsNote}
        />

        <div className="form-grid-full">
          <TextField
            label={t.fields.gaugeName}
            placeholder={t.form.namePlaceholder}
            fullWidth
            required
            value={values.equipmentName}
            onChange={(event) => onChange({ equipmentName: event.target.value })}
            error={fieldErrors.equipmentName}
          />
        </div>

        {/*
         * ⭐ **공장은 등록에서만 고른다** — 수정 본문이 받지 않는다. 범위 공장이 여럿이거나 범위를 모를 때만
         * 등록에서 고른다(#369 사용자 지시).
         */}
        {mode === 'create' && !plantFixed && (
          <div className="form-grid-full">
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
          </div>
        )}

        {/* 정밀도 — 값과 단위가 짝이다(「0.01」만으로는 mm 인지 μm 인지 모른다). 필수는 아니다. */}
        <div className="field-cell form-grid-full">
          <FieldLabel
            htmlFor={precisionId}
            label={t.fields.precision}
            required={values.precisionValue.trim() !== '' || values.precisionUomId !== ''}
          />
          <div className="gauge-form-pair">
            <TextField
              id={precisionId}
              fullWidth
              containerClassName="gauge-form-pair-grow"
              placeholder={t.form.precisionValuePlaceholder}
              inputMode="decimal"
              value={values.precisionValue}
              onChange={(event) => onChange({ precisionValue: event.target.value })}
              aria-invalid={fieldErrors.precisionValue !== undefined || undefined}
            />
            <div className="gauge-form-pair-unit">
              <Select
                aria-label={t.fields.precisionUom}
                options={uomOptions}
                value={values.precisionUomId === '' ? null : values.precisionUomId}
                onChange={(value) => onChange({ precisionUomId: value })}
                placeholder={t.form.uomPlaceholder}
                invalid={fieldErrors.precisionUomId !== undefined}
              />
            </div>
          </div>
          {(precisionError ?? optionsNote) !== undefined && (
            <span className={precisionError === undefined ? 'field-note' : 'field-error'}>
              {precisionError ?? optionsNote}
            </span>
          )}
        </div>

        {/*
         * 검교정 — [대상 · 대상 아님][간격][단위] 마다. 대상 아님이면 주기 두 칸을 감춘다.
         * 값은 지우지 않고 남겨 두고, 비우는 자리는 보낼 때 하나다(`toGaugeUpdate`).
         */}
        <div className="field-cell form-grid-full">
          <FieldLabel
            htmlFor={calibrationId}
            label={t.fields.calibration}
            required={values.calibrationRequired}
          />
          <div className="gauge-form-pair">
            <div className="gauge-form-pair-unit">
              <Select
                id={calibrationId}
                options={CALIBRATION_TARGET_OPTIONS}
                value={values.calibrationRequired ? 'Y' : 'N'}
                onChange={(value) => onChange({ calibrationRequired: value === 'Y' })}
              />
            </div>
            {values.calibrationRequired && (
              <>
                <TextField
                  containerClassName="gauge-form-pair-interval"
                  aria-label={t.fields.calibrationCycleInterval}
                  placeholder={t.form.cycleIntervalPlaceholder}
                  inputMode="numeric"
                  value={values.calibrationCycleInterval}
                  onChange={(event) => onChange({ calibrationCycleInterval: event.target.value })}
                  aria-invalid={fieldErrors.calibrationCycleInterval !== undefined || undefined}
                />
                <div className="gauge-form-pair-unit">
                  <Select
                    aria-label={t.fields.calibrationCycleType}
                    options={cycleOptions}
                    value={
                      values.calibrationCycleTypeCode === ''
                        ? null
                        : values.calibrationCycleTypeCode
                    }
                    onChange={(value) => onChange({ calibrationCycleTypeCode: value })}
                    placeholder={t.form.cyclePlaceholder}
                    invalid={fieldErrors.calibrationCycleTypeCode !== undefined}
                  />
                </div>
                <span className="gauge-form-pair-suffix">{t.form.cycleEverySuffix}</span>
              </>
            )}
          </div>
          {cycleError !== undefined && <span className="field-error">{cycleError}</span>}
        </div>
      </div>
    </Dialog>
  );
};
