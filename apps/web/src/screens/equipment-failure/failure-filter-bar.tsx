import { Button, Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';

import { DEFAULT_FILTERS, periodLockReason, STATUS_CODES, type FailureFilters } from './filters';
import { SelectField } from './select-field';
import { statusLabel, type SelectOption } from './types';

const t = messages.equipmentFailure;

type HiddenFlag = 'openOnly' | 'withoutOrder';

export interface FailureFilterBarProps {
  appliedFilters: FailureFilters;
  equipmentOptions: SelectOption[];
  equipmentNote?: string;
  onSearch: (filters: FailureFilters) => void;
  onReset: () => void;
}

export const FailureFilterBar = ({
  appliedFilters,
  equipmentOptions,
  equipmentNote,
  onSearch,
  onReset,
}: FailureFilterBarProps) => {
  const periodId = useId();
  const reasonId = `${periodId}-reason`;
  const more = useFilterMore();

  const [filters, setFilters] = useState<FailureFilters>(appliedFilters);

  const {
    equipment: appliedEquipment,
    status: appliedStatus,
    openOnly: appliedOpenOnly,
    withoutOrder: appliedWithoutOrder,
    from: appliedFrom,
    to: appliedTo,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      equipment: appliedEquipment,
      status: appliedStatus,
      openOnly: appliedOpenOnly,
      withoutOrder: appliedWithoutOrder,
      from: appliedFrom,
      to: appliedTo,
    });
  }, [
    appliedEquipment,
    appliedStatus,
    appliedOpenOnly,
    appliedWithoutOrder,
    appliedFrom,
    appliedTo,
  ]);

  const lockReason = periodLockReason(filters);

  const search = (): void => {
    if (lockReason !== null) return;

    onSearch(filters);
  };

  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = [
    ...(appliedFilters.openOnly ? [{ key: 'openOnly' as const, label: t.filters.openOnly }] : []),
    ...(appliedFilters.withoutOrder
      ? [{ key: 'withoutOrder' as const, label: t.filters.withoutOrder }]
      : []),
  ];

  const isChanged = hasChangedFilters(DEFAULT_FILTERS, filters, appliedFilters);

  return (
    <>
      <div className="filter-bar equipment-failure-filter">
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
          label={t.filters.status}
          options={[
            { value: '', label: t.filters.all },
            ...STATUS_CODES.map((code) => ({ value: code, label: statusLabel(code) })),
          ]}
          value={filters.status}
          placeholder={t.filters.all}
          wide
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, status: value }));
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

        <div className="field-cell field-cell-unlabeled equipment-failure-filter-actions">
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
        <div className="filter-bar equipment-failure-filter-more">
          <div className="check-group check-group-row">
            <Checkbox
              checked={filters.openOnly}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, openOnly: event.target.checked }));
              }}
            >
              {t.filters.openOnly}
            </Checkbox>
            <Checkbox
              checked={filters.withoutOrder}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, withoutOrder: event.target.checked }));
              }}
            >
              {t.filters.withoutOrder}
            </Checkbox>
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => {
          onSearch({ ...appliedFilters, [key]: false });
        }}
      />

      {lockReason === null ? (
        <p className="pane-lead">{t.filters.defaultNote}</p>
      ) : (
        <p id={reasonId} className="pane-lead">
          {lockReason}
        </p>
      )}
    </>
  );
};
