import { Button, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { isUsable, type SearchFilters } from './filters';
import type { CodeOptionSource } from './lookups';
import { SelectField } from './select-field';

const t = messages.returnReceipt;

export interface SearchPaneProps {
  applied: SearchFilters;
  defaults: SearchFilters;
  customers: CodeOptionSource;
  isDirect: boolean;
  onApply: (filters: SearchFilters) => void;
  onReset: () => void;
  onDirect: () => void;
}

export const SearchPane = ({
  applied,
  defaults,
  customers,
  isDirect,
  onApply,
  onReset,
  onDirect,
}: SearchPaneProps) => {
  const periodId = useId();
  const periodNoteId = `${periodId}-note`;
  const [draft, setDraft] = useState<SearchFilters>(applied);
  const { customerId, from, to, q } = applied;

  useEffect(() => {
    setDraft({ customerId, from, to, q });
  }, [customerId, from, to, q]);

  const reset = (): void => {
    setDraft(defaults);
    onReset();
  };

  return (
    <div className="pane po-board-filter return-receipt-filter">
      <div className="filter-bar">
        <DateRangeFields
          required
          startLabel={t.fields.shipDateFrom}
          endLabel={t.fields.shipDateTo}
          placeholder={messages.common.selectDate}
          describedBy={isUsable(draft) ? undefined : periodNoteId}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
          note={
            !isUsable(draft) && (
              <span id={periodNoteId} className="field-note">
                {draft.from === '' || draft.to === ''
                  ? t.search.periodRequired
                  : t.search.periodReversed}
              </span>
            )
          }
        />
        <SelectField
          fitValue
          label={t.fields.customer}
          options={[{ value: '', label: t.all }, ...customers.options]}
          value={draft.customerId}
          placeholder={t.all}
          onChange={(value) => setDraft((current) => ({ ...current, customerId: value }))}
          wide
        />
        <TextField
          containerClassName="return-receipt-keyword"
          leadingIcon={<Icon name="search" size={18} />}
          label={t.fields.keyword}
          value={draft.q}
          placeholder={t.keywordPlaceholder}
          fullWidth
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && isUsable(draft)) onApply(draft);
          }}
        />
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions po-board-actions">
            <Button disabled={!isUsable(draft)} onClick={() => onApply(draft)}>
              {t.actions.search}
            </Button>
            {hasChangedFilters(defaults, draft, applied) && (
              <Button variant="outlined" onClick={reset}>
                {t.actions.reset}
              </Button>
            )}
          </div>
        </div>
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <Button variant="outlined" aria-pressed={isDirect} onClick={onDirect}>
            {t.actions.withoutShipment}
          </Button>
        </div>
      </div>
    </div>
  );
};
