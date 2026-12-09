import { Button, DatePicker, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import {
  CALIBRATION_HISTORY_TYPE,
  type CalibrationRecordDraft,
  type RecordErrors,
} from './calibration-record';
import type { CodeOption } from './code-options';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';

const t = messages.gaugeMaster.record;

export interface CalibrationRecordDialogProps {
  gaugeCode: string;
  draft: CalibrationRecordDraft;
  errors: RecordErrors;
  historyTypeOptions: CodeOption[];
  resultOptions: CodeOption[];
  /** 저장 실패 안내 자리 */
  banner: ReactNode;
  isSaving: boolean;
  /** 검교정일을 바꾸면 차기 예정일을 주기로 다시 채운다 — 창을 연 쪽이 주기를 안다 */
  onChange: (patch: Partial<CalibrationRecordDraft>) => void;
  onClose: () => void;
  onSave: () => void;
}

/**
 * 검교정 기록 창(2026-12-09 사용자 결정 안 B) — 계측기 상세 이력 머리 [+ 검교정]이 연다.
 * 기관 · 성적서 · 차기 예정일은 「교정」에만 뜻이 있어 점검을 고르면 감춘다.
 */
export const CalibrationRecordDialog = ({
  gaugeCode,
  draft,
  errors,
  historyTypeOptions,
  resultOptions,
  banner,
  isSaving,
  onChange,
  onClose,
  onSave,
}: CalibrationRecordDialogProps) => {
  const performedOnId = useId();
  const nextDueOnId = useId();
  const isCalibration = draft.historyTypeCode === CALIBRATION_HISTORY_TYPE;

  return (
    <Dialog
      className="dialog-icon-add"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={t.title(gaugeCode)}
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
      <div className="form-grid dialog-scroll gauge-record-form">
        {banner}

        <div className="field-cell">
          <FieldLabel htmlFor={performedOnId} label={t.performedOn} required />
          <DatePicker
            id={performedOnId}
            mode="single"
            placeholder={messages.common.selectDate}
            invalid={errors.performedOn !== undefined}
            value={draft.performedOn === '' ? null : draft.performedOn}
            onChange={(value) => onChange({ performedOn: value ?? '' })}
          />
          {errors.performedOn !== undefined && (
            <span className="field-error">{errors.performedOn}</span>
          )}
        </div>

        <SelectField
          label={t.historyType}
          required
          options={historyTypeOptions}
          value={draft.historyTypeCode}
          onChange={(value) => onChange({ historyTypeCode: value })}
          error={errors.historyTypeCode}
          placeholder={t.selectPlaceholder}
        />

        <SelectField
          label={t.result}
          required
          options={resultOptions}
          value={draft.resultCode}
          onChange={(value) => onChange({ resultCode: value })}
          error={errors.resultCode}
          placeholder={t.selectPlaceholder}
        />

        {isCalibration ? (
          <div className="field-cell">
            <FieldLabel htmlFor={nextDueOnId} label={t.nextDueOn} />
            <DatePicker
              id={nextDueOnId}
              mode="single"
              clearable
              placeholder={messages.common.selectDate}
              invalid={errors.nextDueOn !== undefined}
              value={draft.nextDueOn === '' ? null : draft.nextDueOn}
              onChange={(value) => onChange({ nextDueOn: value ?? '' })}
            />
            {errors.nextDueOn !== undefined && (
              <span className="field-error">{errors.nextDueOn}</span>
            )}
          </div>
        ) : (
          <span className="gauge-form-spacer" aria-hidden />
        )}

        {isCalibration && (
          <TextField
            label={t.agencyName}
            placeholder={t.agencyPlaceholder}
            value={draft.agencyName}
            onChange={(event) => onChange({ agencyName: event.target.value })}
            error={errors.agencyName}
          />
        )}

        {isCalibration && (
          <TextField
            label={t.certificateNo}
            placeholder={t.certificatePlaceholder}
            value={draft.certificateNo}
            onChange={(event) => onChange({ certificateNo: event.target.value })}
            error={errors.certificateNo}
          />
        )}

        <div className="form-grid-full">
          <TextField
            label={t.remarks}
            fullWidth
            value={draft.remarks}
            onChange={(event) => onChange({ remarks: event.target.value })}
            error={errors.remarks}
          />
        </div>
      </div>
    </Dialog>
  );
};
