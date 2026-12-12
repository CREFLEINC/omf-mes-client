import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { Select } from '../../patterns/select';
import { EMPTY_FILTERS, toFilterChips, type EventFilters } from './filters';
import { defaultPeriod, validatePeriod, type PeriodInput } from './period';

const t = messages.masterChange;

const FOLDED_KEYS: readonly (keyof EventFilters)[] = ['eventType', 'performedBy', 'correlationId'];

interface CodeSelect {
  key: keyof EventFilters;
  label: string;
  options: readonly string[];
}

interface TextFilter {
  key: keyof EventFilters;
  label: string;
  type: 'number' | 'text';
}

export interface EventFilterBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: EventFilters;
  targetTypeOptions: readonly string[];
  eventTypeOptions: readonly string[];
  onSearch: (period: PeriodInput, filters: EventFilters) => void;
  onRemoveFilter: (key: keyof EventFilters) => void;
  onReset: () => void;
}

export const EventFilterBar = ({
  appliedPeriod,
  appliedFilters,
  targetTypeOptions,
  eventTypeOptions,
  onSearch,
  onRemoveFilter,
  onReset,
}: EventFilterBarProps) => {
  const reasonId = useId();
  const fieldId = useId();
  const more = useFilterMore();

  const [period, setPeriod] = useState<PeriodInput>(appliedPeriod);
  const [filters, setFilters] = useState<EventFilters>(appliedFilters);

  const { from: appliedFrom, to: appliedTo } = appliedPeriod;
  const {
    targetType: appliedTargetType,
    targetId: appliedTargetId,
    eventType: appliedEventType,
    performedBy: appliedPerformedBy,
    correlationId: appliedCorrelationId,
  } = appliedFilters;

  useEffect(() => {
    setPeriod({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  useEffect(() => {
    setFilters({
      targetType: appliedTargetType,
      targetId: appliedTargetId,
      eventType: appliedEventType,
      performedBy: appliedPerformedBy,
      correlationId: appliedCorrelationId,
    });
  }, [
    appliedTargetType,
    appliedTargetId,
    appliedEventType,
    appliedPerformedBy,
    appliedCorrelationId,
  ]);

  const searchReason = validatePeriod(period);

  const targetTypeSelect: CodeSelect = {
    key: 'targetType',
    label: t.fields.targetType,
    options: targetTypeOptions,
  };
  const eventTypeSelect: CodeSelect = {
    key: 'eventType',
    label: t.fields.eventType,
    options: eventTypeOptions,
  };
  const targetIdField: TextFilter = { key: 'targetId', label: t.fields.targetId, type: 'number' };
  const foldedTextFilters: TextFilter[] = [
    { key: 'performedBy', label: t.fields.performedBy, type: 'number' },
    { key: 'correlationId', label: t.fields.correlationId, type: 'text' },
  ];

  const hiddenChips = toFilterChips(appliedFilters).filter((chip) =>
    FOLDED_KEYS.includes(chip.key),
  );
  const isChanged = hasChangedFilters(
    { ...defaultPeriod(new Date()), ...EMPTY_FILTERS },
    { ...period, ...filters },
    { ...appliedPeriod, ...appliedFilters },
  );

  const renderCodeSelect = (select: CodeSelect) => (
    <div className="field-cell wide-select" key={select.key}>
      <label className="field-label" htmlFor={`${fieldId}-${select.key}`}>
        {select.label}
      </label>
      <Select
        id={`${fieldId}-${select.key}`}
        value={filters[select.key]}
        placeholder={t.filters.all}
        options={[
          { value: '', label: t.filters.all },
          ...select.options.map((code) => ({ value: code, label: code })),
        ]}
        onChange={(value) => {
          setFilters((prev) => ({ ...prev, [select.key]: value }));
        }}
      />
    </div>
  );

  const renderTextFilter = (field: TextFilter) => (
    <TextField
      key={field.key}
      label={field.label}
      type={field.type}
      {...(field.type === 'number' ? { min: 0, step: 1 } : {})}
      value={filters[field.key]}
      onChange={(event) => {
        setFilters((prev) => ({ ...prev, [field.key]: event.target.value }));
      }}
    />
  );

  return (
    <>
      <div className="filter-bar">
        <DateRangeFields
          required
          startLabel={t.fields.periodFrom}
          endLabel={t.fields.periodTo}
          from={period.from}
          to={period.to}
          onChange={(from, to) => {
            setPeriod({ from, to });
          }}
        />

        {renderCodeSelect(targetTypeSelect)}

        {renderTextFilter(targetIdField)}

        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions">
            <Button
              disabled={searchReason !== null}
              aria-describedby={searchReason === null ? undefined : reasonId}
              onClick={() => {
                onSearch(period, filters);
              }}
            >
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  setPeriod(defaultPeriod(new Date()));
                  setFilters(EMPTY_FILTERS);
                  onReset();
                }}
              >
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
          {searchReason !== null && (
            <span id={reasonId} className="field-note">
              {searchReason}
            </span>
          )}
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar">
          {renderCodeSelect(eventTypeSelect)}
          {foldedTextFilters.map(renderTextFilter)}
        </div>
      </div>

      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={onRemoveFilter} />

      <p className="field-note">{t.filters.optionsNote}</p>
    </>
  );
};
