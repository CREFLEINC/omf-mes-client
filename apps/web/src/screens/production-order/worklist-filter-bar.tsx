import { Button, Icon, SearchInput, type SelectOption } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { PopoverButton } from '../../patterns/popover-button';
import { Select } from '../../patterns/select';
import { DEFAULT_WORKLIST_FILTER, isWorklistFilter } from './worklist-model';
import type { WorklistFilters } from './worklist-queries';

const t = messages.erpWorkOrderFlow.filters;

type Draft = Pick<WorklistFilters, 'state' | 'q' | 'plannedFrom' | 'plannedTo' | 'item' | 'plant'>;

export interface WorklistFilterBarProps {
  applied: Draft;
  stateOptions: SelectOption[];
  plantLocked: boolean;
  itemPlantId?: string;
  onCreateInternal: () => void;
  onImportOrders: () => void;
  onSearch: (draft: Draft) => void;
  onReset: () => void;
}

const initialDraft = (plant: string): Draft => ({
  state: DEFAULT_WORKLIST_FILTER,
  q: '',
  plannedFrom: '',
  plannedTo: '',
  item: '',
  plant,
});

export const WorklistFilterBar = ({
  applied,
  stateOptions,
  plantLocked,
  itemPlantId = '',
  onCreateInternal,
  onImportOrders,
  onSearch,
  onReset,
}: WorklistFilterBarProps) => {
  const [draft, setDraft] = useState<Draft>(applied);
  const stateId = useId();
  const itemId = useId();
  const { state, q, plannedFrom, plannedTo, item, plant } = applied;
  useEffect(
    () => setDraft({ state, q, plannedFrom, plannedTo, item, plant }),
    [state, q, plannedFrom, plannedTo, item, plant],
  );
  const isChanged = hasChangedFilters(initialDraft(plantLocked ? plant : ''), draft, {
    state,
    q,
    plannedFrom,
    plannedTo,
    item,
    plant,
  });

  return (
    <>
      <form
        className="filter-bar erp-wo-filter-bar"
        aria-label={t.pane}
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(draft);
        }}
      >
        <div className="field-cell filter-field-sm">
          <label className="field-label" htmlFor={stateId}>
            {t.state}
          </label>
          <Select
            id={stateId}
            plain
            value={draft.state}
            options={stateOptions}
            onChange={(value) => {
              if (isWorklistFilter(value)) setDraft((current) => ({ ...current, state: value }));
            }}
          />
        </div>
        <div className="field-cell filter-field-md erp-wo-filter-q">
          <SearchInput
            fullWidth
            label={t.q}
            placeholder={t.qPlaceholder}
            value={draft.q}
            clearLabel={messages.common.clear}
            onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
            onSearch={() => onSearch(draft)}
          />
        </div>
        <DateRangeFields
          clearable
          startLabel={t.plannedFrom}
          endLabel={t.plannedTo}
          placeholder={t.datePlaceholder}
          from={draft.plannedFrom}
          to={draft.plannedTo}
          onChange={(plannedFrom, plannedTo) =>
            setDraft((current) => ({ ...current, plannedFrom, plannedTo }))
          }
        />
        <div className="field-cell filter-field-md">
          <label className="field-label" htmlFor={itemId}>
            {t.item}
          </label>
          <ItemSelect
            id={itemId}
            includeInactive
            plantId={itemPlantId}
            leadingOptions={[{ value: '', label: t.allItems }]}
            value={draft.item}
            onChange={(item) => setDraft((current) => ({ ...current, item }))}
          />
        </div>
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            {isChanged && (
              <Button type="button" variant="outlined" onClick={onReset}>
                {messages.common.reset}
              </Button>
            )}
            <Button type="submit">{messages.common.search}</Button>
            <PopoverButton
              className="production-order-more"
              trigger={
                <>
                  {messages.common.shell.moreActions}{' '}
                  <Icon name="expand_more" size={16} aria-hidden />
                </>
              }
            >
              {(close) => (
                <>
                  <Button
                    type="button"
                    variant="text"
                    onClick={() => {
                      close();
                      onCreateInternal();
                    }}
                  >
                    {messages.erpWorkOrderFlow.internalOrder.createButton}
                  </Button>
                  <Button
                    type="button"
                    variant="text"
                    onClick={() => {
                      close();
                      onImportOrders();
                    }}
                  >
                    {messages.erpWorkOrderFlow.orderImport.button}
                  </Button>
                </>
              )}
            </PopoverButton>
          </div>
        </div>
      </form>
    </>
  );
};
