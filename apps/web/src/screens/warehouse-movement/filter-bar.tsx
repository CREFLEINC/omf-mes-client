import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { Segmented } from '../../patterns/segmented';
import { Select } from '../../patterns/select';
import type { Option } from '../production-warehouse-replenishment/queries';
import { DIRECTIONS, type MovementFilters, type MovementView } from './model';

const t = messages.warehouseMovement;
const tf = t.filters;

const VIEWS: readonly MovementView[] = ['ITEM', 'DOCUMENT'];

export interface MovementFilterBarProps {
  view: MovementView;
  materialWarehouses: readonly Option[];
  productionWarehouses: readonly Option[];
  initial: MovementFilters;
  filters: MovementFilters;
  onView: (view: MovementView) => void;
  onSearch: (filters: MovementFilters) => void;
}

export const MovementFilterBar = ({
  view,
  materialWarehouses,
  productionWarehouses,
  initial,
  filters,
  onView,
  onSearch,
}: MovementFilterBarProps) => {
  const [draft, setDraft] = useState(filters);
  const [source, setSource] = useState(filters);
  if (JSON.stringify(source) !== JSON.stringify(filters)) {
    setSource(filters);
    setDraft(filters);
  }

  const warehouseField = (
    label: string,
    key: 'materialWarehouse' | 'productionWarehouse',
    options: readonly Option[],
  ) => (
    <FilterField label={label} className="filter-field-place">
      {(id) => (
        <Select
          id={id}
          value={draft[key]}
          options={[{ value: '', label: tf.all }, ...options]}
          onChange={(value) => setDraft({ ...draft, [key]: value })}
        />
      )}
    </FilterField>
  );

  return (
    <div className="filter-bar replenishment-filter-row">
      <div className="field-cell field-cell-unlabeled">
        <Segmented
          label={t.view.label}
          options={VIEWS.map((value) => ({ value, label: t.view[value] }))}
          value={view}
          onChange={onView}
        />
      </div>
      <DateRangeFields
        className="filter-field-sm"
        startLabel={tf.from}
        endLabel={tf.to}
        from={draft.from}
        to={draft.to}
        onChange={(from, to) => setDraft({ ...draft, from, to: to < from ? from : to })}
      />
      {warehouseField(tf.materialWarehouse, 'materialWarehouse', materialWarehouses)}
      {warehouseField(tf.productionWarehouse, 'productionWarehouse', productionWarehouses)}
      <FilterField label={tf.item} className="filter-field-lg">
        {(id) => (
          <ItemSelect
            id={id}
            aria-label={tf.item}
            placeholder={tf.all}
            includeInactive
            value={draft.item === '' ? null : draft.item}
            onChange={(item) => setDraft({ ...draft, item })}
          />
        )}
      </FilterField>
      {view === 'DOCUMENT' && (
        <FilterField label={tf.direction} className="filter-field-sm movement-direction">
          {(id) => (
            <Select
              id={id}
              value={draft.direction}
              options={[
                { value: '', label: tf.all },
                ...DIRECTIONS.map((value) => ({ value, label: t.detail.direction[value] })),
              ]}
              onChange={(value) =>
                setDraft({
                  ...draft,
                  direction: DIRECTIONS.find((code) => code === value) ?? '',
                })
              }
            />
          )}
        </FilterField>
      )}
      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button onClick={() => onSearch(draft)}>{tf.search}</Button>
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
