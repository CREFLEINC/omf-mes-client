import { Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import type { NotificationFilters } from './filters';
import type { NotificationPeriod } from './period';
import { SelectField } from './select-field';
import type { SelectItem } from './types';

const t = messages.notificationCenter;

export interface NotificationFilterBarProps {
  period: NotificationPeriod;
  filters: NotificationFilters;
  eventOptions: SelectItem[];
  onChangePeriod: (period: NotificationPeriod) => void;
  onChangeFilters: (filters: NotificationFilters) => void;
  children?: ReactNode;
}

export const NotificationFilterBar = ({
  period,
  filters,
  eventOptions,
  onChangePeriod,
  onChangeFilters,
  children,
}: NotificationFilterBarProps) => {
  return (
    <div className="filter-bar notification-center-filter">
      <DateRangeFields
        startLabel={t.fields.periodFrom}
        endLabel={t.fields.periodTo}
        placeholder={t.fields.datePlaceholder}
        clearable
        from={period.from}
        to={period.to}
        onChange={(from, to) => {
          onChangePeriod({ from, to });
        }}
      />

      <SelectField
        label={t.fields.eventCode}
        options={eventOptions}
        value={filters.eventCode}
        wide
        onChange={(value) => {
          onChangeFilters({ ...filters, eventCode: value });
        }}
      />

      <div className="field-cell field-cell-unlabeled notification-center-unread-filter">
        <Checkbox
          checked={filters.unreadOnly}
          onChange={(event) => {
            onChangeFilters({ ...filters, unreadOnly: event.target.checked });
          }}
        >
          {t.fields.unreadOnly}
        </Checkbox>
      </div>

      {children}
    </div>
  );
};
