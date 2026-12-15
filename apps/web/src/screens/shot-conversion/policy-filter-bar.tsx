import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';

import { FieldLabel } from './field-label';
import type { ScopeFilter } from './scope';
import type { PolicyFilters } from './types';

const t = messages.shotConversion;

export interface BoardFilters extends PolicyFilters {
  scope: ScopeFilter;
}

export const DEFAULT_BOARD_FILTERS: BoardFilters = { effectiveOn: '', scope: '' };

const SCOPE_OPTIONS: { value: ScopeFilter; label: string }[] = [
  { value: '', label: t.board.scopeAny },
  { value: 'itemId', label: t.scope.itemId },
  { value: 'processId', label: t.scope.processId },
  { value: 'plantId', label: t.scope.plantId },
  { value: 'businessUnitId', label: t.scope.businessUnitId },
  { value: 'ALL', label: t.board.scopeAll },
];

export interface PolicyFilterBarProps {
  appliedFilters: BoardFilters;
  onApplyFilters: (next: BoardFilters) => void;
  onOpenPreview: () => void;
}

export const PolicyFilterBar = ({
  appliedFilters,
  onApplyFilters,
  onOpenPreview,
}: PolicyFilterBarProps) => {
  const effectiveOnId = useId();
  const scopeId = useId();
  const [draft, setDraft] = useState<BoardFilters>(appliedFilters);
  const { effectiveOn: appliedEffectiveOn, scope: appliedScope } = appliedFilters;

  useEffect(() => {
    setDraft({ effectiveOn: appliedEffectiveOn, scope: appliedScope });
  }, [appliedEffectiveOn, appliedScope]);

  const reset = (): void => {
    setDraft(DEFAULT_BOARD_FILTERS);
    onApplyFilters(DEFAULT_BOARD_FILTERS);
  };

  return (
    <div className="filter-bar shot-conversion-filter">
      <div className="field-cell shot-conversion-date-field">
        <FieldLabel
          htmlFor={effectiveOnId}
          label={t.ratioList.effectiveOnLabel}
          info={t.ratioList.effectiveOnNote}
        />
        <DatePicker
          id={effectiveOnId}
          clearable
          placeholder={messages.common.selectDate}
          value={draft.effectiveOn === '' ? null : draft.effectiveOn}
          onChange={(value) => setDraft((prev) => ({ ...prev, effectiveOn: value ?? '' }))}
        />
      </div>
      <div className="field-cell shot-conversion-scope-field">
        <span className="field-label">
          <label htmlFor={scopeId}>{t.board.scopeLabel}</label>
        </span>
        <Select
          id={scopeId}
          plain
          options={SCOPE_OPTIONS}
          value={draft.scope}
          onChange={(value) => setDraft((prev) => ({ ...prev, scope: value as ScopeFilter }))}
        />
      </div>
      <div className="filter-actions field-cell-unlabeled">
        <Button variant="filled" onClick={() => onApplyFilters(draft)}>
          {messages.common.search}
        </Button>
        {hasChangedFilters(DEFAULT_BOARD_FILTERS, draft, appliedFilters) && (
          <Button variant="outlined" onClick={reset}>
            {messages.common.reset}
          </Button>
        )}
        <InfoTip text={t.ratioList.overlapNote} />
      </div>
      <div className="field-cell field-cell-unlabeled shot-conversion-preview-open">
        <Button variant="outlined" onClick={onOpenPreview}>
          {t.board.previewAction}
        </Button>
      </div>
    </div>
  );
};
