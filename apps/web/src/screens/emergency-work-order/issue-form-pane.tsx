import { TextArea, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { type ReactNode, useId, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { ItemSpec } from '../../patterns/item-spec';
import type { IssueFormErrors, IssueFormValue } from './issue-form';
import type { SelectedItem } from './types';

export interface IssueFormPaneProps {
  value: IssueFormValue;
  errors: IssueFormErrors;
  item: SelectedItem | null;
  uomLabel: string;
  action?: ReactNode;
  onChange: (next: IssueFormValue) => void;
}

export const IssueFormPane = ({
  value,
  errors,
  item,
  uomLabel,
  action,
  onChange,
}: IssueFormPaneProps) => {
  const t = messages.emergencyWorkOrder.form;
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const reasonId = useId();
  const dueDateId = useId();
  const dueDateErrorId = `${dueDateId}-error`;

  const emptyRequired = (value: string): string | undefined =>
    value.trim() === '' ? 'emergency-work-order-required-empty' : undefined;

  const unit =
    item === null || uomLabel === messages.emergencyWorkOrder.uomUnknown ? null : uomLabel;

  const set = (field: keyof IssueFormValue, next: string): void => {
    setTouched((current) => ({ ...current, [field]: true }));
    onChange({ ...value, [field]: next });
  };

  const errorOf = (field: keyof IssueFormErrors): string | undefined => {
    if (touched[field] !== true) return undefined;

    const message = errors[field];
    const isEmptyRequired =
      (field === 'orderQty' && value.orderQty.trim() === '') ||
      (field === 'remarks' && value.remarks.trim() === '');

    return isEmptyRequired ? undefined : message;
  };

  const dueDateError = errorOf('dueDate');

  return (
    <section className="pane emergency-work-order-pane" aria-label={t.title}>
      <div className="emergency-work-order-form-head">
        <h2 className="pane-title">{t.title}</h2>
        {action}
      </div>

      <div className="emergency-work-order-form-grid">
        <div
          className="field-cell emergency-work-order-form-item emergency-work-order-form-item-half"
          data-empty={item === null}
        >
          <span className="field-label">{t.itemCode}</span>
          <strong>{item === null ? '—' : item.itemCode}</strong>
        </div>
        <div
          className="field-cell emergency-work-order-form-item emergency-work-order-form-item-half"
          data-empty={item === null}
        >
          <span className="field-label">{t.itemName}</span>
          <strong>{item === null ? '—' : item.itemName}</strong>
        </div>
        <div className="field-cell emergency-work-order-form-item" data-empty={item === null}>
          <span className="field-label">{messages.common.itemSpec}</span>
          <strong>
            <ItemSpec of={{ itemId: item?.itemId }} />
          </strong>
        </div>

        <TextField
          label={t.orderQty}
          required
          containerClassName={emptyRequired(value.orderQty)}
          inputMode="decimal"
          value={value.orderQty}
          trailingIcon={
            unit === null ? undefined : <span className="emergency-work-order-uom">{unit}</span>
          }
          error={errorOf('orderQty')}
          onChange={(event) => {
            set('orderQty', event.target.value);
          }}
        />

        <div className="field-cell">
          <label className="field-label" htmlFor={dueDateId}>
            {`${t.plannedEnd} (${t.optional})`}
          </label>
          <DatePicker
            id={dueDateId}
            clearable
            placeholder={messages.common.selectDate}
            value={value.dueDate === '' ? null : value.dueDate}
            invalid={dueDateError !== undefined}
            aria-describedby={dueDateError === undefined ? undefined : dueDateErrorId}
            onChange={(next) => {
              set('dueDate', next ?? '');
            }}
          />
          {dueDateError !== undefined && (
            <span id={dueDateErrorId} className="field-error">
              {dueDateError}
            </span>
          )}
        </div>

        <div className="emergency-work-order-form-reason">
          <span className="field-label emergency-work-order-reason-label">
            <label htmlFor={reasonId}>{t.reason}</label>
            <span aria-hidden="true" className="required-mark">
              {' '}
              *
            </span>
          </span>
          <TextArea
            id={reasonId}
            aria-label={t.reason}
            required
            containerClassName={emptyRequired(value.remarks)}
            placeholder={t.reasonPlaceholder}
            value={value.remarks}
            error={errorOf('remarks')}
            onChange={(event) => {
              set('remarks', event.target.value);
            }}
          />
        </div>
      </div>
    </section>
  );
};
