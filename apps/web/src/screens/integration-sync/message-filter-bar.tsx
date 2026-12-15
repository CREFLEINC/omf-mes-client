import { Button, Select as DsSelect, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { DatePicker } from '../../patterns/date-picker';
import { Select } from '../../patterns/select';
import { EMPTY_FILTERS, toFilterChips, type MessageFilters } from './filters';
import { directionName, interfaceName, statusName } from './message-labels';
import { defaultPeriod, validatePeriod, type PeriodInput } from './period';

const t = messages.integrationSync;

const FOLDED_KEYS: readonly (keyof MessageFilters)[] = ['direction', 'retryMin'];

interface CodeSelect {
  key: keyof MessageFilters;
  label: string;
  options: readonly string[];
  nameOf: (code: string) => string;
  plain?: boolean;
}

export interface MessageFilterBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: MessageFilters;
  statusOptions: readonly string[];
  interfaceOptions: readonly string[];
  directionOptions: readonly string[];
  onSearch: (period: PeriodInput, filters: MessageFilters) => void;
  onRemoveFilter: (key: keyof MessageFilters) => void;
  onReset: () => void;
}

export const MessageFilterBar = ({
  appliedPeriod,
  appliedFilters,
  statusOptions,
  interfaceOptions,
  directionOptions,
  onSearch,
  onRemoveFilter,
  onReset,
}: MessageFilterBarProps) => {
  const reasonId = useId();
  const fieldId = useId();
  const more = useFilterMore();

  const [period, setPeriod] = useState<PeriodInput>(appliedPeriod);
  const [filters, setFilters] = useState<MessageFilters>(appliedFilters);
  const { from: appliedFrom, to: appliedTo } = appliedPeriod;
  const {
    status: appliedStatus,
    iface: appliedInterface,
    direction: appliedDirection,
    retryMin: appliedRetryMin,
  } = appliedFilters;

  useEffect(() => {
    setPeriod({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  useEffect(() => {
    setFilters({
      status: appliedStatus,
      iface: appliedInterface,
      direction: appliedDirection,
      retryMin: appliedRetryMin,
    });
  }, [appliedStatus, appliedInterface, appliedDirection, appliedRetryMin]);

  const searchReason = validatePeriod(period);

  const codeSelects: CodeSelect[] = [
    {
      key: 'iface',
      label: t.fields.interfaceCode,
      options: interfaceOptions,
      nameOf: interfaceName,
      plain: true,
    },
    { key: 'status', label: t.fields.status, options: statusOptions, nameOf: statusName },
  ];

  const hiddenChips = toFilterChips(appliedFilters).filter((chip) =>
    FOLDED_KEYS.includes(chip.key),
  );
  const isChanged = hasChangedFilters(
    { ...defaultPeriod(new Date()), ...EMPTY_FILTERS },
    { ...period, ...filters },
    { ...appliedPeriod, ...appliedFilters },
  );

  const renderCodeSelect = (select: CodeSelect) => {
    const SelectField = select.plain === true ? DsSelect : Select;
    return (
      <div className="field-cell wide-select" key={select.key}>
        <label className="field-label" htmlFor={`${fieldId}-${select.key}`}>
          {select.label}
        </label>
        <SelectField
          id={`${fieldId}-${select.key}`}
          value={filters[select.key]}
          placeholder={t.filters.all}
          options={[
            { value: '', label: t.filters.all },
            ...select.options.map((code) => ({ value: code, label: select.nameOf(code) })),
          ]}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, [select.key]: value }));
          }}
        />
      </div>
    );
  };

  return (
    <>
      <div className="filter-bar integration-sync-filter">
        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={`${fieldId}-periodFrom`}>{t.fields.periodFrom}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <DatePicker
            id={`${fieldId}-periodFrom`}
            placeholder={messages.common.selectDate}
            aria-required
            clearable
            value={period.from === '' ? null : period.from}
            onChange={(value) => {
              setPeriod((prev) => ({ ...prev, from: value ?? '' }));
            }}
          />
        </div>
        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={`${fieldId}-periodTo`}>{t.fields.periodTo}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <DatePicker
            id={`${fieldId}-periodTo`}
            placeholder={messages.common.selectDate}
            aria-required
            clearable
            value={period.to === '' ? null : period.to}
            onChange={(value) => {
              setPeriod((prev) => ({ ...prev, to: value ?? '' }));
            }}
          />
        </div>

        {codeSelects.map(renderCodeSelect)}

        <div className="field-cell field-cell-unlabeled integration-sync-filter-actions">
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
          {renderCodeSelect({
            key: 'direction',
            label: t.fields.direction,
            options: directionOptions,
            nameOf: directionName,
            plain: true,
          })}
          <div className="field-cell">
            <label className="field-label" htmlFor={`${fieldId}-retryMin`}>
              {t.fields.retryMin}
            </label>
            <TextField
              id={`${fieldId}-retryMin`}
              type="number"
              min={0}
              step={1}
              value={filters.retryMin}
              placeholder={t.fields.retryMinPlaceholder}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, retryMin: event.target.value }));
              }}
            />
          </div>
        </div>
      </div>

      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
