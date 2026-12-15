import { Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { codePlaceholder } from './code-options';
import { FieldLabel } from './field-label';
import type { OpenDraft } from './open-request';
import { SelectField } from './select-field';
import type { SelectOption } from './types';
import { OPEN_FIELD_NAMES } from './validation';

const t = messages.stocktaking;

export interface OpenFormProps {
  draft: OpenDraft;
  warehouseOptions: SelectOption[];
  countTypeOptions: SelectOption[];
  warehouseNote?: string;
  fieldErrors: Record<string, string>;
  isLocked: boolean;
  onChangeCountType: (value: string) => void;
  onChangeWarehouse: (value: string) => void;
  onChangePlannedDate: (value: string) => void;
  onChangeBlindCount: (checked: boolean) => void;
  warehouseInfo?: string;
  isBlindFirst?: boolean;
}

export const OpenForm = ({
  draft,
  warehouseOptions,
  countTypeOptions,
  warehouseNote,
  fieldErrors,
  isLocked,
  onChangeCountType,
  onChangeWarehouse,
  onChangePlannedDate,
  onChangeBlindCount,
  warehouseInfo,
  isBlindFirst = false,
}: OpenFormProps) => {
  const plannedDateId = useId();
  const plannedDateErrorId = `${plannedDateId}-error`;
  const plannedDateError = fieldErrors[OPEN_FIELD_NAMES.plannedDate];

  const countTypeField = (
    <>
      <SelectField
        required
        label={t.fields.countType}
        options={countTypeOptions}
        value={draft.countType}
        error={fieldErrors[OPEN_FIELD_NAMES.countType]}
        placeholder={codePlaceholder(t.fields.countType, countTypeOptions)}
        disabled={isLocked}
        onChange={onChangeCountType}
      />
    </>
  );

  const warehouseField = (
    <>
      <SelectField
        wide
        required
        label={t.fields.warehouse}
        options={warehouseOptions}
        value={draft.warehouse}
        note={warehouseNote}
        {...(warehouseInfo === undefined ? {} : { info: warehouseInfo })}
        error={fieldErrors[OPEN_FIELD_NAMES.warehouse]}
        placeholder={messages.screenPatterns.referencePicker.select(t.fields.warehouse)}
        disabled={isLocked}
        onChange={onChangeWarehouse}
      />
    </>
  );

  const plannedDateField = (
    <>
      <div className="field-cell">
        <FieldLabel htmlFor={plannedDateId} label={t.fields.plannedDate} required />
        <DatePicker
          id={plannedDateId}
          mode="single"
          placeholder={messages.common.selectDate}
          value={draft.plannedDate === '' ? null : draft.plannedDate}
          disabled={isLocked}
          invalid={plannedDateError !== undefined}
          aria-required
          aria-describedby={plannedDateError === undefined ? undefined : plannedDateErrorId}
          onChange={onChangePlannedDate}
        />
        {plannedDateError !== undefined && (
          <span id={plannedDateErrorId} className="field-error">
            {plannedDateError}
          </span>
        )}
      </div>
    </>
  );

  const blindField = (
    <>
      <div className="field-cell field-cell-unlabeled">
        <div className="check-group">
          <Checkbox
            checked={draft.blindCount}
            disabled={isLocked}
            onChange={(event) => {
              onChangeBlindCount(event.target.checked);
            }}
          >
            {t.fields.blindCount}
          </Checkbox>
        </div>
      </div>
    </>
  );

  return (
    <>
      <div className="form-grid">
        {isBlindFirst ? (
          <>
            {countTypeField}
            {blindField}
            {warehouseField}
            {plannedDateField}
          </>
        ) : (
          <>
            {countTypeField}
            {warehouseField}
            {plannedDateField}
            {blindField}
          </>
        )}
      </div>
    </>
  );
};
