import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { ItemName, ItemSpecEntry } from '../../patterns/item-spec';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { FieldLabel } from './field-label';
import type { LookupResult } from './lookups';
import { SelectField } from './select-field';
import type { SelectOption, WorkOrderView } from './types';

const t = messages.materialIssueRequest;

export interface TargetPaneProps {
  warehouseOptions: SelectOption[];
  warehouseNote?: string;
  warehouseId: string;
  onChangeWarehouse: (value: string) => void;
  locationOptions: SelectOption[];
  locationNote?: string;
  destinationLocationId: string;
  onChangeDestination: (value: string) => void;
  requiredDate: string;
  requiredTime: string;
  onChangeRequiredDate: (value: string) => void;
  onChangeRequiredTime: (value: string) => void;
  headerErrors: Record<string, string>;
  isLocked: boolean;
  sourceWarehouse?: {
    options: SelectOption[];
    value: string;
    note?: string;
    info?: string;
    onChange: (value: string) => void;
  };
}

export const TargetPane = ({
  warehouseOptions,
  warehouseNote,
  warehouseId,
  onChangeWarehouse,
  locationOptions,
  locationNote,
  destinationLocationId,
  onChangeDestination,
  requiredDate,
  requiredTime,
  onChangeRequiredDate,
  onChangeRequiredTime,
  headerErrors,
  isLocked,
  sourceWarehouse,
}: TargetPaneProps) => {
  const dateId = useId();
  const requiredAtErrorId = useId();
  const requiredAtError = headerErrors.requiredAt;

  return (
    <section className="material-issue-request-target" aria-label={t.panes.target}>
      <div className="material-issue-request-target-row">
        <div className="filter-bar material-issue-request-target-group">
          {sourceWarehouse !== undefined && (
            <SelectField
              className="filter-field-place"
              label={t.sourceWarehouse.label}
              options={sourceWarehouse.options}
              value={sourceWarehouse.value}
              note={sourceWarehouse.note}
              info={sourceWarehouse.info}
              disabled={isLocked}
              onChange={sourceWarehouse.onChange}
            />
          )}

          {sourceWarehouse === undefined && (
            <SelectField
              className="filter-field-place"
              label={t.formFields.warehouse}
              options={warehouseOptions}
              value={warehouseId}
              placeholder={t.placeholders.select}
              note={warehouseNote}
              disabled={isLocked}
              onChange={onChangeWarehouse}
            />
          )}

          {sourceWarehouse === undefined && (
            <SelectField
              required
              className="filter-field-place"
              label={t.formFields.destinationLocation}
              options={locationOptions}
              value={destinationLocationId}
              placeholder={t.placeholders.select}
              note={locationNote}
              error={headerErrors.destinationLocationId}
              disabled={isLocked}
              onChange={onChangeDestination}
            />
          )}

          <div className="field-cell filter-field-sm">
            <FieldLabel htmlFor={dateId} label={t.formFields.requiredDate} />
            <DatePicker
              id={dateId}
              mode="single"
              placeholder={t.placeholders.date}
              value={requiredDate === '' ? null : requiredDate}
              disabled={isLocked}
              invalid={requiredAtError !== undefined}
              aria-describedby={requiredAtError === undefined ? undefined : requiredAtErrorId}
              onChange={onChangeRequiredDate}
            />
          </div>

          <div className="field-cell material-issue-request-time">
            <TextField
              type="time"
              label={t.formFields.requiredTime}
              value={requiredTime}
              disabled={isLocked}
              aria-invalid={requiredAtError !== undefined}
              aria-describedby={requiredAtError === undefined ? undefined : requiredAtErrorId}
              onChange={(event) => {
                onChangeRequiredTime(event.target.value);
              }}
            />
            {requiredAtError !== undefined && (
              <span id={requiredAtErrorId} className="field-error">
                {requiredAtError}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export interface WorkOrderHeadProps {
  workOrder: WorkOrderView;
  uomLookup: LookupResult;
}

export const WorkOrderHead = ({ workOrder, uomLookup }: WorkOrderHeadProps) => (
  <div className="bom-parent-box inbound-head" role="group" aria-label={t.panes.target}>
    <dl className="bom-parent-grid">
      <div>
        <dt>{t.columns.workOrderNo}</dt>
        <dd>{workOrder.workOrderNo}</dd>
      </div>
      <div>
        <dt>{t.columns.itemCode}</dt>
        <dd>{workOrder.itemCode ?? t.values.empty}</dd>
      </div>
      <div>
        <dt>{messages.common.itemName}</dt>
        <dd>
          <ItemName of={{ itemCode: workOrder.itemCode }} />
        </dd>
      </div>
      <ItemSpecEntry of={{ itemCode: workOrder.itemCode }} />
      <div>
        <dt>{t.columns.operation}</dt>
        <dd>{workOrder.routingOperationName ?? t.values.empty}</dd>
      </div>
      <div>
        <dt>{t.columns.orderQty}</dt>
        <dd>{`${String(workOrder.orderQty)} ${lookupDisplayLabel(uomLookup, workOrder.uomId)}`}</dd>
      </div>
      <div>
        <dt>{t.columns.type}</dt>
        <dd>{workOrder.workOrderTypeCode}</dd>
      </div>
    </dl>
  </div>
);
