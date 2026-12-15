import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { DatePicker } from '../../patterns/date-picker';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { Select } from '../../patterns/select';
import { ItemFilterField } from '../iqc-inspection/item-filter-field';
import {
  codeLockReason,
  codeOptionsOf,
  codeTruncatedNote,
  codeValueLabel,
  sourceCodeOptions,
  type CodeOption,
} from './disposition-codes';
import type { PendingFilters } from './filters';
import type { DispositionLookup } from './lookups';

interface SelectCellProps {
  label: string;
  options: CodeOption[];
  value: string;
  pendingNote?: string;
  note?: string;
  wide?: boolean;
  onChange: (value: string) => void;
}

const SelectCell = ({
  label,
  options,
  value,
  pendingNote,
  note,
  wide,
  onChange,
}: SelectCellProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const isPending = options.length === 0;
  const choices = isPending
    ? []
    : [{ value: '', label: messages.dispositionDecision.all }, ...options];
  const description = isPending ? pendingNote : note;

  return (
    <div className={wide === true ? 'field-cell wide-select' : 'field-cell'}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        id={id}
        options={choices}
        value={value === '' && isPending ? null : value}
        placeholder={
          isPending
            ? messages.dispositionDecision.codePlaceholder
            : messages.dispositionDecision.all
        }
        aria-describedby={description === undefined ? undefined : noteId}
        onChange={onChange}
      />
      {description !== undefined && (
        <span id={noteId} className="field-note">
          {description}
        </span>
      )}
    </div>
  );
};

const useWrappedRow = (): { rowRef: RefObject<HTMLDivElement | null>; isWrapped: boolean } => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [isWrapped, setIsWrapped] = useState(false);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (row === null || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      const style = window.getComputedStyle(row);
      const children = [...row.children].filter(
        (child): child is HTMLElement => child instanceof HTMLElement && child.offsetWidth > 0,
      );
      const gap = parseFloat(style.columnGap) || 0;
      const needed =
        children.reduce((sum, child) => sum + child.offsetWidth, 0) +
        gap * Math.max(children.length - 1, 0);
      const available =
        row.clientWidth -
        (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0);
      setIsWrapped(needed > available);
    };
    const resize = new ResizeObserver(measure);
    const watch = (): void => {
      resize.disconnect();
      resize.observe(row);
      for (const child of row.children) resize.observe(child);
      measure();
    };
    const mutation = new MutationObserver(watch);
    mutation.observe(row, { childList: true });
    watch();
    return () => {
      resize.disconnect();
      mutation.disconnect();
    };
  }, []);
  return { rowRef, isWrapped };
};

export interface FilterBarProps {
  applied: PendingFilters;
  defaults: PendingFilters;
  severity: DispositionLookup;
  onApply: (filters: PendingFilters) => void;
  onReset: () => void;
  leading?: ReactNode;
}

type HiddenKey = 'severityCode' | 'sourceCode';

export const FilterBar = ({
  applied,
  defaults,
  severity,
  onApply,
  onReset,
  leading,
}: FilterBarProps) => {
  const t = messages.dispositionDecision;
  const fromId = useId();
  const toId = useId();
  const more = useFilterMore();
  const { rowRef, isWrapped } = useWrappedRow();
  const [draft, setDraft] = useState<PendingFilters>(applied);
  const { from, to, itemId, severityCode, statusCode, sourceCode } = applied;

  useEffect(() => {
    setDraft({ from, to, itemId, severityCode, statusCode, sourceCode });
  }, [from, to, itemId, severityCode, statusCode, sourceCode]);

  const sourceOptions = sourceCodeOptions();

  const chipOf = (key: HiddenKey, label: string, value: string): HiddenFilterChip<HiddenKey> => ({
    key,
    label: `${label}: ${value}`,
    removeLabel: messages.common.filterMore.remove(label),
  });
  const hiddenChips: HiddenFilterChip<HiddenKey>[] = [
    ...(severityCode === ''
      ? []
      : [chipOf('severityCode', t.fields.severityCode, codeValueLabel(severity, severityCode))]),
    ...(sourceCode === ''
      ? []
      : [
          chipOf(
            'sourceCode',
            t.fields.sourceCode,
            sourceOptions.find((option) => option.value === sourceCode)?.label ?? sourceCode,
          ),
        ]),
  ];
  const isChanged = hasChangedFilters(defaults, draft, applied);
  const reset = (): void => {
    setDraft(defaults);
    onReset();
  };

  return (
    <div className="disposition-filter-wrap">
      <div
        ref={rowRef}
        className="filter-bar disposition-filter"
        data-wrapped={isWrapped ? 'true' : undefined}
      >
        {leading}
        <div className="field-cell disposition-filter-date">
          <label className="field-label" htmlFor={fromId}>
            {t.fields.openedFrom}
          </label>
          <DatePicker
            id={fromId}
            placeholder={messages.common.selectDate}
            max={draft.to === '' ? undefined : draft.to}
            value={draft.from === '' ? null : draft.from}
            onChange={(value) => setDraft((current) => ({ ...current, from: value ?? '' }))}
          />
        </div>
        <div className="field-cell disposition-filter-date">
          <label className="field-label" htmlFor={toId}>
            {t.fields.openedTo}
          </label>
          <DatePicker
            id={toId}
            placeholder={messages.common.selectDate}
            min={draft.from === '' ? undefined : draft.from}
            value={draft.to === '' ? null : draft.to}
            onChange={(value) => setDraft((current) => ({ ...current, to: value ?? '' }))}
          />
        </div>
        <div className="field-cell disposition-filter-item">
          <ItemFilterField
            value={draft.itemId}
            onChange={(value) => setDraft((current) => ({ ...current, itemId: value }))}
          />
        </div>
        <div className="disposition-filter-actions">
          <div className="filter-actions">
            <Button onClick={() => onApply(draft)}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
      </div>
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar disposition-filter disposition-filter-detail">
          <SelectCell
            label={t.fields.severityPick}
            options={codeOptionsOf(severity)}
            value={draft.severityCode}
            pendingNote={codeLockReason(severity)}
            note={codeTruncatedNote(severity)}
            onChange={(value) => setDraft((current) => ({ ...current, severityCode: value }))}
          />
          <SelectCell
            label={t.fields.sourcePick}
            options={sourceOptions}
            value={draft.sourceCode}
            onChange={(value) => setDraft((current) => ({ ...current, sourceCode: value }))}
          />
        </div>
      </div>
      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => onApply({ ...applied, [key]: '' })}
      />
    </div>
  );
};
