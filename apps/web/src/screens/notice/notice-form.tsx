import { Checkbox, TextArea, TextField } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { needsWorkOrder, SCOPE_CODES, isSupportedScope, scopeLabel } from './codes';
import { FieldLabel } from './field-label';
import { lookupNote, type LookupResult } from './lookups';
import type { DraftErrors, NoticeDraft } from './notice-draft';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.notice;

export interface NoticeFormProps {
  draft: NoticeDraft;
  errors: DraftErrors;
  saveError: ApiError | null;
  fieldErrors: Record<string, string>;
  workOrders: LookupResult;
  onChange: (patch: Partial<NoticeDraft>) => void;
}

const scopeOptions = (): SelectOption[] =>
  SCOPE_CODES.filter(isSupportedScope).map((code) => ({
    value: code,
    label: scopeLabel(code),
  }));

export const NoticeForm = ({
  draft,
  errors,
  saveError,
  fieldErrors,
  workOrders,
  onChange,
}: NoticeFormProps) => {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const bodyId = `${baseId}-body`;
  const startId = `${baseId}-start`;
  const endId = `${baseId}-end`;

  const wantsWorkOrder = needsWorkOrder(draft.scopeCode);

  const emptyRequired = (value: string): string | undefined =>
    value.trim() === '' ? 'notice-required-empty' : undefined;

  return (
    <>
      <SaveErrorBanner error={saveError} />

      <div className="form-grid">
        <div className="field-cell form-grid-full">
          <FieldLabel htmlFor={titleId} label={t.form.title} required />
          <TextField
            id={titleId}
            aria-required="true"
            containerClassName={emptyRequired(draft.title)}
            value={draft.title}
            placeholder={t.form.titlePlaceholder}
            maxLength={200}
            error={errors.title ?? fieldErrors.title}
            onChange={(event) => {
              onChange({ title: event.target.value });
            }}
          />
        </div>

        <div className="field-cell form-grid-full">
          <FieldLabel htmlFor={bodyId} label={t.form.body} required />
          <TextArea
            id={bodyId}
            aria-required="true"
            containerClassName={emptyRequired(draft.body)}
            value={draft.body}
            placeholder={t.form.bodyPlaceholder}
            rows={6}
            fullWidth
            error={errors.body ?? fieldErrors.body}
            onChange={(event) => {
              onChange({ body: event.target.value });
            }}
          />
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={startId} label={t.form.startDate} required />
          <DatePicker
            id={startId}
            mode="single"
            clearable
            placeholder={t.filters.datePlaceholder}
            invalid={
              draft.startDate === '' || (errors.startDate ?? fieldErrors.startDate) !== undefined
            }
            value={draft.startDate === '' ? null : draft.startDate}
            onChange={(value) => {
              onChange({ startDate: value ?? '' });
            }}
          />
          {(errors.startDate ?? fieldErrors.startDate) !== undefined && (
            <span className="field-error">{errors.startDate ?? fieldErrors.startDate}</span>
          )}
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={endId} label={t.form.endDate} info={t.form.endDateNote} />
          <DatePicker
            id={endId}
            mode="single"
            clearable
            placeholder={t.filters.datePlaceholder}
            invalid={(errors.endDate ?? fieldErrors.endDate) !== undefined}
            value={draft.endDate === '' ? null : draft.endDate}
            onChange={(value) => {
              onChange({ endDate: value ?? '' });
            }}
          />
          {(errors.endDate ?? fieldErrors.endDate) !== undefined && (
            <span className="field-error">{errors.endDate ?? fieldErrors.endDate}</span>
          )}
        </div>

        <SelectField
          required
          label={t.form.scope}
          options={scopeOptions()}
          value={draft.scopeCode}
          info={draft.scopeCode === 'COMPANY' ? t.scope.companyNote : undefined}
          error={errors.scopeCode ?? fieldErrors.scopeCode}
          placeholder={t.form.scopePlaceholder}
          wide
          onChange={(value) => {
            onChange({ scopeCode: value, workOrder: needsWorkOrder(value) ? draft.workOrder : '' });
          }}
        />

        {wantsWorkOrder && (
          <SelectField
            required
            label={t.form.workOrder}
            options={workOrders.entries.map((entry) => ({
              value: entry.value,
              label: entry.label,
            }))}
            value={draft.workOrder}
            note={lookupNote(workOrders, t.form.workOrderLookupFailed)}
            error={errors.workOrder ?? fieldErrors.targetWorkOrderId}
            placeholder={t.form.workOrderPlaceholder}
            wide
            onChange={(value) => {
              onChange({ workOrder: value });
            }}
          />
        )}

        <div className="field-cell field-cell-unlabeled check-group">
          <Checkbox
            checked={draft.acknowledgeRequired}
            onChange={(event) => {
              onChange({ acknowledgeRequired: event.target.checked });
            }}
          >
            {t.form.acknowledgeRequired}
          </Checkbox>
        </div>
      </div>
    </>
  );
};
