import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';

import type { RoleFilters } from './types';

const t = messages.usersRoles;

export const EMPTY_ROLE_FILTERS: RoleFilters = { q: '', includeInactive: false, status: '' };

export interface RoleFilterBarProps {
  appliedFilters: RoleFilters;
  onApplyFilters: (next: RoleFilters) => void;
}

export const RoleFilterBar = ({ appliedFilters, onApplyFilters }: RoleFilterBarProps) => {
  const [draft, setDraft] = useState<RoleFilters>(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.filters.roleSearchPlaceholder);
  const {
    q: appliedQ,
    includeInactive: appliedIncludeInactive,
    status: appliedStatus,
  } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, includeInactive: appliedIncludeInactive, status: appliedStatus });
  }, [appliedQ, appliedIncludeInactive, appliedStatus]);

  const isChanged = hasChangedFilters(EMPTY_ROLE_FILTERS, draft, appliedFilters);
  const reset = (): void => {
    setDraft(EMPTY_ROLE_FILTERS);
    onApplyFilters(EMPTY_ROLE_FILTERS);
  };

  return (
    <>
      <div className="filter-bar users-roles-filter-row">
        <SearchInput
          containerClassName={`users-roles-search-input ${FIT_PLACEHOLDER_CLASS}`}
          label={t.filters.roleSearchLabel}
          placeholder={t.filters.roleSearchPlaceholder}
          ref={searchRef}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => onApplyFilters({ ...draft, q: value })}
          clearLabel={messages.common.clear}
        />

        <div className="field-cell field-cell-unlabeled">
          <Checkbox
            checked={appliedFilters.includeInactive}
            onChange={(event) =>
              onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
            }
          >
            {t.filters.roleIncludeInactive}
          </Checkbox>
        </div>

        <div className="filter-actions field-cell-unlabeled">
          <Button onClick={() => onApplyFilters(draft)}>{messages.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.filters.roleReset}
            </Button>
          )}
        </div>
      </div>
    </>
  );
};
