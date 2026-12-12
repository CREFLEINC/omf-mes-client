import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';

import { codeNote, PLACEHOLDER_HISTORY_TYPES } from './code-options';
import { EMPTY_FILTERS, periodLockReason, type CalibrationFilters } from './filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.gaugeCalibration;

export interface CalibrationFilterBarProps {
  appliedFilters: CalibrationFilters;
  equipmentOptions: SelectOption[];
  equipmentNote?: string;
  onSearch: (filters: CalibrationFilters) => void;
  onReset: () => void;
}

export const CalibrationFilterBar = ({
  appliedFilters,
  equipmentOptions,
  equipmentNote,
  onSearch,
  onReset,
}: CalibrationFilterBarProps) => {
  const periodId = useId();
  const reasonId = `${periodId}-reason`;

  const [filters, setFilters] = useState<CalibrationFilters>(appliedFilters);

  const {
    equipment: appliedEquipment,
    historyType: appliedHistoryType,
    from: appliedFrom,
    to: appliedTo,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      equipment: appliedEquipment,
      historyType: appliedHistoryType,
      from: appliedFrom,
      to: appliedTo,
    });
  }, [appliedEquipment, appliedHistoryType, appliedFrom, appliedTo]);

  const lockReason = periodLockReason(filters);

  const search = (): void => {
    if (lockReason !== null) return;

    onSearch(filters);
  };

  return (
    <>
      <div className="filter-bar gauge-calibration-filter">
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

        <SelectField
          label={t.filters.historyType}
          options={[{ value: '', label: t.filters.all }, ...PLACEHOLDER_HISTORY_TYPES]}
          value={filters.historyType}
          note={codeNote(PLACEHOLDER_HISTORY_TYPES, t.filters.historyType)}
          placeholder={t.filters.all}
          wide
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, historyType: value }));
          }}
        />

        <DateRangeFields
          clearable
          startLabel={t.filters.periodFrom}
          endLabel={t.filters.periodTo}
          placeholder={messages.common.selectDate}
          invalid={lockReason !== null}
          describedBy={lockReason === null ? undefined : reasonId}
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => {
            setFilters((prev) => ({ ...prev, from, to }));
          }}
        />

        <div className="field-cell field-cell-unlabeled gauge-calibration-filter-actions">
          <div className="filter-actions">
            <Button
              onClick={search}
              disabled={lockReason !== null}
              aria-describedby={lockReason === null ? undefined : reasonId}
            >
              {t.filters.search}
            </Button>
            {hasChangedFilters(EMPTY_FILTERS, filters, appliedFilters) && (
              <Button variant="outlined" onClick={onReset}>
                {t.filters.reset}
              </Button>
            )}
          </div>
        </div>
      </div>

      {lockReason !== null && (
        <p id={reasonId} className="pane-lead">
          {lockReason}
        </p>
      )}
    </>
  );
};
