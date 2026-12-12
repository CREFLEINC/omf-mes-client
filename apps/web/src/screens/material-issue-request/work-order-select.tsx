import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { PagedSelect, type PagedOption } from '../../patterns/select';
import { FieldLabel } from './field-label';
import { fetchWorkOrderPage } from './queries';
import type { WorkOrderView } from './types';

const t = messages.materialIssueRequest;

const optionLabel = (row: WorkOrderView): string =>
  row.itemCode === null ? row.workOrderNo : `${row.workOrderNo} · ${row.itemCode}`;

export interface WorkOrderSelectProps {
  value: WorkOrderView | null;
  onChange: (workOrder: WorkOrderView) => void;
  disabled?: boolean;
  error?: string;
}

export const WorkOrderSelect = ({
  value,
  onChange,
  disabled = false,
  error,
}: WorkOrderSelectProps) => {
  const { client } = useApiClient();
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="field-cell wide-select material-issue-request-wo-field">
      <FieldLabel htmlFor={id} label={t.formFields.workOrder} required />
      <PagedSelect
        id={id}
        fitValue
        value={value === null ? null : String(value.workOrderId)}
        selectedOption={
          value === null ? null : { value: String(value.workOrderId), label: optionLabel(value) }
        }
        placeholder={t.placeholders.select}
        disabled={disabled}
        invalid={error !== undefined}
        aria-required
        aria-describedby={error === undefined ? undefined : errorId}
        queryKey={['material-issue-request', 'work-order-select']}
        fetchPage={async (q, page) => {
          const result = await fetchWorkOrderPage(client, q, page);
          return {
            options: result.items.map((row): PagedOption => ({
              value: String(row.workOrderId),
              label: optionLabel(row),
              data: row,
            })),
            total: result.page.total,
          };
        }}
        onOptionChange={(option) => {
          if (option.data !== undefined) onChange(option.data as WorkOrderView);
        }}
      />
      {error !== undefined && (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
};
