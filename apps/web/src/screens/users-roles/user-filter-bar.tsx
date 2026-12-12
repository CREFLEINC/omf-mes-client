import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';

import { SelectField } from './select-field';
import type { SelectOption, UserFilters } from './types';

const t = messages.usersRoles;

export const EMPTY_USER_FILTERS: UserFilters = {
  q: '',
  departmentId: '',
  statusCode: '',
  includeInactive: false,
};

export interface UserFilterBarProps {
  appliedFilters: UserFilters;
  onApplyFilters: (next: UserFilters) => void;
  departmentOptions: SelectOption[];
  optionsNotice: ReactNode;
}

export const UserFilterBar = ({
  appliedFilters,
  onApplyFilters,
  departmentOptions,
  optionsNotice,
}: UserFilterBarProps) => {
  const [draft, setDraft] = useState<UserFilters>(appliedFilters);
  const searchRef = useFitPlaceholderWidth(t.filters.userSearchPlaceholder);
  const {
    q: appliedQ,
    departmentId: appliedDepartmentId,
    statusCode: appliedStatusCode,
    includeInactive: appliedIncludeInactive,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      q: appliedQ,
      departmentId: appliedDepartmentId,
      statusCode: appliedStatusCode,
      includeInactive: appliedIncludeInactive,
    });
  }, [appliedQ, appliedDepartmentId, appliedStatusCode, appliedIncludeInactive]);

  const isChanged = hasChangedFilters(EMPTY_USER_FILTERS, draft, appliedFilters);
  const reset = (): void => {
    setDraft(EMPTY_USER_FILTERS);
    onApplyFilters(EMPTY_USER_FILTERS);
  };

  return (
    <>
      {optionsNotice}
      <div className="filter-bar users-roles-filter-row">
        <SelectField
          label={t.filters.department}
          className="users-roles-department-select"
          searchPlaceholder={t.filters.departmentSearchPlaceholder}
          options={[{ value: '', label: t.filters.departmentAll }, ...departmentOptions]}
          value={draft.departmentId}
          onChange={(value) => setDraft((prev) => ({ ...prev, departmentId: value }))}
        />

        <SearchInput
          containerClassName={`users-roles-search-input ${FIT_PLACEHOLDER_CLASS}`}
          label={t.filters.userSearchLabel}
          placeholder={t.filters.userSearchPlaceholder}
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
            {t.filters.includeInactive}
          </Checkbox>
        </div>

        <div className="filter-actions field-cell-unlabeled">
          <Button onClick={() => onApplyFilters({ ...draft, statusCode: appliedStatusCode })}>
            {messages.common.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </>
  );
};
