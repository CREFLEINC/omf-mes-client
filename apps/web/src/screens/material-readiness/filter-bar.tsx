import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { Segmented } from '../../patterns/segmented';
import { Select } from '../../patterns/select';
import type { ReplenishmentSettings } from '../production-warehouse-replenishment/api-types';
import { warehouseText } from '../production-warehouse-replenishment/types';
import type { ReadinessFilters, ReadinessView } from './model';

const t = messages.materialReadiness;
const tf = t.filters;

const VIEWS: readonly ReadinessView[] = ['ORDER', 'ITEM'];

export interface ReadinessFilterBarProps {
  view: ReadinessView;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  initial: ReadinessFilters;
  filters: ReadinessFilters;
  onView: (view: ReadinessView) => void;
  onSearch: (filters: ReadinessFilters) => void;
}

export const ReadinessFilterBar = ({
  view,
  productionWarehouses,
  initial,
  filters,
  onView,
  onSearch,
}: ReadinessFilterBarProps) => {
  const [draft, setDraft] = useState(filters);
  const [source, setSource] = useState(filters);
  if (JSON.stringify(source) !== JSON.stringify(filters)) {
    setSource(filters);
    setDraft(filters);
  }
  const search = (): void => onSearch({ ...draft, orderNo: draft.orderNo.trim() });

  return (
    <div className="filter-bar replenishment-filter-row readiness-filter">
      <div className="field-cell field-cell-unlabeled">
        <Segmented
          label={t.view.label}
          options={VIEWS.map((value) => ({ value, label: t.view[value] }))}
          value={view}
          onChange={onView}
        />
      </div>
      <FilterField label={tf.productionWarehouse} className="filter-field-place">
        {(id) => (
          <Select
            id={id}
            value={draft.warehouse}
            options={[
              { value: '', label: tf.all },
              ...productionWarehouses.map((row) => ({
                value: String(row.warehouseId),
                label: warehouseText(row.warehouseCode, row.warehouseName),
              })),
            ]}
            onChange={(warehouse) => setDraft({ ...draft, warehouse })}
          />
        )}
      </FilterField>
      <DateRangeFields
        className="filter-field-sm"
        startLabel={tf.from}
        endLabel={tf.to}
        from={draft.from}
        to={draft.to}
        onChange={(from, to) => setDraft({ ...draft, from, to: to < from ? from : to })}
      />
      <FilterField label={tf.orderNo} className="filter-field-sm">
        {(id) => (
          <TextField
            id={id}
            value={draft.orderNo}
            placeholder={tf.orderNoPlaceholder}
            onChange={(event) => setDraft({ ...draft, orderNo: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) search();
            }}
          />
        )}
      </FilterField>
      <FilterField label={tf.item} className="filter-field-lg">
        {(id) => (
          <ItemSelect
            id={id}
            aria-label={tf.item}
            placeholder={tf.all}
            value={draft.item === '' ? null : draft.item}
            onChange={(item) => setDraft({ ...draft, item })}
          />
        )}
      </FilterField>
      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button onClick={search}>{tf.search}</Button>
          {hasChangedFilters(initial, draft, filters) && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(initial);
                onSearch(initial);
              }}
            >
              {tf.reset}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
