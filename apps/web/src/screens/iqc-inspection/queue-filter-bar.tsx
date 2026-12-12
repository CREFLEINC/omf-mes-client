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
import { SupplierFilterField } from './supplier-filter-field';

const t = messages.iqcInspection.filters;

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
  const [showErrors, setShowErrors] = useState(false);

  const { itemId, supplierId, keyword } = appliedFilters;

  useEffect(() => {
    setDraft(toDraft({ itemId, supplierId, keyword }));
    setShowErrors(false);
  }, [itemId, supplierId, keyword]);

  const errors = validateDraft(draft);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (hasError(errors)) {
      setShowErrors(true);
      return;
    }

    setShowErrors(false);
    onSearch(toFilters(draft));
  };

  const reset = (): void => {
    setDraft(EMPTY_DRAFT);
    setShowErrors(false);
    onReset();
  };

  const errorOf = (invalid: boolean) => (showErrors && invalid ? t.identifierInvalid : undefined);

  const isChanged =
    hasChangedFilters(EMPTY_DRAFT, draft) || hasChangedFilters(EMPTY_FILTERS, appliedFilters);

  return (
    <form className="filter-bar" onSubmit={submit}>
      <ItemFilterField
        excludeItemTypeCodes={['FINISHED']}
        value={draft.item}
        onChange={(value) => {
          setDraft({ ...draft, item: value });
        }}
      />
      <SupplierFilterField
        value={draft.supplier}
        onChange={(value) => {
          setDraft({ ...draft, supplier: value });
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
        <div className="field-cell field-cell-unlabeled iqc-inspection-pending-only">
          <Checkbox
            checked={appliedFilters.pendingOnly}
            onChange={(event) => onTogglePendingOnly(event.target.checked)}
          >
            {messages.common.inspectionHub.pendingOnly}
          </Checkbox>
        </div>
      )}
      <div className="filter-actions field-cell-unlabeled iqc-inspection-filter-actions">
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
