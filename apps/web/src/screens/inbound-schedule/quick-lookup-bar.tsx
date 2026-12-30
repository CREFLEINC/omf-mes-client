import { Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { basePeriodOf, changeOverdueOnly, type ScheduleFilters } from './filters';
import type { PeriodInput } from './period';
import { SelectField } from './select-field';

const t = messages.inboundSchedule;

export interface QuickLookupBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: ScheduleFilters;
  onApply: (period: PeriodInput, filters: ScheduleFilters) => void;
}

export const QuickLookupBar = ({ appliedPeriod, appliedFilters, onApply }: QuickLookupBarProps) => {
  const itemFieldId = useId();

  const apply = (patch: Partial<ScheduleFilters>): void => {
    onApply(appliedPeriod, { ...appliedFilters, ...patch });
  };

  return (
    <div className="po-board-quick">
      <SelectField
        filterWidth="md"
        label={t.quick.supplier}
        partners
        options={[{ value: '', label: t.filters.all }]}
        value={appliedFilters.supplier}
        onChange={(value) => {
          if (value !== appliedFilters.supplier) apply({ supplier: value });
        }}
      />

      <div className="field-cell filter-field-md inbound-quick-item">
        <label className="field-label" htmlFor={itemFieldId}>
          {t.quick.item}
        </label>
        <ItemSelect
          id={itemFieldId}
          includeInactive
          leadingOptions={[{ value: '', label: t.filters.all }]}
          value={appliedFilters.item}
          onChange={(value) => {
            if (value !== appliedFilters.item) apply({ item: value });
          }}
        />
      </div>
    </div>
  );
};

export interface QuickTogglesProps {
  appliedPeriod: PeriodInput;
  appliedFilters: ScheduleFilters;
  today: string;
  fallbackPeriod: PeriodInput;
  onApply: (period: PeriodInput, filters: ScheduleFilters) => void;
}

export const QuickToggles = ({
  appliedPeriod,
  appliedFilters,
  today,
  fallbackPeriod,
  onApply,
}: QuickTogglesProps) => {
  const isToday = appliedPeriod.from === today && appliedPeriod.to === today;

  return (
    <div className="field-cell field-cell-unlabeled">
      <div className="check-group check-group-row">
        <Checkbox
          checked={isToday}
          onChange={(event) => {
            onApply(
              event.target.checked
                ? { from: today, to: today }
                : basePeriodOf(appliedFilters.progress, fallbackPeriod),
              appliedFilters,
            );
          }}
        >
          {t.quick.today}
        </Checkbox>
        <Checkbox
          checked={appliedFilters.overdueOnly}
          onChange={(event) => {
            const next = changeOverdueOnly(
              appliedPeriod,
              appliedFilters,
              event.target.checked,
              fallbackPeriod,
            );
            onApply(next.period, next.filters);
          }}
        >
          {t.quick.overdue}
        </Checkbox>
      </div>
    </div>
  );
};
