import { Button, Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  EMPTY_SHIPMENT_PROCESSING_FILTERS,
  type ShipmentProcessingFilterValues,
} from './candidate-screen-model';

const t = messages.shipmentProcessing.filter;

export interface ShipmentProcessingFilterBarProps {
  appliedFilters: ShipmentProcessingFilterValues;
  onSearch: (filters: ShipmentProcessingFilterValues) => void;
  onReset: () => void;
}

export const ShipmentProcessingFilterBar = ({
  appliedFilters,
  onSearch,
  onReset,
}: ShipmentProcessingFilterBarProps) => {
  const [draft, setDraft] = useState(appliedFilters);
  const shipDateFromId = useId();
  const shipDateToId = useId();
  const pickingCompleteId = useId();
  const { shipDateFrom, shipDateTo, pickingCompleteOnly } = appliedFilters;

  useEffect(() => {
    setDraft({ shipDateFrom, shipDateTo, pickingCompleteOnly });
  }, [shipDateFrom, shipDateTo, pickingCompleteOnly]);

  const validationReasons: string[] = [];
  if (draft.shipDateFrom === '') validationReasons.push(t.shipDateFromRequired);
  if (
    draft.shipDateFrom !== '' &&
    draft.shipDateTo !== '' &&
    draft.shipDateFrom > draft.shipDateTo
  ) {
    validationReasons.push(t.dateRange);
  }
  const searchDisabled = validationReasons.length > 0;
  const validationId = `${shipDateFromId}-validation`;

  const reset = (): void => {
    setDraft(EMPTY_SHIPMENT_PROCESSING_FILTERS);
    onReset();
  };

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!searchDisabled) onSearch({ ...draft });
  };

  return (
    <form className="filter-bar" onSubmit={submit}>
      <div className="field-cell">
        <span className="field-label">
          <label htmlFor={shipDateFromId}>{t.shipDateFrom}</label>
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <DatePicker
          id={shipDateFromId}
          placeholder={messages.common.selectDate}
          aria-required
          clearable
          value={draft.shipDateFrom === '' ? null : draft.shipDateFrom}
          onChange={(value) => {
            setDraft((current) => ({ ...current, shipDateFrom: value ?? '' }));
          }}
        />
      </div>
      <div className="field-cell">
        <label className="field-label" htmlFor={shipDateToId}>
          {t.shipDateTo}
        </label>
        <DatePicker
          id={shipDateToId}
          clearable
          placeholder={messages.common.selectDate}
          value={draft.shipDateTo === '' ? null : draft.shipDateTo}
          onChange={(value) => {
            setDraft((current) => ({ ...current, shipDateTo: value ?? '' }));
          }}
        />
      </div>
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          id={pickingCompleteId}
          checked={draft.pickingCompleteOnly}
          onChange={(event) => {
            setDraft((current) => ({ ...current, pickingCompleteOnly: event.target.checked }));
          }}
        >
          {t.pickingCompleteOnly}
        </Checkbox>
        <p className="field-note">{t.pickingCompleteOnlyNote}</p>
      </div>
      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button
            aria-describedby={searchDisabled ? validationId : undefined}
            disabled={searchDisabled}
            type="submit"
          >
            {t.search}
          </Button>
          {hasChangedFilters(EMPTY_SHIPMENT_PROCESSING_FILTERS, draft, appliedFilters) && (
            <Button type="button" variant="outlined" onClick={reset}>
              {t.reset}
            </Button>
          )}
        </div>
        {searchDisabled ? (
          <p className="field-error" id={validationId}>
            {validationReasons.join(' ')}
          </p>
        ) : null}
      </div>
    </form>
  );
};
