import { Button, Checkbox, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { InfoLabel, InfoTip } from '../../patterns/info-tip';
import { TimeField } from '../../patterns/time-field';
import { codeNote, codePlaceholder, type CodeOptionSets } from './code-options';
import { SelectField } from './select-field';
import type { ReturnCodeKey, ReturnDraft, SelectOption } from './types';
import { CODE_FIELD_NAMES } from './validation';

const t = messages.supplierReturn;
const dt = messages.screenPatterns.dateTimeField;

export interface ReturnFormProps {
  values: ReturnDraft;
  supplierOptions: SelectOption[];
  supplierNote?: string;
  hasSupplierError: boolean;
  codeOptions: CodeOptionSets;
  fieldErrors: Record<string, string>;
  isLocked: boolean;
  plannedReplacement?: boolean | undefined;
  onChangeSupplier: (value: string) => void;
  onChangeCode: (key: ReturnCodeKey, value: string) => void;
  onChangeIssuedDate: (value: string) => void;
  onChangeIssuedTime: (value: string) => void;
  onChangeReplacementExpected: (value: boolean) => void;
  onChangeSendToErp: (value: boolean) => void;
  onChangeRemarks: (value: string) => void;
  onRetrySupplierOptions: () => void;
}

export const ReturnForm = ({
  values,
  supplierOptions,
  supplierNote,
  hasSupplierError,
  codeOptions,
  fieldErrors,
  isLocked,
  plannedReplacement,
  onChangeSupplier,
  onChangeCode,
  onChangeIssuedDate,
  onChangeIssuedTime,
  onChangeReplacementExpected,
  onChangeSendToErp,
  onChangeRemarks,
  onRetrySupplierOptions,
}: ReturnFormProps) => {
  const issuedDateId = useId();
  const issuedErrorId = `${issuedDateId}-error`;
  const issuedError = fieldErrors.issuedAt;

  const codeField = (key: ReturnCodeKey, label: string) => (
    <SelectField
      required
      label={label}
      options={codeOptions[key]}
      value={values.codes[key]}
      note={codeNote(codeOptions[key])}
      placeholder={codeOptions[key].length === 0 ? codePlaceholder() : undefined}
      disabled={isLocked}
      error={fieldErrors[CODE_FIELD_NAMES[key]]}
      onChange={(value) => {
        onChangeCode(key, value);
      }}
    />
  );

  return (
    <>
      <div className="form-grid">
        <SelectField
          wide
          required
          label={t.fields.supplier}
          options={supplierOptions}
          value={values.supplier}
          note={supplierNote}
          disabled={isLocked}
          error={fieldErrors.destinationId}
          onChange={onChangeSupplier}
        />

        {codeField('issueType', t.fields.issueType)}
        {codeField('sourceDocumentType', t.fields.sourceDocumentType)}
        {codeField('destinationType', t.fields.destinationType)}
        {codeField('reason', t.fields.reason)}

        <div className="field-cell">
          <InfoLabel
            htmlFor={issuedDateId}
            label={t.fields.issuedDate}
            info={t.notes.businessDateDerived}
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
          <span className="field-label" aria-hidden="true">
            {t.fields.issuedTime}
            <span className="required-mark">{' *'}</span>
          </span>
          <TimeField
            labels={{
              field: t.fields.issuedTime,
              hourList: dt.hour(t.fields.issuedTime),
              minuteList: dt.minute(t.fields.issuedTime),
              hourHead: dt.hourLabel,
              minuteHead: dt.minuteLabel,
              placeholder: dt.timePlaceholder,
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

        <div className="check-group">
          <span className="info-label">
            <Checkbox
              checked={plannedReplacement ?? values.replacementExpected}
              disabled={isLocked || plannedReplacement !== undefined}
              onChange={(event) => {
                onChangeReplacementExpected(event.target.checked);
              }}
            >
              {t.fields.replacementExpected}
            </Checkbox>
            <InfoTip text={t.notes.replacementExpectedNote} />
          </span>

          <Switch
            label={t.fields.sendToErp}
            checked={values.sendToErp}
            disabled={isLocked}
            onChange={(event) => {
              onChangeSendToErp(event.target.checked);
            }}
          />
        </div>

        <div className="field-cell supplier-return-remarks">
          <TextField
            fullWidth
            label={t.fields.remarks}
            value={values.remarks}
            disabled={isLocked}
            error={fieldErrors.remarks}
            onChange={(event) => {
              onChangeRemarks(event.target.value);
            }}
          />
        </div>
      </div>

      {hasSupplierError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.partnersFailed}</span>
          <Button variant="outlined" size="sm" disabled={isLocked} onClick={onRetrySupplierOptions}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
