import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { FilterSelect } from './filter-select';
import { hasBomChildren, type ProgressFilters } from './filters';
import type { NameLookup } from './lookups';
import { resolvePeriod } from './period';

const t = messages.workOrderProgress.filters;

export interface ProgressFilterBarProps {
  appliedFilters: ProgressFilters;
  initialFilters: ProgressFilters;
  lineLookup: NameLookup;
  processLookup: NameLookup;
  shiftLookup?: NameLookup;
  onSearch: (filters: ProgressFilters) => void;
  onReset: () => void;
  refresh?: ReactNode;
}

export const ProgressFilterBar = ({
  appliedFilters,
  initialFilters,
  lineLookup,
  processLookup,
  shiftLookup,
  onSearch,
  onReset,
  refresh,
}: ProgressFilterBarProps) => {
  const [draft, setDraft] = useState(appliedFilters);
  const periodNoteId = useId();
  const more = useFilterMore();

  const {
    from,
    to,
    productionLineId,
    statusCode,
    processId,
    keyword,
    itemQ,
    shiftId,
    includeCancelled,
    includeBomChildren,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      from,
      to,
      productionLineId,
      statusCode,
      processId,
      keyword,
      itemQ,
      shiftId,
      includeCancelled,
      includeBomChildren,
    });
  }, [
    from,
    to,
    productionLineId,
    statusCode,
    processId,
    keyword,
    itemQ,
    shiftId,
    includeCancelled,
    includeBomChildren,
  ]);

  const period = resolvePeriod(draft, 0);
  const blockedReason = period.kind === 'blocked' ? period.reason : null;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (blockedReason === null) onSearch({ ...draft, includeBomChildren: hasBomChildren(draft) });
  };

  const isChanged = hasChangedFilters(initialFilters, draft, appliedFilters);
  const bomChildrenDisabled = draft.itemQ.trim() === '';
  const hiddenChips = [
    ...(processId === ''
      ? []
      : [{ key: 'processId' as const, label: t.chipProcess(processLookup.labelOf(processId)) }]),
    ...(shiftId === '' || shiftLookup === undefined
      ? []
      : [{ key: 'shiftId' as const, label: t.chipShift(shiftLookup.labelOf(shiftId)) }]),
    ...(includeCancelled ? [{ key: 'includeCancelled' as const, label: t.includeCancelled }] : []),
    ...(hasBomChildren(appliedFilters)
      ? [{ key: 'includeBomChildren' as const, label: t.includeBomChildren }]
      : []),
  ];

  return (
    <form
      aria-label={t.legend}
      className="filter-bar filter-field-surface work-order-progress-filter"
      onSubmit={submit}
    >
      <DateRangeFields
        required
        className="filter-field-sm"
        describedBy={blockedReason === null ? undefined : periodNoteId}
        endLabel={t.to}
        from={draft.from}
        invalid={blockedReason !== null}
        startLabel={t.from}
        to={draft.to}
        onChange={(nextFrom, nextTo) => {
          setDraft((current) => ({ ...current, from: nextFrom, to: nextTo }));
        }}
      />

      <FilterSelect
        searchable
        fitValue
        className="filter-field-md work-order-progress-line"
        label={t.productionLine}
        disabled={lineLookup.isError}
        options={lineLookup.options}
        value={draft.productionLineId}
        onChange={(productionLineId) => {
          setDraft((current) => ({ ...current, productionLineId }));
        }}
      />

      <SearchInput
        clearLabel={messages.common.clear}
        containerClassName="filter-field-md work-order-progress-search"
        label={t.keyword}
        placeholder={t.keywordPlaceholder}
        value={draft.keyword}
        onChange={(event) => {
          setDraft((current) => ({ ...current, keyword: event.target.value }));
        }}
        onClear={() => {
          setDraft((current) => ({ ...current, keyword: '' }));
        }}
      />

      <SearchInput
        clearLabel={messages.common.clear}
        containerClassName="filter-field-md work-order-progress-search"
        label={t.itemQ}
        placeholder={t.itemQPlaceholder}
        value={draft.itemQ}
        onChange={(event) => {
          setDraft((current) => ({ ...current, itemQ: event.target.value }));
        }}
        onClear={() => {
          setDraft((current) => ({ ...current, itemQ: '' }));
        }}
      />

      <div id={more.id} className="work-order-progress-filter-more" hidden={!more.isOpen}>
        <div className="filter-bar work-order-progress-filter-more-row">
          <FilterSelect
            className="filter-field-md"
            label={t.process}
            disabled={processLookup.isError}
            options={processLookup.options}
            value={draft.processId}
            onChange={(nextProcessId) => {
              setDraft((current) => ({ ...current, processId: nextProcessId }));
            }}
          />
          <FilterSelect
            className="filter-field-sm"
            label={t.shift}
            disabled={shiftLookup === undefined || shiftLookup.isError}
            options={shiftLookup?.options ?? []}
            value={draft.shiftId}
            onChange={(nextShiftId) => {
              setDraft((current) => ({ ...current, shiftId: nextShiftId }));
            }}
          />
          <div className="work-order-progress-filter-check">
            <Checkbox
              checked={draft.includeCancelled}
              onChange={(event) => {
                const { checked } = event.target;
                setDraft((current) => ({ ...current, includeCancelled: checked }));
              }}
            >
              {t.includeCancelled}
            </Checkbox>
          </div>
          <div className="work-order-progress-filter-check">
            <Checkbox
              checked={!bomChildrenDisabled && draft.includeBomChildren}
              disabled={bomChildrenDisabled}
              onChange={(event) => {
                const { checked } = event.target;
                setDraft((current) => ({ ...current, includeBomChildren: checked }));
              }}
            >
              {t.includeBomChildren}
            </Checkbox>
          </div>
        </div>
      </div>

      <div className="filter-actions work-order-progress-filter-buttons">
        <Button
          aria-describedby={blockedReason === null ? undefined : periodNoteId}
          disabled={blockedReason !== null}
          type="submit"
        >
          {t.search}
        </Button>
        {isChanged && (
          <Button type="button" variant="outlined" onClick={onReset}>
            {t.reset}
          </Button>
        )}
        <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
        {refresh}
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => {
          onSearch(
            key === 'includeCancelled' || key === 'includeBomChildren'
              ? { ...appliedFilters, [key]: false }
              : { ...appliedFilters, [key]: '' },
          );
        }}
      />

      {blockedReason === null ? null : (
        <p className="field-error work-order-progress-filter-note" id={periodNoteId}>
          {blockedReason}
        </p>
      )}
    </form>
  );
};
