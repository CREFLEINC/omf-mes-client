import { Button, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { Select } from '../../patterns/select';
import { sourceCodeOptions, stageOptions, type CodeOption } from './codes';
import { EMPTY_FILTERS, type TargetFilters } from './filters';
import type { CodeOptionSource } from './lookups';

const t = messages.dispositionRequest;

interface SelectCellProps {
  label: string;
  options: CodeOption[];
  value: string;
  wide?: boolean;
  onChange: (value: string) => void;
}

const SelectCell = ({ label, options, value, wide, onChange }: SelectCellProps) => {
  const id = useId();
  const isPending = options.length === 0;
  const choices = isPending ? [] : [{ value: '', label: t.all }, ...options];

  return (
    <div className={wide === true ? 'field-cell wide-select' : 'field-cell'}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        id={id}
        fitValue={wide === true}
        options={choices}
        value={value === '' && isPending ? null : value}
        placeholder={isPending ? t.codePlaceholder : t.all}
        onChange={(next) => onChange(next ?? '')}
      />
    </div>
  );
};

const stageChoices = (current: string): CodeOption[] =>
  stageOptions().filter((option) => option.value === 'NONE' || option.value === current);

export interface FilterBarProps {
  applied: TargetFilters;
  warehouses: CodeOptionSource;
  onApply: (filters: TargetFilters) => void;
  onReset: () => void;
}

export const FilterBar = ({ applied, warehouses, onApply, onReset }: FilterBarProps) => {
  const [draft, setDraft] = useState<TargetFilters>(applied);
  const { warehouseId, sourceCode, stage, q } = applied;

  useEffect(() => {
    setDraft({ warehouseId, sourceCode, stage, q });
  }, [warehouseId, sourceCode, stage, q]);

  const reset = (): void => {
    setDraft(EMPTY_FILTERS);
    onReset();
  };

  return (
    <div className="pane po-board-filter disposition-request-filter">
      <div className="filter-bar">
        <SelectCell
          label={t.fields.sourceCode}
          options={sourceCodeOptions()}
          value={draft.sourceCode}
          onChange={(value) => setDraft((current) => ({ ...current, sourceCode: value }))}
        />
        <SelectCell
          label={t.fields.stage}
          options={stageChoices(draft.stage)}
          value={draft.stage}
          onChange={(value) => setDraft((current) => ({ ...current, stage: value }))}
        />
        <SelectCell
          label={t.fields.warehouse}
          options={warehouses.options}
          value={draft.warehouseId}
          wide
          onChange={(value) => setDraft((current) => ({ ...current, warehouseId: value }))}
        />
        <TextField
          containerClassName="disposition-request-keyword"
          leadingIcon={<Icon name="search" size={18} />}
          label={t.fields.keyword}
          value={draft.q}
          placeholder={t.keywordPlaceholder}
          fullWidth
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onApply(draft);
          }}
        />
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions po-board-actions">
            <Button onClick={() => onApply(draft)}>{messages.common.search}</Button>
            {hasChangedFilters(EMPTY_FILTERS, draft, applied) && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
