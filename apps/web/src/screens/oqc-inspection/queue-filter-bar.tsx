import { Button, Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type FormEvent } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { EMPTY_FILTERS, type QueueFilters } from './filters';
import { ItemFilterField } from './item-filter-field';
import {
  EMPTY_DRAFT,
  hasError,
  toDraft,
  type DraftFilters,
  toFilters,
  validateDraft,
  type QueueDraft,
} from './queue-draft';

const t = messages.oqcInspection.filters;

export interface QueueFilterBarProps {
  appliedFilters: QueueFilters;
  onSearch: (filters: DraftFilters) => void;
  onTogglePendingOnly: (pendingOnly: boolean) => void;
  onReset: () => void;
  showPendingOnly?: boolean;
}

export const QueueFilterBar = ({
  appliedFilters,
  onSearch,
  onTogglePendingOnly,
  onReset,
  showPendingOnly = true,
}: QueueFilterBarProps) => {
  const [draft, setDraft] = useState<QueueDraft>(() => toDraft(appliedFilters));
  const { pendingOnly } = appliedFilters;

  const { itemId, keyword } = appliedFilters;

  useEffect(() => {
    setDraft(toDraft({ itemId, keyword, pendingOnly: EMPTY_FILTERS.pendingOnly }));
  }, [itemId, keyword]);

  const errors = validateDraft(draft);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (hasError(errors)) return;

    onSearch(toFilters(draft, pendingOnly));
  };

  const reset = (): void => {
    setDraft(EMPTY_DRAFT);
    onReset();
  };

  const isChanged =
    hasChangedFilters(EMPTY_DRAFT, draft) || hasChangedFilters(EMPTY_FILTERS, appliedFilters);

  return (
    <form className="filter-bar" onSubmit={submit}>
      <ItemFilterField
        value={draft.item}
        onChange={(value) => {
          setDraft({ ...draft, item: value });
        }}
      />
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        label={t.keyword}
        placeholder={t.keywordPlaceholder}
        value={draft.keyword}
        onChange={(event) => setDraft({ ...draft, keyword: event.target.value })}
      />
      {showPendingOnly && (
        <div className="field-cell field-cell-unlabeled oqc-inspection-pending-only">
          <Checkbox
            checked={pendingOnly}
            onChange={(event) => onTogglePendingOnly(event.target.checked)}
          >
            {t.pendingOnly}
          </Checkbox>
        </div>
      )}
      <div className="filter-actions field-cell-unlabeled oqc-inspection-filter-actions">
        <Button type="submit" variant="filled">
          {t.apply}
        </Button>
        {isChanged && (
          <Button type="button" variant="outlined" onClick={reset}>
            {t.reset}
          </Button>
        )}
      </div>
    </form>
  );
};
