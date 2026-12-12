import { TextArea, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel, InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';
import type { CodeOptionSource } from './lookups';
import type { NonconformanceFormValue } from './nonconformance-form';
import type { RequestFormValue } from './request-form';

const t = messages.dispositionRequest;

export interface RequestFieldsProps {
  isNew: boolean;
  nonconformance: NonconformanceFormValue;
  request: RequestFormValue;
  errors: { severityCode?: string; description?: string; requestedQty?: string };
  severity: CodeOptionSource;
  departments: CodeOptionSource;
  maxQtyText: string;
  uomLabel: string;
  isLocked: boolean;
  onChangeNonconformance: (value: NonconformanceFormValue) => void;
  onChangeRequest: (value: RequestFormValue) => void;
}

export const RequestFields = ({
  isNew,
  nonconformance,
  request,
  errors,
  severity,
  departments,
  maxQtyText,
  uomLabel,
  isLocked,
  onChangeNonconformance,
  onChangeRequest,
}: RequestFieldsProps) => {
  const severityId = useId();
  const departmentId = useId();
  const qtyId = useId();
  const descriptionId = useId();
  const remarksId = useId();
  const severityPending = severity.options.length === 0;

  const qty = (
    <div className="field-cell disposition-request-qty">
      <span className="info-label">
        <span className="field-label">
          <label htmlFor={qtyId}>
            {uomLabel === '' ? t.fields.requestedQty : `${t.fields.requestedQty} (${uomLabel})`}
          </label>
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <InfoTip text={t.form.qtyHelp(maxQtyText, uomLabel)} />
      </span>
      <TextField
        id={qtyId}
        value={request.qty}
        required
        fullWidth
        inputMode="decimal"
        disabled={isLocked}
        error={errors.requestedQty}
        onChange={(event) => onChangeRequest({ ...request, qty: event.target.value })}
      />
    </div>
  );

  const remarks = (
    <div className="field-cell disposition-request-remarks">
      <label className="field-label" htmlFor={remarksId}>
        {t.fields.remarks}
      </label>
      <TextField
        id={remarksId}
        value={request.remarks}
        fullWidth
        placeholder={t.form.remarksPlaceholder}
        disabled={isLocked}
        onChange={(event) => onChangeRequest({ ...request, remarks: event.target.value })}
      />
    </div>
  );

  if (!isNew) {
    return (
      <div className="filter-bar disposition-request-fields" role="group" aria-label={t.panes.form}>
        {qty}
        {remarks}
      </div>
    );
  }

  return (
    <div className="disposition-request-form" role="group" aria-label={t.panes.form}>
      <div className="filter-bar disposition-request-fields">
        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={severityId}>{t.fields.severity}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={severityId}
            options={severity.options}
            value={nonconformance.severityCode === '' ? null : nonconformance.severityCode}
            placeholder={severityPending ? t.codePlaceholder : t.form.severityPlaceholder}
            disabled={isLocked || severityPending}
            invalid={errors.severityCode !== undefined}
            aria-required
            onChange={(next) =>
              onChangeNonconformance({ ...nonconformance, severityCode: next ?? '' })
            }
          />
          {errors.severityCode !== undefined && (
            <span className="field-error" role="alert">
              {errors.severityCode}
            </span>
          )}
        </div>
        <div className="field-cell">
          <label className="field-label" htmlFor={departmentId}>
            {t.fields.department}
          </label>
          <Select
            id={departmentId}
            options={[{ value: '', label: t.form.departmentNone }, ...departments.options]}
            value={nonconformance.departmentId}
            disabled={isLocked}
            onChange={(next) =>
              onChangeNonconformance({ ...nonconformance, departmentId: next ?? '' })
            }
          />
        </div>
        {qty}
      </div>

      <div>
        <InfoLabel
          htmlFor={descriptionId}
          label={t.fields.description}
          info={t.form.descriptionHelp}
          required
        />
        <TextArea
          id={descriptionId}
          value={nonconformance.description}
          required
          fullWidth
          rows={3}
          placeholder={t.form.descriptionPlaceholder}
          disabled={isLocked}
          error={errors.description}
          onChange={(event) =>
            onChangeNonconformance({ ...nonconformance, description: event.target.value })
          }
        />
      </div>

      {remarks}
    </div>
  );
};
