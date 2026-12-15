import { AlertBanner, Button, Switch, TextField } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import {
  codeNote,
  PLACEHOLDER_AGENCY_TYPES,
  PLACEHOLDER_HISTORY_TYPES,
  PLACEHOLDER_RESULT_CODES,
} from './code-options';
import { FieldLabel } from './field-label';
import {
  isCalibrationType,
  updatesMaster,
  type CalibrationDraft,
  type DraftErrors,
} from './form-draft';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.gaugeCalibration;

export interface HistoryFormProps {
  draft: CalibrationDraft;
  errors: DraftErrors;
  equipmentOptions: SelectOption[];
  equipmentNote?: string;
  isSaving: boolean;
  onChange: (draft: CalibrationDraft) => void;
  onSubmit: () => void;
  onReset: () => void;
}

export const HistoryForm = ({
  draft,
  errors,
  equipmentOptions,
  equipmentNote,
  isSaving,
  onChange,
  onSubmit,
  onReset,
}: HistoryFormProps) => {
  const performedOnId = useId();
  const nextDueOnId = useId();
  const certificateId = `${performedOnId}-certificate`;
  const agencyNameId = `${performedOnId}-agency`;
  const toleranceId = `${performedOnId}-tolerance`;
  const remarksId = `${performedOnId}-remarks`;

  const calibrationOnly = isCalibrationType(draft);
  const resultBlocked = PLACEHOLDER_RESULT_CODES.length === 0;

  const set = (patch: Partial<CalibrationDraft>): void => {
    onChange({ ...draft, ...patch });
  };

  return (
    <>
      <div className="banner-slot">
        <AlertBanner variant="warning" title={t.form.immutableLead}>
          {t.form.masterEffect}
        </AlertBanner>
      </div>

      <div className="form-grid gauge-calibration-form-grid">
        <SelectField
          label={t.form.equipment}
          options={equipmentOptions}
          value={draft.equipment}
          note={equipmentNote}
          error={errors.equipment}
          placeholder={t.form.selectPlaceholder}
          wide
          required
          onChange={(value) => {
            set({ equipment: value });
          }}
        />

        <SelectField
          label={t.form.historyType}
          options={[...PLACEHOLDER_HISTORY_TYPES]}
          value={draft.historyTypeCode}
          note={codeNote(PLACEHOLDER_HISTORY_TYPES, t.form.historyType)}
          error={errors.historyTypeCode}
          placeholder={t.form.selectPlaceholder}
          disabled={PLACEHOLDER_HISTORY_TYPES.length === 0}
          wide
          required
          onChange={(value) => {
            set({ historyTypeCode: value });
          }}
        />

        <div className="field-cell">
          <FieldLabel htmlFor={performedOnId} label={t.form.performedOn} required />
          <DatePicker
            id={performedOnId}
            mode="single"
            clearable
            placeholder={messages.common.selectDate}
            invalid={errors.performedOn !== undefined}
            value={draft.performedOn === '' ? null : draft.performedOn}
            onChange={(value) => {
              set({ performedOn: value ?? '' });
            }}
          />
          {errors.performedOn !== undefined && (
            <span className="field-error">{errors.performedOn}</span>
          )}
        </div>

        <SelectField
          label={t.form.result}
          options={[...PLACEHOLDER_RESULT_CODES]}
          value={draft.resultCode}
          note={
            resultBlocked
              ? t.codes.resultBlocked
              : codeNote(PLACEHOLDER_RESULT_CODES, t.form.result)
          }
          error={errors.resultCode}
          placeholder={t.form.selectPlaceholder}
          disabled={resultBlocked}
          wide
          required
          onChange={(value) => {
            set({ resultCode: value });
          }}
        />

        <div className="field-cell">
          <FieldLabel htmlFor={certificateId} label={t.form.certificateNo} />
          <TextField
            id={certificateId}
            value={draft.certificateNo}
            disabled={!calibrationOnly}
            onChange={(event) => {
              set({ certificateNo: event.target.value });
            }}
          />
          {!calibrationOnly && <span className="field-note">{t.form.calibrationOnly}</span>}
        </div>

        <SelectField
          label={t.form.agencyType}
          options={[...PLACEHOLDER_AGENCY_TYPES]}
          value={draft.agencyTypeCode}
          note={
            calibrationOnly
              ? codeNote(PLACEHOLDER_AGENCY_TYPES, t.form.agencyType)
              : t.form.calibrationOnly
          }
          placeholder={t.form.selectPlaceholder}
          disabled={!calibrationOnly || PLACEHOLDER_AGENCY_TYPES.length === 0}
          wide
          onChange={(value) => {
            set({ agencyTypeCode: value });
          }}
        />

        <div className="field-cell">
          <FieldLabel htmlFor={agencyNameId} label={t.form.agencyName} />
          <TextField
            id={agencyNameId}
            value={draft.agencyName}
            disabled={!calibrationOnly}
            onChange={(event) => {
              set({ agencyName: event.target.value });
            }}
          />
          {!calibrationOnly && <span className="field-note">{t.form.calibrationOnly}</span>}
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={nextDueOnId} label={t.form.nextDueOn} />
          <DatePicker
            id={nextDueOnId}
            mode="single"
            clearable
            placeholder={messages.common.selectDate}
            disabled={!calibrationOnly}
            invalid={errors.nextDueOn !== undefined}
            value={draft.nextDueOn === '' ? null : draft.nextDueOn}
            onChange={(value) => {
              set({ nextDueOn: value ?? '' });
            }}
          />
          {errors.nextDueOn !== undefined && (
            <span className="field-error">{errors.nextDueOn}</span>
          )}
          <span className="field-note">
            {calibrationOnly ? t.form.nextDueManual : t.form.calibrationOnly}
          </span>
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={toleranceId} label={t.form.tolerance} />
          <TextField
            id={toleranceId}
            value={draft.toleranceNote}
            disabled={!calibrationOnly}
            onChange={(event) => {
              set({ toleranceNote: event.target.value });
            }}
          />
          {!calibrationOnly && <span className="field-note">{t.form.calibrationOnly}</span>}
        </div>

        <div className="field-cell form-grid-full">
          <FieldLabel htmlFor={remarksId} label={t.form.remarks} />
          <TextField
            id={remarksId}
            value={draft.remarks}
            onChange={(event) => {
              set({ remarks: event.target.value });
            }}
          />
        </div>

        <div className="field-cell form-grid-full">
          <Switch
            label={t.form.blocksUse}
            checked={draft.blocksUse}
            onChange={(event) => {
              set({ blocksUse: event.target.checked });
            }}
          />
          <span className="field-note">{t.form.blocksUseNote}</span>
        </div>
      </div>

      <div className="form-actions">
        <Button variant="outlined" onClick={onReset} disabled={isSaving}>
          {t.form.reset}
        </Button>
        <Button onClick={onSubmit} disabled={isSaving || resultBlocked}>
          {t.form.submit}
        </Button>
      </div>
      {updatesMaster(draft) && <p className="pane-lead">{t.confirm.masterEffect}</p>}
    </>
  );
};
