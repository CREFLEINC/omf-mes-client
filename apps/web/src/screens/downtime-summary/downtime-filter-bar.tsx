import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';

import { EMPTY_FILTERS, type DowntimeFilters } from './filters';
import { periodLockReason, type PeriodInput } from './period';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.downtimeSummary;

export interface DowntimeFilterBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: DowntimeFilters;
  defaultPeriod: PeriodInput;
  plantOptions: SelectOption[];
  equipmentGroupOptions: SelectOption[];
  equipmentOptions: SelectOption[];
  plantNote?: string;
  equipmentGroupNote?: string;
  equipmentNote?: string;
  onSearch: (period: PeriodInput, filters: DowntimeFilters) => void;
  onReset: () => void;
}

export const DowntimeFilterBar = ({
  appliedPeriod,
  appliedFilters,
  defaultPeriod,
  plantOptions,
  equipmentGroupOptions,
  equipmentOptions,
  plantNote,
  equipmentGroupNote,
  equipmentNote,
  onSearch,
  onReset,
}: DowntimeFilterBarProps) => {
  const periodId = useId();
  const reasonId = `${periodId}-reason`;
  const more = useFilterMore();

  const [period, setPeriod] = useState<PeriodInput>(appliedPeriod);
  const [filters, setFilters] = useState<DowntimeFilters>(appliedFilters);

  const { from: appliedFrom, to: appliedTo } = appliedPeriod;
  const {
    plant: appliedPlant,
    equipmentGroup: appliedEquipmentGroup,
    equipment: appliedEquipment,
  } = appliedFilters;

  useEffect(() => {
    setPeriod({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  useEffect(() => {
    setFilters({
      plant: appliedPlant,
      equipmentGroup: appliedEquipmentGroup,
      equipment: appliedEquipment,
    });
  }, [appliedPlant, appliedEquipmentGroup, appliedEquipment]);

  const lockReason = periodLockReason(period);

  const search = (): void => {
    if (lockReason !== null) return;

    onSearch(period, filters);
  };

  const hiddenChips =
    appliedFilters.plant === ''
      ? []
      : [
          {
            key: 'plant' as const,
            label: t.filters.chipPlant(
              plantOptions.find((option) => option.value === appliedFilters.plant)?.label ??
                appliedFilters.plant,
            ),
            removeLabel: messages.common.filterMore.remove(t.filters.plant),
          },
        ];

  const isChanged = hasChangedFilters(
    { ...defaultPeriod, ...EMPTY_FILTERS },
    { ...period, ...filters },
    { ...appliedPeriod, ...appliedFilters },
  );

  return (
    <>
      <div className="filter-bar downtime-summary-filter">
        <DateRangeFields
          required
          startLabel={messages.common.startDate}
          endLabel={messages.common.endDate}
          placeholder={messages.common.selectDate}
          invalid={lockReason !== null}
          describedBy={lockReason === null ? undefined : reasonId}
          from={period.from}
          to={period.to}
          onChange={(from, to) => {
            setPeriod({ from, to });
          }}
        />

        <SelectField
          label={t.filters.equipmentGroup}
          options={[{ value: '', label: t.filters.all }, ...equipmentGroupOptions]}
          value={filters.equipmentGroup}
          note={equipmentGroupNote}
          placeholder={t.filters.all}
          wide
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, equipmentGroup: value }));
          }}
        />

        <SelectField
          label={t.filters.equipment}
          options={[{ value: '', label: t.filters.all }, ...equipmentOptions]}
          value={filters.equipment}
          note={equipmentNote}
          placeholder={t.filters.all}
          wide
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, equipment: value }));
          }}
        />

        <div className="field-cell field-cell-unlabeled downtime-summary-filter-actions">
          <div className="filter-actions">
            <Button
              onClick={search}
              disabled={lockReason !== null}
              aria-describedby={lockReason === null ? undefined : reasonId}
            >
              {t.filters.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" onClick={onReset}>
                {t.filters.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar downtime-summary-filter">
          <SelectField
            label={t.filters.plant}
            options={[{ value: '', label: t.filters.all }, ...plantOptions]}
            value={filters.plant}
            note={plantNote}
            placeholder={t.filters.all}
            wide
            onChange={(value) => {
              setFilters({ plant: value, equipmentGroup: '', equipment: '' });
            }}
          />
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={() => {
          onSearch(appliedPeriod, { ...appliedFilters, plant: '' });
        }}
      />

      {lockReason !== null && (
        <p id={reasonId} className="pane-lead">
          {lockReason}
        </p>
      )}
    </>
  );
};
