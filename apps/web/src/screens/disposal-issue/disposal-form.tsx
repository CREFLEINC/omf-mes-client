import { Checkbox, TextField } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { TimeField } from '../../patterns/time-field';
import {
  canChooseDisposalPartner,
  codeNote,
  codePlaceholder,
  disposalPartnerNote,
  disposalPartnerPlaceholder,
  type CodeOptionSets,
  type DisposalPartnerCondition,
} from './code-options';
import { SelectField } from './select-field';
import type { DisposalCodeKey, DisposalDraft, SelectOption } from './types';
import { CODE_FIELD_NAMES } from './validation';

const t = messages.disposalIssue;

export interface DisposalFormProps {
  values: DisposalDraft;
  codeOptions: CodeOptionSets;
  disposalPartnerOptions: readonly SelectOption[];
  disposalPartnerCondition: DisposalPartnerCondition;
  fieldErrors: Record<string, string>;
  isLocked: boolean;
  onChangeCode: (key: DisposalCodeKey, value: string) => void;
  onChangeIssuedDate: (value: string) => void;
  onChangeIssuedTime: (value: string) => void;
  onChangeRemarks: (value: string) => void;
  onToggleSelfDisposal: (isSelfDisposal: boolean) => void;
  onChangeDisposalPartner: (value: string) => void;
  onChangeReason: (value: string) => void;
}

export const DisposalForm = ({
  values,
  codeOptions,
  disposalPartnerOptions,
  disposalPartnerCondition,
  fieldErrors,
  isLocked,
  onChangeCode,
  onChangeIssuedDate,
  onChangeIssuedTime,
  onChangeRemarks,
  onToggleSelfDisposal,
  onChangeDisposalPartner,
  onChangeReason,
}: DisposalFormProps) => {
  const issuedDateId = useId();
  const issuedErrorId = `${issuedDateId}-error`;
  const issuedError = fieldErrors.issuedAt;

  const partnerNote = values.isSelfDisposal
    ? t.form.selfDisposalChosen
    : disposalPartnerNote(disposalPartnerCondition);
  const canChoosePartner = canChooseDisposalPartner(disposalPartnerCondition);

  const codeField = (key: DisposalCodeKey, label: string) => {
    const options = codeOptions[key];

    return (
      <SelectField
        required
        label={label}
        options={options}
        value={values.codes[key]}
        note={codeNote(options)}
        placeholder={
          options.length === 0
            ? codePlaceholder()
            : messages.screenPatterns.referencePicker.select(label)
        }
        disabled={isLocked || options.length === 0}
        error={fieldErrors[CODE_FIELD_NAMES[key]]}
        onChange={(value) => {
          onChangeCode(key, value);
        }}
      />
    );
  };

  return (
    <>
      <div className="form-grid">
        {codeField('issueType', t.formFields.issueType)}
        {codeField('sourceDocumentType', t.formFields.sourceDocumentType)}
        {codeField('reason', t.formFields.reason)}

        <div className="field-cell">
          <InfoLabel
            htmlFor={issuedDateId}
            label={t.formFields.issuedDate}
            info={t.form.businessDateDerived}
            required
          />
          <DatePicker
            id={issuedDateId}
            mode="single"
            placeholder={messages.common.selectDate}
            value={values.issuedDate === '' ? null : values.issuedDate}
            disabled={isLocked}
            invalid={issuedError !== undefined}
            aria-describedby={issuedError === undefined ? undefined : issuedErrorId}
            onChange={onChangeIssuedDate}
          />
        </div>

        <div className="field-cell">
          <span className="field-label">
            {t.formFields.issuedTime}
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <TimeField
            labels={{
              field: t.formFields.issuedTime,
              hourList: messages.screenPatterns.dateTimeField.hour(t.formFields.issuedTime),
              minuteList: messages.screenPatterns.dateTimeField.minute(t.formFields.issuedTime),
              hourHead: messages.screenPatterns.dateTimeField.hourLabel,
              minuteHead: messages.screenPatterns.dateTimeField.minuteLabel,
              placeholder: messages.screenPatterns.dateTimeField.timePlaceholder,
            }}
            hour={values.issuedTime.slice(0, 2)}
            minute={values.issuedTime.slice(3, 5)}
            disabled={isLocked}
            invalid={issuedError !== undefined}
            describedBy={issuedError === undefined ? undefined : issuedErrorId}
            onChange={(hour, minute) => {
              onChangeIssuedTime(`${hour}:${minute}`);
            }}
            onClear={() => {
              onChangeIssuedTime('');
            }}
          />
          {issuedError !== undefined && (
            <span id={issuedErrorId} className="field-error">
              {issuedError}
            </span>
          )}
        </div>

        <div className="field-cell">
          <TextField
            fullWidth
            label={t.formFields.remarks}
            placeholder={t.form.remarksPlaceholder}
            value={values.remarks}
            disabled={isLocked}
            error={fieldErrors.remarks}
            onChange={(event) => {
              onChangeRemarks(event.target.value);
            }}
          />
        </div>

        <div className="field-cell">
          <Checkbox
            checked={values.isSelfDisposal}
            disabled={isLocked}
            onChange={(event) => {
              onToggleSelfDisposal(event.target.checked);
            }}
          >
            {t.formFields.selfDisposal}
          </Checkbox>
        </div>

        <SelectField
          label={t.formFields.disposalPartner}
          required={!values.isSelfDisposal}
          options={[...disposalPartnerOptions]}
          value={values.disposalPartnerId}
          note={partnerNote}
          error={fieldErrors.destinationId}
          placeholder={
            disposalPartnerPlaceholder(disposalPartnerCondition) ??
            messages.screenPatterns.referencePicker.select(t.formFields.disposalPartner)
          }
          disabled={isLocked || values.isSelfDisposal || !canChoosePartner}
          onChange={onChangeDisposalPartner}
        />
      </div>

      <div className="field-cell disposal-issue-reason">
        <TextField
          fullWidth
          label={t.formFields.submitReason}
          required
          value={values.reason}
          placeholder={t.form.reasonPlaceholder}
          disabled={isLocked}
          error={fieldErrors.reason}
          onChange={(event) => {
            onChangeReason(event.target.value);
          }}
        />
      </div>
    </>
  );
};
